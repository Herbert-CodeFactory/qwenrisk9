'use strict';

const TerrainTiles = require('../public/js/terrain-tiles');

test('loads a visible detailed tile only at sufficient zoom and preserves its projected bounds', () => {
  const images = [];
  function makeImage() { const image = {}; images.push(image); return image; }
  let redraws = 0;
  const metadata = { bounds: [0, 0, 2048, 1024] };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, levels: [0], tiles: { '0/0/0': '/assets/terrain/tiles/0-0-0.png' } };
  const layer = TerrainTiles.create(manifest, metadata, { x: 0, y: 1024, scale: 1 }, makeImage, () => true, () => redraws++);
  expect(layer.visible({ x: 0, y: 0, scale: 0.1 }, 256, 256, 1)).toEqual([]);
  expect(images).toHaveLength(0);
  expect(layer.visible({ x: 0, y: 0, scale: 1 }, 256, 256, 1)).toEqual([]);
  expect(images).toHaveLength(1);
  expect(images[0].src).toBe('/assets/terrain/tiles/0-0-0.png');
  images[0].onload();
  expect(redraws).toBe(1);
  expect(layer.visible({ x: 0, y: 0, scale: 1 }, 256, 256, 1)).toEqual([{ image: images[0], bounds: [0, 768, 256, 1024], opaque: true }]);
});

test('does not use a tile that fails opacity verification', () => {
  let image;
  const metadata = { bounds: [0, 0, 2048, 1024] };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, levels: [0], tiles: { '0/0/0': '/assets/terrain/tiles/0-0-0.png' } };
  const layer = TerrainTiles.create(manifest, metadata, { x: 0, y: 1024, scale: 1 }, () => (image = {}), () => false, () => {});
  layer.visible({ x: 0, y: 0, scale: 1 }, 256, 256, 1); image.onload();
  expect(layer.visible({ x: 0, y: 0, scale: 1 }, 256, 256, 1)).toEqual([]);
});

test('rejects mismatched map bounds and unsafe tile paths', () => {
  const metadata = { bounds: [0, 0, 2048, 1024] }, fit = { x: 0, y: 1024, scale: 1 };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: [0, 0, 1, 1], levels: [0], tiles: {} };
  expect(() => TerrainTiles.create(manifest, metadata, fit, () => ({}), () => true, () => {})).toThrow('Invalid terrain tile manifest');
  manifest.bounds = metadata.bounds; manifest.tiles['0/0/0'] = '/assets/terrain/tiles/../../private.png';
  const createImage = jest.fn(() => ({}));
  const layer = TerrainTiles.create(manifest, metadata, fit, createImage, () => true, () => {});
  expect(layer.visible({ x: 0, y: 0, scale: 1 }, 256, 256, 1)).toEqual([]);
  expect(createImage).not.toHaveBeenCalled();
});

test('rejects tile manifests whose basemap identity differs from the relief metadata', () => {
  const metadata = { bounds: [0, 0, 2048, 1024], basemapSha256: 'a'.repeat(64) };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, basemapSha256: 'b'.repeat(64), levels: [0], tiles: {} };
  const create = () => TerrainTiles.create(manifest, metadata, { x: 0, y: 1024, scale: 1 }, () => ({}), () => true, () => {});
  expect(create).toThrow('Invalid terrain tile manifest');
  manifest.basemapSha256 = metadata.basemapSha256;
  expect(create().visible({ x: 0, y: 0, scale: 1 }, 256, 256, 1)).toEqual([]);
});

test('feathers a detailed tile into the coarse relief at its edges', () => {
  const coarse = new Uint8ClampedArray(5 * 5 * 4), detailed = new Uint8ClampedArray(5 * 5 * 4);
  for (let i = 0; i < coarse.length; i += 4) {
    coarse[i] = coarse[i + 1] = coarse[i + 2] = 100; coarse[i + 3] = 255;
    detailed[i] = detailed[i + 1] = detailed[i + 2] = 200; detailed[i + 3] = 255;
  }
  const result = TerrainTiles.feather(coarse, detailed, 5, 5, 2);
  expect(result[0]).toBe(100);
  expect(result[(1 * 5 + 1) * 4]).toBe(150);
  expect(result[(2 * 5 + 2) * 4]).toBe(200);
  expect(result.every((n, i) => (i % 4 === 3 ? n === 255 : true))).toBe(true);
  detailed[3] = 0;
  expect(() => TerrainTiles.feather(coarse, detailed, 5, 5, 2)).toThrow('Transparent terrain tile');
});

