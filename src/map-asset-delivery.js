'use strict';

const fs = require('node:fs');
const { gzip } = require('node:zlib');

function fileVersion(stat) {
  return {
    dev: stat.dev.toString(),
    ino: stat.ino.toString(),
    size: stat.size.toString(),
    mtimeNs: stat.mtimeNs.toString(),
    ctimeNs: stat.ctimeNs.toString()
  };
}

function fileVersionKey(stat) {
  return Object.values(fileVersion(stat)).join(':');
}

function matchesFileVersion(version, stat) {
  if (!version) return false;
  return Object.entries(fileVersion(stat)).every(([key, value]) => version[key] === value);
}

function createMapAssetHandler({
  file,
  readCompressed = fs.promises.readFile,
  readManifest = fs.promises.readFile
}) {
  const compressedFile = `${file}.gz`;
  const manifestFile = `${compressedFile}.meta`;
  let sidecarCache = null;
  let runtimeCache = null;

  function serveRuntimeCompression(sourceStat, res, next) {
    const stamp = `source:${fileVersionKey(sourceStat)}`;
    if (runtimeCache?.stamp !== stamp) {
      const bytes = fs.promises.readFile(file).then(data => new Promise((resolve, reject) =>
        gzip(data, { level: 1 }, (error, output) => error ? reject(error) : resolve(output))));
      runtimeCache = { stamp, bytes };
      bytes.catch(() => { if (runtimeCache?.bytes === bytes) runtimeCache = null; });
    }
    return runtimeCache.bytes.then(bytes => res.type('json').set('Content-Encoding', 'gzip').send(bytes), next);
  }

  function serveSidecar(req, res, next, sourceStat, compressedStat, manifestStat) {
    const stamp = [sourceStat, compressedStat, manifestStat].map(fileVersionKey).join('|');
    if (sidecarCache?.stamp !== stamp) {
      const entry = Promise.resolve().then(() => readManifest(manifestFile)).then(async rawManifest => {
        const manifestText = Buffer.isBuffer(rawManifest) ? rawManifest.toString('utf8') : String(rawManifest);
        const manifest = JSON.parse(manifestText);
        const compressedHash = manifest.compressed?.sha256;
        if (manifest.version !== 3 || !matchesFileVersion(manifest.source, sourceStat) ||
            !matchesFileVersion(manifest.compressed, compressedStat) ||
            typeof compressedHash !== 'string' || !/^[a-f0-9]{64}$/.test(compressedHash)) {
          return { valid: false };
        }

        const compressedBytes = await readCompressed(compressedFile);
        const bytes = Buffer.isBuffer(compressedBytes) ? compressedBytes : Buffer.from(compressedBytes);
        if (bytes.length !== Number(compressedStat.size)) return { valid: false };
        const [latestSourceStat, latestCompressedStat, latestManifestStat] = await Promise.all([
          fs.promises.stat(file, { bigint: true }),
          fs.promises.stat(compressedFile, { bigint: true }),
          fs.promises.stat(manifestFile, { bigint: true })
        ]);
        if (fileVersionKey(latestSourceStat) !== fileVersionKey(sourceStat) ||
            fileVersionKey(latestCompressedStat) !== fileVersionKey(compressedStat) ||
            fileVersionKey(latestManifestStat) !== fileVersionKey(manifestStat)) return { valid: false };
        return { valid: true, bytes, etag: `"sha256-${compressedHash}"` };
      });
      sidecarCache = { stamp, entry };
      entry.catch(() => { if (sidecarCache?.entry === entry) sidecarCache = null; });
    }

    return sidecarCache.entry.then(entry => {
      if (!entry.valid) return serveRuntimeCompression(sourceStat, res, next);
      res.set({
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
        'Cache-Control': 'public, max-age=0',
        ETag: entry.etag
      });
      if (req.fresh) return res.status(304).end();
      return res.send(entry.bytes);
    }, () => serveRuntimeCompression(sourceStat, res, next));
  }

  return (req, res, next) => {
    res.vary('Accept-Encoding');
    if (!req.headers['accept-encoding'] || !req.acceptsEncodings('gzip')) return next();

    fs.stat(file, { bigint: true }, (sourceError, sourceStat) => {
      if (sourceError) return next();
      fs.stat(compressedFile, { bigint: true }, (compressedError, compressedStat) => {
        if (compressedError) return serveRuntimeCompression(sourceStat, res, next);
        fs.stat(manifestFile, { bigint: true }, (manifestError, manifestStat) => {
          if (manifestError) return serveRuntimeCompression(sourceStat, res, next);
          return serveSidecar(req, res, next, sourceStat, compressedStat, manifestStat);
        });
      });
    });
  };
}

module.exports = { createMapAssetHandler };
