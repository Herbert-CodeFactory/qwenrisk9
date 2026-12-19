const { plan, tilesFor, buildings, labelGap } = require('../public/js/night-atlas');

test('zoomed city names leave room for the roofs and selection frame', () => {
  for (let n = 1; n <= 6; n++) {
    for (const [x,,w] of buildings(n)) expect(labelGap(n,42)).toBeGreaterThan(2*(Math.abs(x)+w)+4);
  }
});

test('building tiers grow in place and reverse without randomizing the town', () => {
  expect(buildings(0)).toEqual([]);
  const stages = Array.from({ length: 7 }, (_, n) => buildings(n));
  for (let n = 6; n > 0; n--) {
    expect(buildings(n)).toEqual(stages[n]);
    expect(stages[n].slice(0, -3)).toEqual(stages[n-1]);
    expect(stages[n]).toHaveLength(n * 3);
  }
  expect(buildings(10)).toEqual(stages[6]);
});

test('each population tier expands the footprint while retaining the existing lights', () => {
  let previous = [];
  for (let population = 1; population <= 6; population++) {
    const lights = plan('SWE', population);
    expect(lights.length).toBeGreaterThan(previous.length);
    expect(lights.slice(0, previous.length)).toEqual(previous);
    const reach = points => Math.max(0, ...points.map(([x, y]) => Math.hypot(x, y)));
    expect(reach(lights)).toBeGreaterThan(reach(previous));
    previous = lights;
  }
  expect(plan('SWE', 0)).toEqual([]);
  expect(plan('SWE', 5)).not.toEqual(plan('NOR', 5));
});

test('detail requests stay inside the world and stop outside it', () => {
  expect(tilesFor(-4, -2, 1, 1)).toEqual([[0, 0]]);
  expect(tilesFor(31.5, 15.5, 35, 18)).toEqual([[31, 15]]);
  expect(tilesFor(35, 18, 38, 20)).toEqual([]);
});