test('keeps detail along a shared edge when the adjacent tile is ready', () => {
  const coarse = new Uint8ClampedArray(5 * 5 * 4), detail = new Uint8ClampedArray(5 * 5 * 4);
  for (let i = 0; i < coarse.length; i += 4) {
    coarse[i] = coarse[i + 1] = coarse[i + 2] = 100; coarse[i + 3] = 255;
    detail[i] = detail[i + 1] = detail[i + 2] = 200; detail[i + 3] = 255;
  }
  const result = TerrainTiles.feather(coarse, detail, 5, 5, 2, { left: false, right: true, top: true, bottom: true });
  expect(result[(2 * 5) * 4]).toBe(200);
  expect(result[(2 * 5 + 4) * 4]).toBe(100);
  expect(result[0]).toBe(100);
});

test('rebuilds neighbouring tiles when an adjacent tile finishes loading', () => {
  const images = [], calls = [], metadata = { bounds: [0, 0, 2048, 1024] };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, levels: [0], tiles: {
    '0/0/0': '/assets/terrain/tiles/a.png', '0/1/0': '/assets/terrain/tiles/b.png' } };
  const layer = TerrainTiles.create(manifest, metadata, { x: 0, y: 1024, scale: 1 },
    () => { const image = {}; images.push(image); return image; },
    (image, bounds, edges) => { calls.push({ image, edges }); return true; }, () => {});
  layer.visible({ x: 0, y: 0, scale: 1 }, 512, 256, 1);
  expect(images).toHaveLength(2);
  images[0].onload();
  expect(calls.at(-1).edges.right).toBe(true);
  images[1].onload();
  expect(layer.visible({ x: 0, y: 0, scale: 1 }, 512, 256, 1)).toHaveLength(2);
  expect(calls.filter(call => call.image === images[0]).at(-1).edges.right).toBe(false);
  expect(calls.filter(call => call.image === images[1]).at(-1).edges.left).toBe(false);
});

test('keeps feathering towards a neighbouring tile that fails to load', () => {
  const images = [], calls = [], metadata = { bounds: [0, 0, 2048, 1024] };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, levels: [0], tiles: {
    '0/0/0': '/assets/terrain/tiles/a.png', '0/1/0': '/assets/terrain/tiles/b.png' } };
  const layer = TerrainTiles.create(manifest, metadata, { x: 0, y: 1024, scale: 1 },
    () => { const image = {}; images.push(image); return image; },
    (image, bounds, edges) => { calls.push({ image, edges }); return true; }, () => {});
  layer.visible({ x: 0, y: 0, scale: 1 }, 512, 256, 1);
  images[0].onload(); images[1].onerror();
  expect(layer.visible({ x: 0, y: 0, scale: 1 }, 512, 256, 1)).toHaveLength(1);
  expect(calls.filter(call => call.image === images[0]).at(-1).edges.right).toBe(true);
});

test('finds available tiles after many empty visible grid cells', () => {
  const images = [], metadata = { bounds: [0, 0, 8192, 4096] };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, levels: [2],
    tiles: { '2/15/8': '/assets/terrain/tiles/last.png' } };
  const layer = TerrainTiles.create(manifest, metadata, { x: 0, y: 4096, scale: 1 },
    () => { const image = {}; images.push(image); return image; }, () => true, () => {});
  layer.visible({ x: 0, y: 0, scale: 1 }, 4096, 2304, 1);
  expect(images).toHaveLength(1);
  expect(images[0].src).toBe('/assets/terrain/tiles/last.png');
});

