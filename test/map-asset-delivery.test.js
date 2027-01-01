'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { afterEach, beforeEach, expect, test } = require('@jest/globals');
const { fn: mockFn } = require('@jest/globals').jest;
const { gzipSync, gunzipSync } = require('node:zlib');
const { createMapAssetHandler } = require('../src/map-asset-delivery');
const { MAP_ASSETS, buildMapAssetSidecars } = require('../scripts/build-map-assets');

let directory;
let app;
let server;
let baseUrl;

function requestAsset(headers = {}, route = '/map.json') {
  return new Promise((resolve, reject) => {
    const request = http.get(new URL(route, baseUrl), { headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks)
      }));
    });
    request.on('error', reject);
  });
}

function writeMapAssetSources(assetRoot, content) {
  for (const asset of MAP_ASSETS) {
    const source = path.join(assetRoot, asset);
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.writeFileSync(source, content);
  }
  return path.join(assetRoot, MAP_ASSETS[0]);
}

function fileVersion(file) {
  const stat = fs.statSync(file, { bigint: true });
  return {
    dev: stat.dev.toString(),
    ino: stat.ino.toString(),
    size: stat.size.toString(),
    mtimeNs: stat.mtimeNs.toString(),
    ctimeNs: stat.ctimeNs.toString()
  };
}

function updateCompressedManifest(file) {
  const manifestFile = `${file}.gz.meta`;
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.compressed = { ...manifest.compressed, ...fileVersion(`${file}.gz`) };
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
}

beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fossrisk-map-assets-'));
  app = express();
  const file = path.join(directory, 'map.json');
  app.get('/map.json', createMapAssetHandler({ file }));
  app.use(express.static(directory));
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/map.json`;
});

afterEach(async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(directory, { recursive: true, force: true });
});

test('serves a fresh precompressed asset with conditional ETag support', async () => {
  const assetRoot = path.join(directory, 'assets');
  const content = Buffer.from('{"map":"ready"}');
  const file = writeMapAssetSources(assetRoot, content);
  app.get('/built-map.json', createMapAssetHandler({ file }));
  await buildMapAssetSidecars({ assetRoot });

  const response = await requestAsset({ 'Accept-Encoding': 'gzip' }, '/built-map.json');
  expect(response.status).toBe(200);
  expect(response.headers['content-encoding']).toBe('gzip');
  expect(gunzipSync(response.body)).toEqual(content);
  const etag = response.headers.etag;
  const compressed = fs.readFileSync(`${file}.gz`);
  const expectedEtag = `"sha256-${crypto.createHash('sha256').update(compressed).digest('hex')}"`;
  expect(etag).toBe(expectedEtag);

  const cached = await requestAsset({ 'Accept-Encoding': 'gzip', 'If-None-Match': etag }, '/built-map.json');
  expect(cached.status).toBe(304);
});

test('shares one in-memory sidecar read across concurrent map requests', async () => {
  const assetRoot = path.join(directory, 'assets');
  const content = Buffer.from('{"map":"cached"}');
  const file = writeMapAssetSources(assetRoot, content);
  await buildMapAssetSidecars({ assetRoot });
  const readCompressed = mockFn(compressedFile => fs.promises.readFile(compressedFile));
  app.get('/cached-map.json', createMapAssetHandler({ file, readCompressed }));

  const responses = await Promise.all(Array.from({ length: 5 }, () =>
    requestAsset({ 'Accept-Encoding': 'gzip' }, '/cached-map.json')));

  expect(readCompressed).toHaveBeenCalledTimes(1);
  expect(responses.map(response => response.status)).toEqual([200, 200, 200, 200, 200]);
  for (const response of responses) expect(gunzipSync(response.body)).toEqual(content);
});

test('falls back to fresh runtime compression when the sidecar is stale', async () => {
  const file = path.join(directory, 'map.json');
  fs.writeFileSync(file, '{"map":"new"}');
  fs.writeFileSync(`${file}.gz`, gzipSync(Buffer.from('{"map":"old"}')));
  fs.utimesSync(`${file}.gz`, new Date(1000), new Date(1000));
  fs.utimesSync(file, new Date(2000), new Date(2000));

  const response = await requestAsset({ 'Accept-Encoding': 'gzip' });
  expect(response.status).toBe(200);
  expect(response.headers['content-encoding']).toBe('gzip');
  expect(gunzipSync(response.body).toString()).toBe('{"map":"new"}');
});

test('map asset build creates valid sidecars for configured public data', async () => {
  const assetRoot = path.join(directory, 'assets');
  fs.mkdirSync(path.join(assetRoot, 'terrain'), { recursive: true });
  const assets = ['provinces-8857.json', 'sea-zones.json', 'terrain/waterways.json'];
  const content = Buffer.from('{"asset":"test"}');
  for (const asset of assets) fs.writeFileSync(path.join(assetRoot, asset), content);

  const results = await buildMapAssetSidecars({ assetRoot });

  expect(results.map(result => result.asset)).toEqual(assets);
  for (const asset of assets) {
    const source = path.join(assetRoot, asset);
    const compressed = fs.readFileSync(`${source}.gz`);
    expect(gunzipSync(compressed)).toEqual(content);
    const manifest = JSON.parse(fs.readFileSync(`${source}.gz.meta`, 'utf8'));
    expect(manifest.version).toBe(3);
    expect(Object.keys(manifest.source).sort()).toEqual(['ctimeNs', 'dev', 'ino', 'mtimeNs', 'sha256', 'size']);
    expect(Object.keys(manifest.compressed).sort()).toEqual(['ctimeNs', 'dev', 'ino', 'mtimeNs', 'sha256', 'size']);
    expect(manifest.source).toMatchObject(fileVersion(source));
    expect(manifest.compressed).toMatchObject(fileVersion(`${source}.gz`));
    expect(manifest.source.sha256).toBe(crypto.createHash('sha256').update(content).digest('hex'));
    expect(manifest.compressed.size).toBe(String(compressed.length));
    expect(manifest.compressed.sha256).toBe(crypto.createHash('sha256').update(compressed).digest('hex'));
  }
});
test('refreshes a rebuilt same-size sidecar even when its timestamp is unchanged', async () => {
  const assetRoot = path.join(directory, 'assets');
  const previous = Buffer.from('{"map":"old"}');
  const updated = Buffer.from('{"map":"new"}');
  const file = writeMapAssetSources(assetRoot, previous);
  const sidecar = `${file}.gz`;
  app.get('/asset-map.json', createMapAssetHandler({ file }));

  const sourceTime = Math.floor(Date.now() / 1000) - 30;
  const sidecarTime = sourceTime + 20;
  fs.utimesSync(file, sourceTime, sourceTime);
  await buildMapAssetSidecars({ assetRoot });
  fs.utimesSync(sidecar, sidecarTime, sidecarTime);
  updateCompressedManifest(file);
  const first = await requestAsset({ 'Accept-Encoding': 'gzip' }, '/asset-map.json');
  const previousStat = fs.statSync(sidecar);

  fs.writeFileSync(file, updated);
  fs.utimesSync(file, sourceTime + 1, sourceTime + 1);
  await buildMapAssetSidecars({ assetRoot });
  fs.utimesSync(sidecar, sidecarTime, sidecarTime);
  updateCompressedManifest(file);
  const updatedStat = fs.statSync(sidecar);
  expect(updatedStat.size).toBe(previousStat.size);
  expect(updatedStat.mtimeMs).toBe(previousStat.mtimeMs);

  const refreshed = await requestAsset({
    'Accept-Encoding': 'gzip',
    'If-None-Match': first.headers.etag
  }, '/asset-map.json');

  expect(refreshed.status).toBe(200);
  expect(refreshed.headers.etag).not.toBe(first.headers.etag);
  expect(gunzipSync(refreshed.body)).toEqual(updated);
});

test('rejects a stale sidecar whose timestamp is newer than the changed source', async () => {
  const assetRoot = path.join(directory, 'assets');
  const previous = Buffer.from('{"map":"old"}');
  const updated = Buffer.from('{"map":"new"}');
  const file = writeMapAssetSources(assetRoot, previous);
  const sidecar = `${file}.gz`;
  app.get('/asset-map.json', createMapAssetHandler({ file }));

  const sourceTime = Math.floor(Date.now() / 1000) - 30;
  const sidecarTime = sourceTime + 20;
  fs.utimesSync(file, sourceTime, sourceTime);
  await buildMapAssetSidecars({ assetRoot });
  fs.utimesSync(sidecar, sidecarTime, sidecarTime);
  fs.writeFileSync(file, updated);
  fs.utimesSync(file, sourceTime + 1, sourceTime + 1);
  fs.utimesSync(sidecar, sidecarTime, sidecarTime);

  const response = await requestAsset({ 'Accept-Encoding': 'gzip' }, '/asset-map.json');

  expect(response.status).toBe(200);
  expect(gunzipSync(response.body)).toEqual(updated);
});

test('rejects a same-size in-place source update that preserves its mtime', async () => {
  const assetRoot = path.join(directory, 'assets');
  const previous = Buffer.from('{"map":"old"}');
  const updated = Buffer.from('{"map":"new"}');
  const file = writeMapAssetSources(assetRoot, previous);
  app.get('/stale-map.json', createMapAssetHandler({ file }));
  const sourceTime = Math.floor(Date.now() / 1000) - 30;
  fs.utimesSync(file, sourceTime, sourceTime);
  await buildMapAssetSidecars({ assetRoot });
  const previousStat = fs.statSync(file, { bigint: true });

  fs.writeFileSync(file, updated);
  fs.utimesSync(file, sourceTime, sourceTime);
  const updatedStat = fs.statSync(file, { bigint: true });
  expect(updatedStat.size).toBe(previousStat.size);
  expect(updatedStat.mtimeNs).toBe(previousStat.mtimeNs);
  expect(updatedStat.ctimeNs).not.toBe(previousStat.ctimeNs);

  const response = await requestAsset({ 'Accept-Encoding': 'gzip' }, '/stale-map.json');

  expect(response.status).toBe(200);
  expect(gunzipSync(response.body)).toEqual(updated);
});
