'use strict';

const fs = require('node:fs');
const { gzip } = require('node:zlib');

function createMapAssetHandler({ file, readCompressed = fs.promises.readFile }) {
  const compressedFile = `${file}.gz`;
  let cached = null;

  return (req, res, next) => {
    res.vary('Accept-Encoding');
    if (!req.headers['accept-encoding'] || !req.acceptsEncodings('gzip')) return next();

    fs.stat(file, (sourceError, sourceStat) => {
      if (sourceError) return next();
      fs.stat(compressedFile, (compressedError, compressedStat) => {
        if (!compressedError && compressedStat.mtimeMs >= sourceStat.mtimeMs) {
          const etag = `W/"${compressedStat.size.toString(16)}-${Math.trunc(compressedStat.mtimeMs).toString(16)}"`;
          res.set({
            'Content-Type': 'application/json',
            'Content-Encoding': 'gzip',
            'Cache-Control': 'public, max-age=0',
            ETag: etag,
            'Last-Modified': compressedStat.mtime.toUTCString()
          });
          if (req.fresh) return res.status(304).end();
          const stamp = `sidecar:${compressedStat.mtimeMs}:${compressedStat.size}`;
          if (cached?.stamp !== stamp) {
            const bytes = Promise.resolve().then(() => readCompressed(compressedFile));
            cached = { stamp, bytes };
            bytes.catch(() => { if (cached?.bytes === bytes) cached = null; });
          }
          return cached.bytes.then(bytes => res.send(bytes), next);
        }

        const stamp = `source:${sourceStat.mtimeMs}:${sourceStat.size}`;
        if (cached?.stamp !== stamp) {
          const bytes = fs.promises.readFile(file).then(data => new Promise((resolve, reject) =>
            gzip(data, { level: 1 }, (error, output) => error ? reject(error) : resolve(output))));
          cached = { stamp, bytes };
        }
        cached.bytes.then(bytes => res.type('json').set('Content-Encoding', 'gzip').send(bytes), next);
      });
    });
  };
}

module.exports = { createMapAssetHandler };
