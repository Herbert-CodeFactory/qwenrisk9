'use strict';

const TerrainRelief = require('../public/js/terrain-relief');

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
