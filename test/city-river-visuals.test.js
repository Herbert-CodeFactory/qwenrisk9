const { cityScale } = require('../public/js/night-atlas');

test('major river strokes are 20 percent wider without changing zoom scaling', () => {
  global.window = {};
  require('../public/js/waterways');
  const { riverWidth } = global.window.Waterways;
  expect(riverWidth(2, 20, 1)).toBeCloseTo(Math.max(.85, (11 - 2) * 20 * .012) * 1.2);
  expect(riverWidth(2, 40, 2) / riverWidth(2, 20, 1)).toBeCloseTo(4);
  delete global.window;
});

test('city visual scale is 20 percent larger at representative zoom levels', () => {
  for (const zoom of [4, 12, 32, 60]) {
    const scale = cityScale(4, zoom);
    expect(scale / (1.3 * (zoom <= 18 ? zoom / 20 : .9 + Math.min(32, zoom - 18) * .04 + Math.max(0, zoom - 50) * .019))).toBeCloseTo(1.2, 10);
  }
});

test('larger city populations retain their existing relative size scaling', () => {
  expect(cityScale(12, 30) / cityScale(6, 30)).toBeCloseTo(Math.sqrt(2), 10);
});
