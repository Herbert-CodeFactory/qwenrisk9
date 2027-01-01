'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { afterEach, beforeEach, expect, test } = require('@jest/globals');
const { fn: mockFn } = require('@jest/globals').jest;
const { gzipSync, gunzipSync } = require('node:zlib');
const { createMapAssetHandler } = require('../src/map-asset-delivery');
const { buildMapAssetSidecars } = require('../scripts/build-map-assets');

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
  const file = path.join(directory, 'map.json');
  const content = Buffer.from('{"map":"ready"}');
  fs.writeFileSync(file, content);
  fs.writeFileSync(`${file}.gz`, gzipSync(content));
  const future = new Date(Date.now() + 1000);
  fs.utimesSync(`${file}.gz`, future, future);

  const response = await requestAsset({ 'Accept-Encoding': 'gzip' });
  expect(response.status).toBe(200);
  expect(response.headers['content-encoding']).toBe('gzip');
  expect(gunzipSync(response.body)).toEqual(content);
  const etag = response.headers.etag;
  expect(etag).toBeTruthy();

  const cached = await requestAsset({ 'Accept-Encoding': 'gzip', 'If-None-Match': etag });
  expect(cached.status).toBe(304);
});

test('shares one in-memory sidecar read across concurrent map requests', async () => {
  const file = path.join(directory, 'map.json');
  const content = Buffer.from('{"map":"cached"}');
  fs.writeFileSync(file, content);
  fs.writeFileSync(`${file}.gz`, gzipSync(content));
  const future = new Date(Date.now() + 1000);
  fs.utimesSync(`${file}.gz`, future, future);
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
    const compressed = fs.readFileSync(`${path.join(assetRoot, asset)}.gz`);
    expect(gunzipSync(compressed)).toEqual(content);
  }
});
