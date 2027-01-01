'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Transform } = require('node:stream');
const { createGzip } = require('node:zlib');
const { pipeline } = require('node:stream/promises');

const MAP_ASSETS = ['provinces-8857.json', 'sea-zones.json', 'terrain/waterways.json'];

function fileVersion(stat) {
  return {
    dev: stat.dev.toString(),
    ino: stat.ino.toString(),
    size: stat.size.toString(),
    mtimeNs: stat.mtimeNs.toString(),
    ctimeNs: stat.ctimeNs.toString()
  };
}

function hashStream(hash) {
  return new Transform({
    transform(chunk, encoding, callback) {
      hash.update(chunk);
      callback(null, chunk);
    }
  });
}

async function buildMapAssetSidecars({ assetRoot }) {
  const results = [];
  for (const asset of MAP_ASSETS) {
    const source = path.join(assetRoot, asset);
    const destination = `${source}.gz`;
    const manifestFile = `${destination}.meta`;
    const temporary = `${destination}.${process.pid}.tmp`;
    const manifestTemporary = `${manifestFile}.${process.pid}.tmp`;
    const sourceStat = fs.statSync(source, { bigint: true });
    const sourceIdentity = fileVersion(sourceStat);
    const sourceVersion = fileVersion(sourceStat);
    const sourceHash = crypto.createHash('sha256');
    const compressedHash = crypto.createHash('sha256');
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    try {
      await pipeline(
        fs.createReadStream(source),
        hashStream(sourceHash),
        createGzip({ level: 1 }),
        hashStream(compressedHash),
        fs.createWriteStream(temporary, { flags: 'wx' })
      );
      const currentSourceVersion = fileVersion(fs.statSync(source, { bigint: true }));
      if (JSON.stringify(currentSourceVersion) !== JSON.stringify(sourceIdentity)) {
        throw new Error(`${asset} changed while its gzip sidecar was being built`);
      }
      const sourceDigest = sourceHash.digest('hex');
      const compressedDigest = compressedHash.digest('hex');
      fs.renameSync(temporary, destination);
      const publishedSourceVersion = fileVersion(fs.statSync(source, { bigint: true }));
      if (JSON.stringify(publishedSourceVersion) !== JSON.stringify(sourceIdentity)) {
        throw new Error(`${asset} changed while its gzip sidecar was being published`);
      }
      const compressedVersion = fileVersion(fs.statSync(destination, { bigint: true }));
      const manifest = {
        version: 3,
        source: { ...sourceVersion, sha256: sourceDigest },
        compressed: {
          ...compressedVersion,
          sha256: compressedDigest
        }
      };
      fs.writeFileSync(manifestTemporary, JSON.stringify(manifest), { flag: 'wx' });
      fs.renameSync(manifestTemporary, manifestFile);
    } catch (error) {
      fs.rmSync(temporary, { force: true });
      fs.rmSync(manifestTemporary, { force: true });
      throw error;
    }
    results.push({ asset, source, destination, manifest: manifestFile, bytes: fs.statSync(destination).size });
  }
  return results;
}

if (require.main === module) {
  buildMapAssetSidecars({ assetRoot: path.join(__dirname, '..', 'assets') })
    .then(results => results.forEach(result => console.log(`${result.asset}: ${result.bytes} gzip bytes`)))
    .catch(error => {
      console.error(`Map asset compression failed: ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = { MAP_ASSETS, buildMapAssetSidecars };
