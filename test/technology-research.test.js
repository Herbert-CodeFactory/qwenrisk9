'use strict';

const { initializeWorld, initializePlayer, advanceWorld, startResearch } = require('../src/world-operations');
const TechnologyResearch = require('../src/technology-research');

const DAY_MS = 24 * 60 * 60 * 1000;

function fixture({ day = 1, dayLengthMs = DAY_MS } = {}) {
  const state = {
    revision: 0,
    players: [],
    provinces: { SWE: { ownerId: 'player-a', neighbors: [] } },
    economy: { day: day, dayLengthMs, lastDayAt: 1000 }
  };
  initializeWorld(state, 1000);
  const player = {
    ownerId: 'player-a',
    country: 'SWE',
    cash: 5000,
    stockpile: { manpower: 5000, supplies: 0, components: 1000, fuel: 1000, electronics: 100 }
  };
  state.players.push(player);
  initializePlayer(state, player);
  return { state, player };
}

test('starts Motorized Infantry L1, charges its resource cost and schedules one game minute', () => {
  const { state, player } = fixture();
  const result = startResearch(state, player.ownerId, 'motorized-infantry-l1', 1000);

  expect(result).toMatchObject({
    order: {
      technologyId: 'motorized-infantry-l1',
      startedAt: 1000,
      readyAt: 61000,
      cost: { credits: 1000, components: 50, manpower: 2500 }
    }
  });
  expect(player.cash).toBe(4000);
  expect(player.stockpile).toMatchObject({ components: 950, manpower: 2500 });
  expect(state.researchQueue).toHaveLength(1);
});

test('Fighter Jet L1 charges its five resource types and scales its one-minute timer at 20x speed', () => {
  const { state, player } = fixture({ dayLengthMs: DAY_MS / 20 });
  const result = startResearch(state, player.ownerId, 'fighter-jet-l1', 1000);

  expect(result.order).toMatchObject({
    readyAt: 4000,
    cost: { credits: 2500, components: 250, manpower: 100, electronics: 100, fuel: 100 }
  });
  expect(player.cash).toBe(2500);
  expect(player.stockpile).toMatchObject({ components: 750, manpower: 4900, electronics: 0, fuel: 900 });
});

test('Tank L1 cannot start before Day 3 and then takes one game day', () => {
  const { state, player } = fixture({ day: 2 });
  const before = structuredClone(state);
  expect(startResearch(state, player.ownerId, 'tank-l1', 1000).error).toMatch(/Day 3/);
  expect(state).toEqual(before);

  state.economy.day = 3;
  const result = startResearch(state, player.ownerId, 'tank-l1', 2000);
  expect(result.order).toMatchObject({ readyAt: 2000 + DAY_MS, technologyId: 'tank-l1' });
  expect(player.cash).toBe(0);
  expect(player.stockpile).toMatchObject({ components: 0, manpower: 4000, electronics: 50, fuel: 750 });
});

test('insufficient resources reject atomically and completed research is recorded only at its deadline', () => {
  const { state, player } = fixture();
  player.cash = 999;
  const before = structuredClone(state);
  expect(startResearch(state, player.ownerId, 'motorized-infantry-l1', 1000).error).toMatch(/credits/);
  expect(state).toEqual(before);

  player.cash = 5000;
  const { order } = startResearch(state, player.ownerId, 'motorized-infantry-l1', 1000);
  expect(advanceWorld(state, order.readyAt - 1, DAY_MS)).toBe(false);
  expect(state.researchedTechnologies).toEqual([]);
  expect(advanceWorld(state, order.readyAt, DAY_MS)).toBe(true);
  expect(state.researchQueue).toEqual([]);
  expect(state.researchedTechnologies).toEqual([{ ownerId: player.ownerId, technologyId: order.technologyId, completedAt: order.readyAt }]);
  expect(startResearch(state, player.ownerId, order.technologyId, order.readyAt).error).toMatch(/already researched/);
});

test('only the three documented technology entries are configured', () => {
  expect(TechnologyResearch.listTechnologies().map(item => item.id)).toEqual([
    'motorized-infantry-l1', 'fighter-jet-l1', 'tank-l1'
  ]);
});
