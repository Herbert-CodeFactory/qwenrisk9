'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const tileDirectory = path.join(root, 'assets', 'terrain', 'tiles');
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

test('global level-one relief manifest covers the pyramid and matches its PNG hashes', () => {
  const metadata = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'terrain', 'metadata.json'), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(tileDirectory, 'manifest.json'), 'utf8'));
  expect(manifest.basemapSha256).toBe(metadata.basemapSha256);
  expect(manifest.basemapSha256).toBe(sha256(fs.readFileSync(path.join(root, 'assets', 'world-basemap-8857.json'))));
  expect(manifest.bounds).toEqual(metadata.bounds);
  expect(manifest.levels).toEqual([1]);
  expect(manifest.omitted).toEqual([]);
  const expectedKeys = [];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 16; col++) expectedKeys.push(`1/${col}/${row}`);
  expect(Object.keys(manifest.tiles).sort()).toEqual(expectedKeys.sort());
  expect(Object.keys(manifest.tileSha256).sort()).toEqual(expectedKeys.sort());
  expect(Object.keys(manifest.tileSources).sort()).toEqual(expectedKeys.sort());
  for (const key of expectedKeys) {
    const [level, col, row] = key.split('/');
    const name = `${level}-${col}-${row}.png`;
    expect(manifest.tiles[key]).toBe(`/assets/terrain/tiles/${name}`);
    expect(manifest.tileSources[key]).toEqual([{ name: 'ETOPO_2022_v1_60s_N90W180_surface.tif',
      sha256: '9d27d4b8ea8e76977e2988bca667d7c8fa68b927355feffcddd6b4875a7fd08e' }]);
    const png = fs.readFileSync(path.join(tileDirectory, name));
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(256);
    expect(png.readUInt32BE(20)).toBe(256);
    expect(sha256(png)).toBe(manifest.tileSha256[key]);
  }
});
