'use strict';

const DAY_MS = 86400000;

// One shared world clock. The low-level duration is for isolated simulations.
function clockConfig({ GAME_SPEED, ECONOMY_DAY_MS }) {
  if (ECONOMY_DAY_MS !== undefined) {
    const dayMs = Number(ECONOMY_DAY_MS);
    if (GAME_SPEED !== undefined || !Number.isSafeInteger(dayMs) || dayMs <= 0) {
      throw new Error('ECONOMY_DAY_MS must be positive integer milliseconds and cannot accompany GAME_SPEED');
    }
    return { dayMs, speed: DAY_MS / dayMs };
  }
  const mode = GAME_SPEED ?? '1';
  if (!['1', '4', '20'].includes(mode)) throw new Error('GAME_SPEED must be 1, 4 or 20');
  const speed = Number(mode);
  return { speed, dayMs: DAY_MS / speed };
}

module.exports = { DAY_MS, clockConfig };
