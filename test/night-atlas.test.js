const { plan, tilesFor, buildings, labelGap, projectLot, sharpen, detailBands, waterRuns } = require('../public/js/night-atlas');

test('study requests only visible subtiles inside the four review windows', () => {
  const { studyTiles } = require('../public/js/night-atlas');
  expect(studyTiles(0,0,128,64)).toHaveLength(96);
  expect(studyTiles(64.5,4,66,5.1)).toEqual([[65,4],[65,5]]);
  expect(studyTiles(39,31,40,32)).toEqual([[39,31]]);
  expect(studyTiles(71,4,78,8)).toEqual([]);
});

test('atlas tones separate vegetation and dry ground without washing out water or clipping snow', () => {
  const { grade } = require('../public/js/night-atlas');
  const rgba = new Uint8ClampedArray([15,56,38,255,57,85,58,255,111,116,98,255,255,255,255,255,0,0,0,255,8,47,83,255]);
  grade(rgba);
  expect(rgba[4]-rgba[0]).toBeGreaterThan(50);
  expect(rgba[8]).toBeGreaterThan(rgba[9]);
  expect(rgba[14]).toBeLessThan(200);
  expect(rgba[14]).toBeGreaterThan(rgba[12]);
  expect(rgba[14]-rgba[12]).toBeLessThan(15);
  expect(rgba[16]).toBeGreaterThan(5);
  expect([...rgba.slice(20)]).toEqual([8,47,83,255]);
});

test('forest tones lean green rather than cyan and plains carry more yellow', () => {
  const rgba = new Uint8ClampedArray([15,58,39,255,58,85,58,255]);
  require('../public/js/night-atlas').grade(rgba);
  expect(rgba[0]).toBeGreaterThan(rgba[2]);
  expect(rgba[1]-rgba[0]).toBeGreaterThan(18);
  expect(rgba[4]-rgba[6]).toBeGreaterThan(32);
});

test('open greens lean toward straw, sand stays warm and pale rock stays neutral', () => {
  const data = new Uint8ClampedArray([58,85,58,255,170,151,143,255,194,196,192,255]);
  require('../public/js/night-atlas').grade(data);
  expect(data[0]).toBeGreaterThan(data[1]);
  expect(data[4]-data[6]).toBeGreaterThan(60);
  expect(Math.abs(data[8]-data[10])).toBeLessThan(16);
});

test('fractional camera transforms snap adjacent atlas draws to one shared physical edge', () => {
  const { tileEdge } = require('../public/js/night-atlas');
  for (const scale of [15.33, 27, 38.125]) {
    const edge = i => tileEdge(-5.3,23.75,i,scale,-104.82);
    expect(edge(18)*scale-104.82).toBeCloseTo(Math.round((-5.3+18*23.75)*scale-104.82),8);
    expect(edge(17)+(edge(18)-edge(17))).toBeCloseTo(edge(18),10);
  }
});

test('classified levels fade in and skip open ocean and off-world tiles', () => {
  const { worldLevel, worldTiles } = require('../public/js/night-atlas');
  expect(typeof worldLevel).toBe('function');
  expect(worldLevel(1)).toEqual([0,0]);
  expect(worldLevel(12)).toEqual([1,0]);
  expect(worldLevel(33)).toEqual([1,.5]);
  expect(worldLevel(50)).toEqual([1,1]);
  const rows = ['10001','00100'];
  expect(worldTiles(rows,-1,-1,8,2,1)).toEqual([[0,0],[4,0],[2,1]]);
  expect(worldTiles(rows,0,0,2,1,4)).toEqual([[0,0],[1,0]]);
});

test('street frontage runs along a narrow river bank or mountain pass', () => {
  const { streetAxis } = require('../public/js/night-atlas');
  const bank = (l,t,r) => l >= -2 && r <= 2;
  expect(streetAxis(0,0,bank,()=>0)).toBeCloseTo(Math.PI/2);
  expect(streetAxis(0,0,()=>true,(_,y)=>Math.abs(y)>1 ? 180 : 0)).toBeCloseTo(0);
});

test('screen density brings in intermediate and fine tiles without discontinuities', () => {
  const { displayLevels } = require('../public/js/night-atlas');
  expect(displayLevels(1440)).toEqual([0,0,0]);
  expect(displayLevels(5760)[0]).toBe(1);
  expect(displayLevels(14400)[1]).toBe(1);
  expect(displayLevels(43200)[2]).toBe(1);
  for (let w=1400; w<=46000; w+=100) {
    displayLevels(w).forEach((a,i)=>{
      const step = displayLevels(w+100)[i]-a;
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(.065);
    });
  }
});

