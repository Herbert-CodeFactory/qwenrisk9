'use strict';

const TerrainRelief = require('../public/js/terrain-relief');

test('ocean colour and subdued relief share the same projection', () => {
  const calls = [];
  const opacity = [];
  const ctx = { globalAlpha: 1, save() {}, restore() {}, drawImage(...args) { calls.push(args); opacity.push(this.globalAlpha); } };
  TerrainRelief.drawOcean(ctx,'shade',{bounds:[-10,-5,10,5]},{x:100,y:50,scale:2},'water');
  expect(calls).toEqual([['water',80,40,40,20],['shade',80,40,40,20]]);
  expect(opacity[0]).toBeGreaterThan(.4);
  expect(opacity[0]).toBeLessThan(.75);
  expect(opacity[1]).toBeLessThan(.12);
});

test('draws subdued global relief beneath the ocean without changing land geometry', () => {
  const calls = [];
  const ctx = { save: () => calls.push(['save']), restore: () => calls.push(['restore']),
    drawImage: (...args) => calls.push(['image', ...args]) };
  const image = {};
  TerrainRelief.drawOcean(ctx, image, { bounds: [-10, -5, 10, 5] }, { x: 100, y: 50, scale: 2 });
  expect(calls).toContainEqual(['image', image, 80, 40, 40, 20]);
  expect(ctx.globalAlpha).toBe(0.35);
});

test('draws the natural-color underlay clipped to the land geometry', () => {
  const calls = [];
  const ctx = { save: () => calls.push(['save']), restore: () => calls.push(['restore']),
    clip: (...args) => calls.push(['clip', ...args]), drawImage: (...args) => calls.push(['image', ...args]) };
  const image = {}, mask = {};
  TerrainRelief.drawBase(ctx, image, mask, { bounds: [-10, -5, 10, 5] }, { x: 100, y: 50, scale: 2 });
  expect(calls).toEqual([['save'], ['clip', mask, 'evenodd'], ['image', image, 80, 40, 40, 20], ['restore']]);
});

test('projects relief bounds into map coordinates and clips it to land', () => {
  const calls = [];
  const ctx = { save: () => calls.push(['save']), restore: () => calls.push(['restore']),
    clip: (...args) => calls.push(['clip', ...args]), drawImage: (...args) => calls.push(['image', ...args]) };
  const image = {}, mask = {};
  TerrainRelief.draw(ctx, image, mask, { bounds: [-10, -5, 10, 5] }, { x: 100, y: 50, scale: 2 }, 0.6);
  expect(calls).toContainEqual(['clip', mask, 'evenodd']);
  expect(calls).toContainEqual(['image', image, 80, 40, 40, 20]);
  expect(ctx.globalAlpha).toBe(0.6);
  expect(ctx.globalCompositeOperation).toBe('overlay');
  expect(calls.at(-1)).toEqual(['restore']);
});

test('does not draw relief when switched off', () => {
  const ctx = { save: jest.fn(), drawImage: jest.fn() };
  TerrainRelief.draw(ctx, {}, {}, { bounds: [-10, -5, 10, 5] }, { x: 100, y: 50, scale: 2 }, 0);
  expect(ctx.save).not.toHaveBeenCalled();
  expect(ctx.drawImage).not.toHaveBeenCalled();
});

test('replaces coarse relief under an opaque detailed tile without double blending', () => {
  const calls = [];
  const ctx = { save: () => calls.push(['save']), restore: () => calls.push(['restore']),
    clip: (...args) => calls.push(['clip', ...args]), beginPath: () => calls.push(['beginPath']),
    rect: (...args) => calls.push(['rect', ...args]), drawImage: (...args) => calls.push(['image', ...args]) };
  const coarse = {}, tile = {}, mask = {};
  TerrainRelief.draw(ctx, coarse, mask, { bounds: [0, 0, 100, 50] }, { x: 10, y: 120, scale: 2 }, 0.6,
    [{ image: tile, bounds: [25, 10, 50, 30], opaque: true }]);
  expect(calls).toContainEqual(['rect', 10, 20, 200, 100]);
  expect(calls).toContainEqual(['rect', 60, 60, 50, 40]);
  expect(calls).toContainEqual(['clip', 'evenodd']);
  expect(calls).toContainEqual(['image', tile, 60, 60, 50, 40]);
  expect(calls.findIndex(x => x[0] === 'clip' && x[1] === 'evenodd')).toBeLessThan(calls.findIndex(x => x[0] === 'image' && x[1] === coarse));
});

test('keeps coarse relief when a detailed tile has missing data', () => {
  const ctx = { save: jest.fn(), restore: jest.fn(), clip: jest.fn(), drawImage: jest.fn(), beginPath: jest.fn(), rect: jest.fn() };
  const coarse = {}, tile = {};
  TerrainRelief.draw(ctx, coarse, {}, { bounds: [0, 0, 100, 50] }, { x: 0, y: 0, scale: 1 }, 1,
    [{ image: tile, bounds: [0, 0, 50, 50], opaque: false }]);
  expect(ctx.drawImage).toHaveBeenCalledTimes(1);
  expect(ctx.drawImage.mock.calls[0][0]).toBe(coarse);
  expect(ctx.beginPath).not.toHaveBeenCalled();
});

test('crops a parent tile to its requested child area without stretching the whole parent', () => {
  const calls = [];
  const ctx = { save: () => {}, restore: () => {}, clip: () => {}, beginPath: () => {}, rect: () => {},
    drawImage: (...args) => calls.push(args) };
  const parent = { width: 256, height: 256 };
  TerrainRelief.draw(ctx, {}, {}, { bounds: [0, 0, 2048, 1024] }, { x: 0, y: 1024, scale: 1 }, 1,
    [{ image: parent, bounds: [0, 896, 128, 1024], sourceBounds: [0, 768, 256, 1024], opaque: true }]);
  expect(calls).toContainEqual([parent, 0, 0, 128, 128, 0, 0, 128, 128]);
});

test('does not cut a hole in global relief for an invalid parent crop', () => {
  const ctx = { save: jest.fn(), restore: jest.fn(), clip: jest.fn(), beginPath: jest.fn(), rect: jest.fn(), drawImage: jest.fn() };
  const parent = { width: 256, height: 256 };
  TerrainRelief.draw(ctx, {}, {}, { bounds: [0, 0, 2048, 1024] }, { x: 0, y: 1024, scale: 1 }, 1,
    [{ image: parent, bounds: [0, 896, 128, 1024], sourceBounds: [1, 768, 256, 1024], opaque: true }]);
  expect(ctx.drawImage).toHaveBeenCalledTimes(1);
  expect(ctx.beginPath).not.toHaveBeenCalled();
});
