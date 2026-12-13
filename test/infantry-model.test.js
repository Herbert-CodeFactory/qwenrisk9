'use strict';
const { drawInfantry } = require('../public/js/infantry-model');
test('draws a complete infantry model using canvas polygon faces', () => {
  const ctx = { beginPath: jest.fn(), moveTo: jest.fn(), lineTo: jest.fn(), closePath: jest.fn(), fill: jest.fn(), stroke: jest.fn(), save: jest.fn(), restore: jest.fn(), translate: jest.fn(), scale: jest.fn() };
  drawInfantry(ctx, 10, 20, 1);
  expect(ctx.fill.mock.calls.length).toBeGreaterThan(10);
  expect(ctx.moveTo.mock.calls.length).toBe(ctx.fill.mock.calls.length);
  expect(ctx.save).toHaveBeenCalledTimes(1);
  expect(ctx.restore).toHaveBeenCalledTimes(1);
});
