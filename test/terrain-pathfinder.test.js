'use strict';

const { findPath } = require('../src/terrain-pathfinder');

function graph(width, height, blocked = [], costs = {}) {
  const impassable = new Set(blocked);
  return { width, height, canTraverse: index => !impassable.has(index),
    edgeCost: (a, b) => costs[`${a}:${b}`] ?? 1 };
}

test('chooses a longer lower-cost route instead of crossing expensive terrain', () => {
  const grid = graph(3, 3, [], { '3:4': 9, '4:5': 9 });
  expect(findPath(grid, 3, 5)).toEqual({ path: [3, 0, 1, 2, 5], cost: 4 });
});

test('never crosses unavailable cells and returns null for an unreachable target', () => {
  const grid = graph(3, 3, [1, 4, 7]);
  expect(findPath(grid, 3, 5)).toBeNull();
  expect(findPath(grid, 4, 5)).toBeNull();
});

test('never crosses a blocked directed edge even when both endpoint cells are traversable', () => {
  const grid = { ...graph(3, 2), canCross: (a, b) => !(a === 0 && b === 1) };
  expect(findPath(grid, 0, 2)).toEqual({ path: [0, 3, 4, 1, 2], cost: 4 });
  expect(findPath(grid, 2, 0)).toEqual({ path: [2, 1, 0], cost: 2 });
  expect(() => findPath({ ...grid, canCross: () => undefined }, 0, 2)).toThrow('Invalid terrain crossing');
});

test('wraps longitude only for an explicitly wrapping global grid', () => {
  expect(findPath({ ...graph(4, 1), wrapX: true }, 0, 3)).toEqual({ path: [0, 3], cost: 1 });
  expect(findPath(graph(4, 1), 0, 3)).toEqual({ path: [0, 1, 2, 3], cost: 3 });
});

test('reconstructs long routes in order', () => {
  const result = findPath(graph(5000, 1), 0, 4999);
  expect(result.path).toHaveLength(5000);
  expect(result.path[0]).toBe(0);
  expect(result.path[4999]).toBe(4999);
  expect(result.cost).toBe(4999);
});

test('rejects invalid edge costs and bounded search exhaustions without returning partial routes', () => {
  const grid = { ...graph(3, 1), edgeCost: () => NaN };
  expect(() => findPath(grid, 0, 2)).toThrow('Invalid terrain edge cost');
  expect(findPath({ ...graph(3, 1), maxVisited: 1 }, 0, 2)).toEqual({ error: 'Search limit exceeded' });
});
