'use strict';

const GameLoopManager = require('../src/game-loop');
const Cities = require('../src/cities');
const WorldOperations = require('../src/world-operations');

const DAY_MS = 1000;

function preparedState() {
  const state = {
    id: 'world-tick-test',
    revision: 1,
    economy: { day: 0, lastDayAt: 1000, dayLengthMs: DAY_MS },
    provinces: {
      A: { provinceId: 'A', countryId: 'A', city: 'Port', population: 5, capital: true,
        ownerId: 'one', neighbors: ['B'] },
      B: { provinceId: 'B', countryId: 'B', city: 'Hill', population: 4, capital: true,
        ownerId: 'two', neighbors: ['A'] }
    },
    players: [
      { ownerId: 'one', country: 'A', cash: 100000, stockpile: { manpower: 100000, supplies: 100000,
        components: 100000, fuel: 100000, research: 0, electronics: 100000 } },
      { ownerId: 'two', country: 'B', cash: 100000, stockpile: { manpower: 100000, supplies: 100000,
        components: 100000, fuel: 100000, research: 0, electronics: 100000 } }
    ]
  };
  WorldOperations.initializeWorld(state, 1000);
  state.units = state.units.filter(unit => unit.ownerId === 'one');

  const unit = state.units[0];
  const movement = WorldOperations.orderMovement(state, 'one', unit.id, 'B', 1000, DAY_MS);
  if (movement.error) throw new Error(`movement fixture failed: ${movement.error}`);
  const construction = Cities.upgrade(state, 'one', 'city:A', 'industry', 1, 1000);
  if (!construction.order) throw new Error(`construction fixture failed: ${construction.error}`);
  const recruit = WorldOperations.recruitInfantry(state, 'one', 'A', 1000);
  if (!recruit.unit) throw new Error(`recruitment fixture failed: ${recruit.error}`);
  const research = WorldOperations.startResearch(state, 'one', 'motorized-infantry-l1', 1000);
  if (!research.order) throw new Error(`research fixture failed: ${research.error}`);
  return state;
}

function tickAt(loop, setNow, now) {
  setNow(now);
  loop.tick();
}

function withoutRevision(state) {
  return { ...state, revision: 0 };
}

test('delayed world-tick catch-up matches incremental outcomes and same-time retries are inert', () => {
  const initial = preparedState();
  const delayed = structuredClone(initial);
  const incremental = structuredClone(initial);
  let delayedNow = 1000;
  let incrementalNow = 1000;
  const delayedLoop = new GameLoopManager({
    onTick: now => WorldOperations.advanceWorld(delayed, now, DAY_MS),
    clock: () => delayedNow
  });
  const incrementalLoop = new GameLoopManager({
    onTick: now => WorldOperations.advanceWorld(incremental, now, DAY_MS),
    clock: () => incrementalNow
  });

  tickAt(delayedLoop, set => { delayedNow = set; }, 5000);
  for (const now of [1250, 2000, 2750, 3000, 4000, 5000]) {
    tickAt(incrementalLoop, set => { incrementalNow = set; }, now);
  }

  expect(delayed.provinces.B.ownerId).toBe('one');
  expect(delayed.construction).toEqual([]);
  expect(Object.values(delayed.buildings)).toContainEqual(expect.objectContaining({ cityId: 'city:A', type: 'industry', level: 1 }));
  expect(delayed.units.filter(unit => unit.ownerId === 'one')).toHaveLength(2);
  expect(delayed.recruitQueue).toEqual([]);
  expect(delayed.researchQueue).toEqual([]);
  expect(delayed.researchedTechnologies).toEqual([
    expect.objectContaining({ ownerId: 'one', technologyId: 'motorized-infantry-l1', completedAt: 1001 })
  ]);
  expect(delayed.economy.day).toBe(4);
  expect(withoutRevision(delayed)).toEqual(withoutRevision(incremental));

  const settled = structuredClone(delayed);
  tickAt(delayedLoop, set => { delayedNow = set; }, 5000);
  expect(delayed).toEqual(settled);
});
