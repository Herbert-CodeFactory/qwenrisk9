'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { afterEach, beforeEach, expect, test } = require('@jest/globals');
const { gunzipSync } = require('node:zlib');
const { createMapAssetHandler } = require('../src/map-asset-delivery');
const { MAP_ASSETS, buildMapAssetSidecars } = require('../scripts/build-map-assets');

let directory;
let baseUrl;
let server;

function writeMapSources(assetRoot, content) {
  for (const asset of MAP_ASSETS) {
    const source = path.join(assetRoot, asset);
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.writeFileSync(source, content);
  }
  return path.join(assetRoot, MAP_ASSETS[0]);
}

function updateCompressedManifest(file) {
  const stat = fs.statSync(`${file}.gz`, { bigint: true });
  const manifestFile = `${file}.gz.meta`;
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.compressed = {
    ...manifest.compressed,
    dev: stat.dev.toString(),
    ino: stat.ino.toString(),
    size: stat.size.toString(),
    mtimeNs: stat.mtimeNs.toString(),
    ctimeNs: stat.ctimeNs.toString()
  };
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
}

function requestAsset(headers) {
  return new Promise((resolve, reject) => {
    http.get(baseUrl, { headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks)
      }));
    }).on('error', reject);
  });
}

beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fossrisk-last-modified-'));
  const app = express();
  app.get('/map.json', (req, res, next) => {
    const file = path.join(directory, 'assets', MAP_ASSETS[0]);
    return createMapAssetHandler({ file })(req, res, next);
  });
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/map.json`;
});

afterEach(async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(directory, { recursive: true, force: true });
});

test('does not validate changed bytes using an unchanged Last-Modified timestamp', async () => {
  const assetRoot = path.join(directory, 'assets');
  const previous = Buffer.from('{"map":"old"}');
  const updated = Buffer.from('{"map":"new"}');
  const file = writeMapSources(assetRoot, previous);

  const sourceTime = Math.floor(Date.now() / 1000) - 30;
  const sidecarTime = sourceTime + 20;
  fs.utimesSync(file, sourceTime, sourceTime);
  await buildMapAssetSidecars({ assetRoot });
  fs.utimesSync(`${file}.gz`, sidecarTime, sidecarTime);
  updateCompressedManifest(file);
  const first = await requestAsset({ 'Accept-Encoding': 'gzip' });
  expect(first.status).toBe(200);
  expect(first.headers['last-modified']).toBeUndefined();
  expect(gunzipSync(first.body)).toEqual(previous);

  fs.writeFileSync(file, updated);
  fs.utimesSync(file, sourceTime + 1, sourceTime + 1);
  await buildMapAssetSidecars({ assetRoot });
  fs.utimesSync(`${file}.gz`, sidecarTime, sidecarTime);
  updateCompressedManifest(file);
  const refreshed = await requestAsset({
    'Accept-Encoding': 'gzip',
    'If-Modified-Since': new Date(sidecarTime * 1000).toUTCString()
  });

  expect(refreshed.status).toBe(200);
  expect(gunzipSync(refreshed.body)).toEqual(updated);
});

test('serves a validated sidecar without streaming source bytes at request time', async () => {
  const assetRoot = path.join(directory, 'assets');
  const content = Buffer.from('{"map":"cached"}');
  const file = writeMapSources(assetRoot, content);
  await buildMapAssetSidecars({ assetRoot });

  const sourceStream = jest.spyOn(fs, 'createReadStream');
  try {
    const response = await requestAsset({ 'Accept-Encoding': 'gzip' });
    expect(response.status).toBe(200);
    expect(gunzipSync(response.body)).toEqual(content);
    expect(sourceStream).not.toHaveBeenCalledWith(file);
  } finally {
    sourceStream.mockRestore();
  }
});