test('city zoom trades repeated grain for local relief and avoids steep lots', () => {
  const { settleLots, closeWeight } = require('../public/js/night-atlas');
  expect(closeWeight(15)).toBe(0);
  expect(closeWeight(44)).toBeGreaterThan(0);
  expect(closeWeight(128)).toBe(1);
  expect(detailBands(100).reduce((sum,b) => sum+b.opacity,0)).toBeLessThan(.05);
  const valley = (x,y) => Math.abs(x) < 6 && y < 15 ? 220 : 0;
  const lots = settleLots(buildings(5),()=>true,valley);
  expect(lots).toHaveLength(15);
  expect(lots.every(([x,y])=>valley(x,y)===0)).toBe(true);
  expect(lots.slice(0,6)).toEqual(settleLots(buildings(2),()=>true,valley));
});

test('waterfront lots keep whole silhouettes on land, even with a narrow river through a roof', () => {
  const { settleLots } = require('../public/js/night-atlas');
  const shore = (left,top,right,bottom) => top >= 1 && (left > 4 || right < 3);
  const town = settleLots(buildings(6),shore);
  expect(town).toHaveLength(18);
  expect(town.slice(0,9)).toEqual(settleLots(buildings(3),shore));
  for (const lot of town) {
    const {base,eaves,ridge} = projectLot(lot);
    const points = [...base,...eaves,...ridge];
    expect(shore(Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])))).toBe(true);
  }
  expect(settleLots(buildings(6),()=>false)).toEqual([]);
  expect(settleLots(buildings(6),()=>true)).toEqual(buildings(6));
});

test('water exclusion merges adjacent lake pixels without crossing tile rows', () => {
  const lake = [12,73,102,255], land = [23,65,41,255], snow = [202,210,217,255];
  const pixels = [land,lake,lake,lake,snow,lake].flat();
  const runs = [];
  waterRuns(pixels,3,(...args) => runs.push(args));
  expect(runs).toEqual([[1,0,2,1],[0,1,1,1],[2,1,1,1]]);
});

test('surface detail fades between fixed world scales through city zoom', () => {
  expect(detailBands(4)).toEqual([]);
  for (const zoom of [12,15,28,44,85,128]) {
    const bands = detailBands(zoom);
    expect(bands.length).toBeLessThanOrEqual(2);
    expect(bands.some(({ density }) => 44*zoom/density <= 1.5)).toBe(true);
    expect(bands.reduce((sum,b) => sum+b.opacity,0)).toBeLessThanOrEqual(.13);
    // At a crossover a new band can appear, but only from zero opacity.
    const next = detailBands(zoom+.001);
    for (const {density,opacity} of [...bands,...next]) {
      const weight = list => list.find(b => b.density === density)?.opacity ?? 0;
      expect(Math.abs(weight(bands)-weight(next))).toBeLessThan(.001);
      expect(opacity).toBeGreaterThan(0);
    }
  }
});

test('roof ridges rise above the eaves and taller houses cast longer ground shadows', () => {
  const house = projectLot([-3,1,1.5,2]);
  const tower = projectLot([-3,1,1.5,7]);
  expect(house.ridge[0][1]).toBeLessThan(house.eaves[0][1]);
  expect(house.base).toEqual(tower.base);
  expect(tower.shadow[0][0]).toBeGreaterThan(house.shadow[0][0]);
  expect(house.shadow[0][1]).toBeGreaterThan(house.base[0][1]);
});

test('local sharpening preserves flat colour and alpha and limits edge halos', () => {
  const pixels = new Uint8ClampedArray(5*5*4).fill(60);
  pixels.set([200,200,200,255],48);
  sharpen(pixels,5);
  expect(pixels[48]).toBeGreaterThan(200);
  expect(pixels[48]).toBeLessThanOrEqual(206);
  expect(pixels[51]).toBe(255);
  expect(pixels[24]).toBe(60);
  expect(pixels[44]).toBeLessThan(60);
});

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

test('population six adds streets outside the existing population five neighborhood', () => {
  const five = [], six = [];
  plan('SWE',5,five); plan('SWE',6,six);
  expect(six.every(road => road.length >= 2)).toBe(true);
  // Successive street segments should meet rather than leaving gaps between tiers.
  expect(six[9][0]).toEqual(six[0].at(-1));
  expect(six.slice(0,five.length)).toEqual(five);
  const extent = roads => Math.max(...roads.flat().map(([x,y]) => Math.hypot(x,y)));
  expect(extent(six)).toBeGreaterThan(extent(five));
  expect(labelGap(6,50)).toBeGreaterThan(labelGap(5,50));
});

test('detail requests stay inside the world and stop outside it', () => {
  expect(tilesFor(-4, -2, 1, 1)).toEqual([[0, 0]]);
  expect(tilesFor(31.5, 15.5, 35, 18)).toEqual([[31, 15]]);
  expect(tilesFor(35, 18, 38, 20)).toEqual([]);
});
