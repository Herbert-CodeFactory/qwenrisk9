'use strict';

const MapDepth = require('../public/js/map-depth');

test('draws a subtle offset land shadow without changing country geometry', () => {
  const operations = [];
  const ctx = {
    save: () => operations.push('save'), restore: () => operations.push('restore'),
    translate: (x, y) => operations.push(['translate', x, y]),
    fill: (path, rule) => operations.push(['fill', path, rule])
  };
  const paths = { a: {}, b: {} };
  MapDepth.drawLandShadow(ctx, paths, 2);
  expect(operations[0]).toBe('save');
  expect(operations).toContainEqual(['translate', 0, 1.5]);
  expect(operations).toContainEqual(['fill', paths.a, 'evenodd']);
  expect(operations).toContainEqual(['fill', paths.b, 'evenodd']);
  expect(operations.at(-1)).toBe('restore');
});
