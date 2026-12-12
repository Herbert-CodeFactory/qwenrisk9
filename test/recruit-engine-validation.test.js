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