test('uses the parent tile while detailed coverage is loading, then switches to detail', () => {
  const images = [], prepares = [], metadata = { bounds: [0, 0, 2048, 1024] };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, levels: [0, 1], tiles: {
    '0/0/0': '/assets/terrain/tiles/parent.png', '1/0/0': '/assets/terrain/tiles/detail.png' } };
  const layer = TerrainTiles.create(manifest, metadata, { x: 0, y: 1024, scale: 1 },
    () => { const image = { width: 256, height: 256 }; images.push(image); return image; },
    (image, bounds, edges, fallback) => { prepares.push({ image, fallback }); return true; }, () => {});
  const view = { x: 0, y: 0, scale: 2 };
  expect(layer.visible(view, 256, 256, 1)).toEqual([]);
  const parent = images.find(image => image.src.endsWith('/parent.png'));
  const detail = images.find(image => image.src.endsWith('/detail.png'));
  expect(parent).toBeDefined(); expect(detail).toBeDefined();
  parent.onload();
  expect(layer.visible(view, 256, 256, 1)).toEqual([{ image: parent, bounds: [0, 896, 128, 1024],
    sourceBounds: [0, 768, 256, 1024], opaque: true }]);
  detail.onload();
  expect(layer.visible(view, 256, 256, 1)).toEqual([{ image: detail, bounds: [0, 896, 128, 1024], opaque: true }]);
  expect(prepares.filter(item => item.image === detail).at(-1).fallback).toEqual({ image: parent, bounds: [0, 768, 256, 1024] });
});

test('uses an available parent when the detailed tile is absent from the manifest', () => {
  const images = [], metadata = { bounds: [0, 0, 2048, 1024] };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, levels: [0, 1], tiles: {
    '0/0/0': '/assets/terrain/tiles/parent.png', '1/1/0': '/assets/terrain/tiles/other.png' } };
  const layer = TerrainTiles.create(manifest, metadata, { x: 0, y: 1024, scale: 1 },
    () => { const image = { width: 256, height: 256 }; images.push(image); return image; }, () => true, () => {});
  const view = { x: 0, y: 0, scale: 2 };
  layer.visible(view, 256, 256, 1);
  expect(images).toHaveLength(1);
  images[0].onload();
  expect(layer.visible(view, 256, 256, 1)[0].sourceBounds).toEqual([0, 768, 256, 1024]);
});

test('rebuilds detail to blend against a parent that loads later', () => {
  const images = [], prepares = [], metadata = { bounds: [0, 0, 2048, 1024] };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, levels: [0, 1], tiles: {
    '0/0/0': '/assets/terrain/tiles/parent.png', '1/0/0': '/assets/terrain/tiles/detail.png' } };
  const layer = TerrainTiles.create(manifest, metadata, { x: 0, y: 1024, scale: 1 },
    () => { const image = { width: 256, height: 256 }; images.push(image); return image; },
    (image, bounds, edges, fallback) => { prepares.push({ image, fallback }); return true; }, () => {});
  const view = { x: 0, y: 0, scale: 2 };
  layer.visible(view, 256, 256, 1);
  const parent = images.find(image => image.src.endsWith('/parent.png'));
  const detail = images.find(image => image.src.endsWith('/detail.png'));
  detail.onload();
  expect(prepares.filter(item => item.image === detail).at(-1).fallback).toBeNull();
  parent.onload();
  layer.visible(view, 256, 256, 1);
  expect(prepares.filter(item => item.image === detail).at(-1).fallback).toEqual({ image: parent, bounds: [0, 768, 256, 1024] });
});

test('keeps the parent visible after the detailed tile fails', () => {
  const images = [], metadata = { bounds: [0, 0, 2048, 1024] };
  const manifest = { version: 1, crs: 'EPSG:8857', bounds: metadata.bounds, levels: [0, 1], tiles: {
    '0/0/0': '/assets/terrain/tiles/parent.png', '1/0/0': '/assets/terrain/tiles/detail.png' } };
  const layer = TerrainTiles.create(manifest, metadata, { x: 0, y: 1024, scale: 1 },
    () => { const image = { width: 256, height: 256 }; images.push(image); return image; }, () => true, () => {});
  const view = { x: 0, y: 0, scale: 2 };
  layer.visible(view, 256, 256, 1);
  images.find(image => image.src.endsWith('/detail.png')).onerror();
  const parent = images.find(image => image.src.endsWith('/parent.png'));
  parent.onload();
  expect(layer.visible(view, 256, 256, 1)[0]).toEqual({ image: parent, bounds: [0, 896, 128, 1024],
    sourceBounds: [0, 768, 256, 1024], opaque: true });
});
