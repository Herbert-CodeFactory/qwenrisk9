'use strict';

const { createTerrainPlanner } = require('../src/terrain-movement');
const { initializeWorld, initializePlayer, orderMovement, advanceWorld } = require('../src/world-operations');

function fixture() {
  const state = { revision: 0, players: [], provinces: {
    SWE: { ownerId: 'player', neighbors: ['NOR'], troops: 0 },
    NOR: { ownerId: null, neighbors: ['SWE'], troops: 0 }
  } };
  initializeWorld(state, 1000);
  const player = { ownerId: 'player', country: 'SWE' };
  state.players.push(player);
  initializePlayer(state, player);
  return { state, player, unit: state.units[0] };
}

test('terrain planner submits and persists the lower pass as a timed unit movement', () => {
  const { state, player, unit } = fixture();
  const terrain = { width: 3, height: 3, west: 0, east: 0.03, north: 0.03, south: 0,
    values: [0, 0, 0, 0, 5000, 0, 0, 0, 0], land: new Uint8Array(9).fill(1),
    canCross: () => true };
  const routePlanner = createTerrainPlanner({ terrain, territories: ['SWE', 'SWE', 'NOR', 'SWE', 'SWE', 'NOR', 'SWE', 'SWE', 'NOR'],
    anchors: { SWE: 3, NOR: 5 }, project: ([x, y]) => ({ x, y }) });
  const result = orderMovement(state, player.ownerId, unit.id, 'NOR', 1000,
    { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 100, routePlanner });
  expect(result.unit).toBe(unit);
  const expected = [[0.005, 0.015], [0.005, 0.025], [0.015, 0.025], [0.025, 0.025], [0.025, 0.015]];
  expect(unit.movement.waypoints).toHaveLength(expected.length);
  unit.movement.waypoints.forEach((point, index) => {
    expect(point.x).toBeCloseTo(expected[index][0], 10);
    expect(point.y).toBeCloseTo(expected[index][1], 10);
  });
  expect(unit.movement.waypoints[0].at).toBe(1000);
  expect(unit.movement.waypoints.at(-1).at).toBe(unit.movement.arrivesAt);
  const saved = JSON.parse(JSON.stringify(state));
  advanceWorld(saved, unit.movement.arrivesAt, 1000000000);
  expect(saved.units[0]).toMatchObject({ provinceId: 'NOR', status: 'idle' });
});

test('connects validated map anchors to the grid and includes connector timing', () => {
  const { state, player, unit } = fixture();
  const terrain = { width: 2, height: 1, west: 0, east: 0.02, north: 0.01, south: 0,
    values: [0, 0], land: [1, 1], canCross: () => true };
  const routePlanner = createTerrainPlanner({ terrain, territories: ['SWE', 'NOR'], anchors: {
    SWE: { index: 0, geographic: [0.004, 0.005] }, NOR: { index: 1, geographic: [0.016, 0.005] }
  }, project: ([x, y]) => ({ x, y }) });
  const result = orderMovement(state, player.ownerId, unit.id, 'NOR', 1000,
    { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 1, routePlanner });
  expect(result.unit).toBe(unit);
  expect(unit.movement.waypoints[0]).toMatchObject({ x: 0.004, y: 0.005, at: 1000 });
  expect(unit.movement.waypoints.at(-1)).toMatchObject({ x: 0.016, y: 0.005, at: unit.movement.arrivesAt });
  expect(unit.movement.waypoints).toHaveLength(4);
  expect(unit.movement.waypoints[1].at).toBeGreaterThan(1000);
  expect(unit.movement.waypoints.at(-1).at).toBeGreaterThan(unit.movement.waypoints.at(-2).at);
});

test('rejects invalid connector coordinates and missing elevation', () => {
  const { state, player, unit } = fixture();
  const terrain = { width: 2, height: 1, west: 0, east: 0.02, north: 0.01, south: 0,
    values: [0, 0], land: [1, 1], canCross: () => true };
  const anchors = { SWE: { index: 0, geographic: [0.016, 0.005] }, NOR: 1 };
  const options = { terrain, territories: ['SWE', 'NOR'], anchors, project: ([x, y]) => ({ x, y }) };
  const timing = { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 1 };
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, { ...timing, routePlanner: createTerrainPlanner(options) })).toHaveProperty('error');
  anchors.SWE.geographic = [0.009, 0.005];
  terrain.nodata = -9999;
  terrain.values[1] = -9999;
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, { ...timing, routePlanner: createTerrainPlanner(options) })).toHaveProperty('error');
});

test('terrain weights change the duration returned by the real movement domain', () => {
  const run = elevations => {
    const { state, player, unit } = fixture();
    const terrain = { width: 2, height: 1, west: 0, east: 0.02, north: 0.01, south: 0,
      values: elevations, land: [1, 1], canCross: () => true };
    const routePlanner = createTerrainPlanner({ terrain, territories: ['SWE', 'NOR'], anchors: { SWE: 0, NOR: 1 },
      project: ([x, y]) => ({ x, y }) });
    const result = orderMovement(state, player.ownerId, unit.id, 'NOR', 1000,
      { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 1, routePlanner });
    expect(result.unit).toBe(unit);
    return result.unit.movement.durationMs;
  };
  const lowland = run([0, 0]);
  const mountain = run([0, 1000]);
  expect(mountain).toBeGreaterThan(lowland);
  expect(mountain / lowland).toBeCloseTo(2, 2);
});

