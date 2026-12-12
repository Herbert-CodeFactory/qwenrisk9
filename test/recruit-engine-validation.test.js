'use strict';

const path = require('path');
const { spawnSync } = require('child_process');

test('direct recruitment rejects inherited and malformed province keys without prototype pollution', () => {
  const script = `
    const engine = require('./src/game-engine');
    const state = { gameState: 'idle', settings: { maxTroopsPerDay: 5 },
      provinces: { SWE: { provinceId: 'SWE', ownerId: 'owner', troops: 2 } } };
    engine.setGameState(state);
    const before = JSON.stringify(state);
    const invalid = ['__proto__', 'constructor', ['SWE'], null].map(id => engine.processPlayerRecruitment(id));
    const unchanged = JSON.stringify(state) === before;
    const polluted = Object.prototype.hasOwnProperty('troops');
    const valid = engine.processPlayerRecruitment('SWE');
    console.log(JSON.stringify({ invalid, unchanged, polluted, valid, troops: state.provinces.SWE.troops }));
  `;
  const child = spawnSync(process.execPath, ['-e', script], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 5000
  });
  expect(child.status).toBe(0);
  expect(JSON.parse(child.stdout)).toEqual({
    invalid: Array.from({ length: 4 }, () => ({ success: false, error: 'Invalid province' })),
    unchanged: true, polluted: false,
    valid: { success: true, provinceId: 'SWE', newTroopCount: 3, maxTroopsPerDay: 5 }, troops: 3
  });
});

test('engine recruitment does not mutate invalid troop counts and accepts fractional survivors', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  try {
    for (const troops of ['2', -1, NaN, Infinity, undefined, Number.MAX_SAFE_INTEGER]) {
      const state = { gameState: 'idle', settings: { maxTroopsPerDay: Number.MAX_SAFE_INTEGER },
        provinces: { SWE: { provinceId: 'SWE', ownerId: 'owner', troops } } };
      engine.setGameState(state);
      const before = structuredClone(state);
      expect(engine.processPlayerRecruitment('SWE')).toEqual({ success: false, error: 'Invalid troop count in province' });
      expect(state).toEqual(before);
    }
    const state = { gameState: 'idle', settings: { maxTroopsPerDay: 5 },
      provinces: { SWE: { provinceId: 'SWE', ownerId: 'owner', troops: 2.5 } } };
    engine.setGameState(state);
    expect(engine.processPlayerRecruitment('SWE')).toMatchObject({ success: true, newTroopCount: 3.5 });
  } finally {
    global.gameStateObj = previous;
  }
});

test('automatic recruitment skips invalid counts but recruits valid fractional counts', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const state = { gameState: 'idle', settings: { maxTroopsPerDay: 5, spawnRate: 4 }, provinces: {
    invalid: { provinceId: 'invalid', ownerId: 'owner', troops: -1 },
    text: { provinceId: 'text', ownerId: 'owner', troops: '2' },
    valid: { provinceId: 'valid', ownerId: 'owner', troops: 2.5 }
  } };
  try {
    engine.setGameState(state);
    expect(engine.recruitmentPhase()).toBe(1);
    expect(state.provinces.invalid.troops).toBe(-1);
    expect(state.provinces.text.troops).toBe('2');
    expect(state.provinces.valid.troops).toBe(3.5);
  } finally {
    global.gameStateObj = previous;
  }
});

test('AI recruitment skips invalid counts without blocking valid recruitment', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const state = { gameState: 'idle', settings: { maxTroopsPerDay: 5 }, provinces: {
    invalid: { provinceId: 'invalid', ownerId: 'ai_one', troops: -1 },
    text: { provinceId: 'text', ownerId: 'ai_two', troops: '2' },
    valid: { provinceId: 'valid', ownerId: 'ai_three', troops: 2.5 }
  } };
  try {
    engine.setGameState(state);
    expect(engine.aiTurn()).toEqual([{ action: 'recruit', provinceId: 'valid', newTroopCount: 3.5 }]);
    expect(state.provinces.invalid.troops).toBe(-1);
    expect(state.provinces.text.troops).toBe('2');
  } finally {
    global.gameStateObj = previous;
  }
});
