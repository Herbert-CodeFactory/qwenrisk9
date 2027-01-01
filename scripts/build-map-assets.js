'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createGzip } = require('node:zlib');
const { pipeline } = require('node:stream/promises');

const MAP_ASSETS = ['provinces-8857.json', 'sea-zones.json', 'terrain/waterways.json'];

async function buildMapAssetSidecars({ assetRoot }) {
  const results = [];
  for (const asset of MAP_ASSETS) {
    const source = path.join(assetRoot, asset);
    const destination = `${source}.gz`;
    const temporary = `${destination}.${process.pid}.tmp`;
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    try {
      await pipeline(
        fs.createReadStream(source),
        createGzip({ level: 1 }),
        fs.createWriteStream(temporary, { flags: 'wx' })
      );
      fs.renameSync(temporary, destination);
    } catch (error) {
      fs.rmSync(temporary, { force: true });
      throw error;
    }
    results.push({ asset, source, destination, bytes: fs.statSync(destination).size });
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