test('terrain route uses multiple adjacent territories and keeps geometry across a leg transition', () => {
  const { state, player, unit } = fixture();
  state.provinces.NOR.neighbors.push('FIN');
  state.provinces.FIN = { ownerId: null, neighbors: ['NOR'], troops: 0 };
  const terrain = { width: 3, height: 1, west: 0, east: 0.03, north: 0.01, south: 0,
    values: [0, 0, 0], land: [1, 1, 1], canCross: () => true };
  const routePlanner = createTerrainPlanner({ terrain, territories: ['SWE', 'NOR', 'FIN'],
    anchors: { SWE: 0, FIN: 2 }, project: ([x, y]) => ({ x, y }) });
  const result = orderMovement(state, player.ownerId, unit.id, 'FIN', 1000,
    { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 100, routePlanner });
  expect(result.unit).toBe(unit);
  expect(unit.movement.to).toBe('NOR');
  expect(unit.movement.remaining).toEqual(['FIN']);
  const at = unit.movement.arrivesAt;
  const nextPath = structuredClone(unit.movement.remainingWaypoints[0]);
  const saved = JSON.parse(JSON.stringify(state));
  advanceWorld(saved, at, 1000000000);
  expect(saved.units[0].movement.waypoints).toEqual(nextPath);
  expect(saved.units[0].movement.to).toBe('FIN');
});

test('rerouting in flight starts at the active terrain leg endpoint, not the next country anchor', () => {
  const { state, player, unit } = fixture();
  state.provinces.NOR.neighbors.push('FIN');
  state.provinces.FIN = { ownerId: null, neighbors: ['NOR'], troops: 0 };
  const terrain = { width: 3, height: 2, west: 0, east: 0.03, north: 0.02, south: 0,
    values: [0, 0, 0, 0, 0, 0], land: [1, 1, 1, 1, 1, 1], canCross: () => true };
  const routePlanner = createTerrainPlanner({ terrain, territories: ['SWE', 'NOR', 'FIN', 'SWE', 'NOR', 'FIN'],
    anchors: { SWE: 0, NOR: 4, FIN: 2 }, project: ([x, y]) => ({ x, y }), unproject: ({ x, y }) => [x, y] });
  const timing = { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 100, routePlanner };
  expect(orderMovement(state, player.ownerId, unit.id, 'FIN', 1000, timing).unit).toBe(unit);
  const active = structuredClone(unit.movement.waypoints);
  const endpoint = active.at(-1);
  const queued = structuredClone(state);
  const finalPath = structuredClone(unit.movement.remainingWaypoints[0]);
  const extension = orderMovement(queued, player.ownerId, unit.id, 'SWE', 1001, timing, true);
  expect(extension.unit.movement.remaining).toEqual(['FIN','NOR','SWE']);
  expect(extension.unit.movement.remainingWaypoints[0]).toEqual(finalPath);
  expect(extension.unit.movement.remainingWaypoints[1][0]).toEqual(finalPath.at(-1));
  const result = orderMovement(state, player.ownerId, unit.id, 'SWE', 1001, timing);
  expect(result.unit).toBe(unit);
  expect(unit.movement.waypoints).toEqual(active);
  expect(unit.movement.remaining).toEqual(['SWE']);
  expect(unit.movement.remainingWaypoints[0][0]).toEqual(endpoint);
  const saved = JSON.parse(JSON.stringify(state));
  advanceWorld(saved, unit.movement.arrivesAt, 1000000000);
  expect(saved.units[0].movement.waypoints[0]).toEqual(endpoint);
});

test('rerouting rejects a persisted endpoint that is not a validated grid centre or map anchor', () => {
  const { state, player, unit } = fixture();
  const terrain = { width: 2, height: 1, west: 0, east: 0.02, north: 0.01, south: 0,
    values: [0, 0], land: [1, 1], canCross: () => true };
  const project = ([x, y]) => ({ x: x * 100000, y: y * 100000 });
  const unproject = ({ x, y }) => [x / 100000, y / 100000];
  const routePlanner = createTerrainPlanner({ terrain, territories: ['SWE', 'NOR'], anchors: { SWE: 0, NOR: 1 }, project, unproject });
  const timing = { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 100, routePlanner };
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, timing).unit).toBe(unit);
  unit.movement.waypoints.at(-1).x += 10;
  const before = structuredClone(state);
  expect(orderMovement(state, player.ownerId, unit.id, 'SWE', 1001, timing)).toHaveProperty('error');
  expect(state).toEqual(before);
});

test('terrain movement fails closed on water edges, defended countries and missing crossings', () => {
  const { state, player, unit } = fixture();
  const terrain = { width: 2, height: 1, west: 0, east: 0.02, north: 0.01, south: 0,
    values: [0, 0], land: [1, 1], canCross: () => false };
  const options = { terrain, territories: ['SWE', 'NOR'], anchors: { SWE: 0, NOR: 1 }, project: ([x, y]) => ({ x, y }) };
  const timing = { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 100 };
  const before = structuredClone(state);
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, { ...timing, routePlanner: createTerrainPlanner(options) })).toHaveProperty('error');
  expect(state).toEqual(before);
  terrain.canCross = () => true;
  state.provinces.NOR.troops = 2;
  const defended = structuredClone(state);
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, { ...timing, routePlanner: createTerrainPlanner(options) })).toHaveProperty('error');
  expect(state).toEqual(defended);
  state.provinces.NOR.troops = 0;
  terrain.canCross = () => 'yes';
  const invalid = structuredClone(state);
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, { ...timing, routePlanner: createTerrainPlanner(options) })).toHaveProperty('error');
  expect(state).toEqual(invalid);
  expect(() => createTerrainPlanner({ ...options, terrain: { ...terrain, canCross: undefined } })).toThrow('Invalid terrain planner data');
});
