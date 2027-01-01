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

test('low-zoom city markers render at 20 percent larger radius', () => {
  const previousWindow = global.window;
  global.window = { cityPopulation: () => 4 };
  try {
    let lights;
    jest.isolateModules(() => {
      ({ lights } = require('../public/js/night-atlas'));
    });
    const radii = [];
    const context = {
      save() {}, clip() {}, beginPath() {},
      arc(_x, _y, radius) { radii.push(radius); },
      fill() {}, restore() {}
    };
    lights(context, { scale: 4, x: 0, y: 0, width: 100, height: 100 },
      { test: { city: true, capital: true } }, { test: {} }, () => ({ x: 0, y: 0 }), 1);
    expect(radii).toEqual([(.85 + 4 * .43) * 1.2]);
  } finally {
    if (previousWindow === undefined) delete global.window;
    else global.window = previousWindow;
  }
});

test('larger city populations retain their existing relative size scaling', () => {
  expect(cityScale(12, 30) / cityScale(6, 30)).toBeCloseTo(Math.sqrt(2), 10);
});
