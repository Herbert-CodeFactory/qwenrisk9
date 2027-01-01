'use strict';

const { initializeWorld, initializePlayer, advanceWorld, changeDayLength, recruitInfantry, orderMovement, attackUnit } = require('../src/world-operations');

function fixture() {
  const state = { revision: 0, players: [], provinces: {
    SWE: { ownerId: 'player-a', neighbors: ['NOR', 'FIN'], troops: 2 },
    NOR: { ownerId: null, neighbors: ['SWE'], troops: 0 },
    FIN: { ownerId: 'player-b', neighbors: ['SWE'], troops: 2 },
    USA: { ownerId: null, neighbors: [], troops: 0 }
  } };
  initializeWorld(state, 1000);
  const player = { ownerId: 'player-a', country: 'SWE' };
  state.players.push(player);
  initializePlayer(state, player);
  return { state, player };
}

test('adds one dollar per elapsed game day, with no duplicate payment', () => {
  const { state, player } = fixture();
  expect(player.cash).toBe(1);
  expect(advanceWorld(state, 1999, 1000)).toBe(false);
  expect(player.cash).toBe(1);
  expect(advanceWorld(state, 3000, 1000)).toBe(true);
  expect(player.cash).toBe(3);
  expect(advanceWorld(state, 3000, 1000)).toBe(false);
  expect(player.cash).toBe(3);
});

test('changing game speed settles old days and preserves progress through the current day', () => {
  const { state, player } = fixture();
  state.economy.dayLengthMs = 1000;
  changeDayLength(state, 3500, 800);
  expect(player.cash).toBe(3);
  expect(state.economy.lastDayAt).toBe(3100);
  expect(state.economy.dayLengthMs).toBe(800);
  expect(advanceWorld(state, 3899, 800)).toBe(false);
  expect(advanceWorld(state, 3900, 800)).toBe(true);
  expect(player.cash).toBe(4);
});

test.each(['invalid', null, NaN, Infinity])('world initialization preserves an existing invalid balance %s', balance => {
  const { state, player } = fixture();
  player.cash = balance;
  const before = structuredClone(state);
  initializeWorld(state, 2000);
  expect(state).toEqual(before);
  expect(recruitInfantry(state, player.ownerId, 'SWE')).toEqual({ error: 'Invalid balance' });
  expect(state).toEqual(before);
});

test('recruits an explicit infantry unit after deducting its full cost only in owned territory', () => {
  const { state, player } = fixture();
  player.cash = 500;
  player.stockpile = { manpower: 100, supplies: 150, components: 100, fuel: 0, research: 0, electronics: 0 };
  expect(state.units).toHaveLength(1);
  expect(recruitInfantry(state, player.ownerId, 'NOR').error).toMatch(/owned/);
  const result = recruitInfantry(state, player.ownerId, 'SWE');
  expect(result.unit).toMatchObject({ typeId: 'infantry', ownerId: player.ownerId, provinceId: 'SWE', status: 'queued' });
  expect(result.unit).toMatchObject({ hp: 30, maxHp: 30 });
  expect(player.cash).toBe(0);
  expect(player.stockpile).toMatchObject({ manpower: 0, supplies: 0, components: 0 });
  expect(recruitInfantry(state, player.ownerId, 'SWE').error).toMatch(/funds/);
});

test.each(['1', 'invalid', null, undefined, NaN, Infinity, -1, Number.MAX_SAFE_INTEGER + 1])(
  'recruitment rejects invalid balance %s without changing state', balance => {
    const { state, player } = fixture();
    player.cash = balance;
    const before = structuredClone(state);
    expect(recruitInfantry(state, player.ownerId, 'SWE')).toEqual({ error: 'Invalid balance' });
    expect(state).toEqual(before);
  }
);

test('recruitment preserves fractional balances and rejects insufficient funds', () => {
  const { state, player } = fixture();
  player.cash = 501.5;
  player.stockpile = { manpower: 200, supplies: 300, components: 200, fuel: 0, research: 0, electronics: 0 };
  expect(recruitInfantry(state, player.ownerId, 'SWE').unit).toMatchObject({ typeId: 'infantry' });
  expect(player.cash).toBe(1.5);
  const before = structuredClone(state);
  expect(recruitInfantry(state, player.ownerId, 'SWE')).toEqual({ error: 'Insufficient funds' });
  expect(state).toEqual(before);
});

test('recruitment cannot use inherited or non-string province identifiers', () => {
  const { state, player } = fixture();
  Object.setPrototypeOf(state.provinces, { inherited: { ownerId: player.ownerId } });
  for (const id of ['inherited', '__proto__', ['SWE'], { toString: () => 'SWE' }, null]) {
    expect(recruitInfantry(state, player.ownerId, id)).toEqual({ error: 'Invalid province ID' });
    expect(player.cash).toBe(1);
    expect(state.units).toHaveLength(1);
    expect(state.revision).toBe(0);
  }
});

test.each([42, {}, ['player-a'], true])('recruitment rejects malformed stored owner %p without mutation', owner => {
  const { state, player } = fixture();
  state.provinces.SWE.ownerId = owner;
  const before = structuredClone(state);
  expect(recruitInfantry(state, player.ownerId, 'SWE')).toEqual({ error: 'Territory is not owned by player' });
  expect(state).toEqual(before);
});

test('recruitment rejects an empty actor owner without claiming unowned territory', () => {
  const { state, player } = fixture();
  player.ownerId = '';
  state.provinces.SWE.ownerId = '';
  const before = structuredClone(state);
  expect(recruitInfantry(state, '', 'SWE')).toEqual({ error: 'Territory is not owned by player' });
  expect(state).toEqual(before);
});

test('captures an adjacent neutral territory only after arrival', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  expect(orderMovement(state, 'other', unit.id, 'NOR', 1000, 5000).error).toMatch(/owned/);
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 1000, 5000).error).toMatch(/neighbor/);
  expect(orderMovement(state, player.ownerId, unit.id, 'FIN', 1000, 5000).error).toMatch(/hostile/);
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, 5000).unit.status).toBe('moving');
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, 5000).unit.movement.arrivesAt).toBe(6000);
  advanceWorld(state, 5999, 100000);
  expect(unit.provinceId).toBe('SWE');
  advanceWorld(state, 6000, 100000);
  expect(unit).toMatchObject({ provinceId: 'NOR', status: 'idle' });
  expect(state.provinces.NOR.ownerId).toBe(player.ownerId);
});

test('a non-capturing unit cannot take neutral territory when its movement arrives', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  unit.type = 'special-forces';
  unit.typeId = 'special-forces';
  unit.status = 'moving';
  unit.movement = { from: 'SWE', to: 'NOR', startedAt: 1000, arrivesAt: 2000, durationMs: 1000, remaining: [] };

  advanceWorld(state, 2000, 1000);

  expect(unit).toMatchObject({ provinceId: 'SWE', status: 'idle', movement: null, ownerId: player.ownerId });
  expect(state.provinces.NOR.ownerId).toBeNull();
});

test('a distant order chains adjacent moves and captures each territory in time order', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  state.provinces.NOR.neighbors.push('USA');
  state.provinces.USA.neighbors.push('NOR');
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 1000, 1000).unit).toBe(unit);
  expect(unit.movement.to).toBe('NOR');
  advanceWorld(state, 2000, 100000);
  expect(unit).toMatchObject({ provinceId: 'NOR', status: 'moving', movement: { from: 'NOR', to: 'USA', arrivesAt: 3000 } });
  expect(state.provinces.NOR.ownerId).toBe(player.ownerId);
  const restored = JSON.parse(JSON.stringify(state));
  advanceWorld(restored, 3000, 100000);
  expect(restored.units[0]).toMatchObject({ provinceId: 'USA', status: 'idle' });
  expect(restored.provinces.USA.ownerId).toBe(player.ownerId);
});

test('geographic movement persists different per-leg timings through restart', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  state.provinces.NOR.neighbors.push('USA');
  state.provinces.USA.neighbors.push('NOR');
  const timing = { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 20000 };
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 1000, timing).unit).toBe(unit);
  const first = unit.movement.durationMs;
  const second = unit.movement.remainingDurationsMs[0];
  expect(first).toBeGreaterThanOrEqual(20000);
  expect(second).toBeGreaterThan(first);
  const restored = JSON.parse(JSON.stringify(state));
  advanceWorld(restored, 1000 + first, 48000);
  expect(restored.units[0].movement).toMatchObject({ from: 'NOR', to: 'USA', startedAt: 1000 + first, arrivesAt: 1000 + first + second });
  advanceWorld(restored, 1000 + first + second, 48000);
  expect(restored.units[0]).toMatchObject({ provinceId: 'USA', status: 'idle' });
});

test('persists server-planned waypoint geometry and advances to the next timed leg', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  state.provinces.NOR.neighbors.push('USA');
  state.provinces.USA.neighbors.push('NOR');
  const timing = { routePlanner: () => [
    { to: 'NOR', durationMs: 2000, waypoints: [{ x: 1, y: 1, offsetMs: 0 }, { x: 2, y: 3, offsetMs: 1400 }, { x: 3, y: 1, offsetMs: 2000 }] },
    { to: 'USA', durationMs: 3000, waypoints: [{ x: 3, y: 1, offsetMs: 0 }, { x: 8, y: 3, offsetMs: 3000 }] }
  ] };
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 1000, timing).unit).toBe(unit);
  expect(unit.movement.waypoints).toEqual([{ x: 1, y: 1, at: 1000 }, { x: 2, y: 3, at: 2400 }, { x: 3, y: 1, at: 3000 }]);
  const restored = JSON.parse(JSON.stringify(state));
  advanceWorld(restored, 3000, 100000);
  expect(restored.units[0].movement).toMatchObject({ to: 'USA', startedAt: 3000, arrivesAt: 6000,
    waypoints: [{ x: 3, y: 1, at: 3000 }, { x: 8, y: 3, at: 6000 }] });
});

test('rejects invalid planned routes without altering the current game state', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  const before = structuredClone(state);
  const waypoints = [{ x: 1, y: 1, offsetMs: 0 }, { x: 2, y: 2, offsetMs: 100 }];
  const plans = [
    [{ to: 'USA', durationMs: 100, waypoints }],
    [{ to: 'FIN', durationMs: 100, waypoints }],
    [{ to: 'NOR', durationMs: 100, waypoints: [{ x: 1, y: 1, offsetMs: 1 }, { x: 2, y: 2, offsetMs: 100 }] }],
    [{ to: 'NOR', durationMs: 100, waypoints: [{ x: 1, y: 1, offsetMs: 0 }, { x: 2, y: NaN, offsetMs: 100 }] }]
  ];
  for (const legs of plans) {
    expect(orderMovement(state, player.ownerId, unit.id, legs[0].to, 1000, { routePlanner: () => legs })).toHaveProperty('error');
    expect(state).toEqual(before);
  }
});

test('rerouting keeps the active planned leg and replaces later waypoints', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  state.provinces.NOR.neighbors.push('USA');
  state.provinces.USA.neighbors.push('NOR');
  const leg = (to, a, b) => ({ to, durationMs: 2000, waypoints: [
    { x: a, y: 1, offsetMs: 0 }, { x: b, y: 1, offsetMs: 2000 }
  ] });
  orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, { routePlanner: () => [leg('NOR', 1, 2)] });
  const active = structuredClone(unit.movement.waypoints);
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 1500, { routePlanner: () => [leg('USA', 2, 3)] }).unit).toBe(unit);
  expect(unit.movement.waypoints).toEqual(active);
  expect(unit.movement.remainingWaypoints).toEqual([[{ x: 2, y: 1, at: 3000 }, { x: 3, y: 1, at: 5000 }]]);
  const before = structuredClone(state);
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 1500, 1000)).toHaveProperty('error');
  expect(state).toEqual(before);
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 1500, { routePlanner: () => [leg('USA', 99, 3)] })).toHaveProperty('error');
  expect(state).toEqual(before);
});

test('queued moves extend the final leg, survive reload and reject invalid extensions atomically', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  state.provinces.NOR.neighbors.push('USA');
  state.provinces.USA.neighbors.push('NOR');
  const append = (id, ms) => orderMovement(state, player.ownerId, unit.id, id, 1000, ms, true);
  expect(append('USA', 5000).unit).toBe(unit);
  expect(append('NOR', 7000).unit).toBe(unit);
  expect(append('SWE', 8000).unit).toBe(unit);
  expect(unit.movement).toMatchObject({ to:'NOR', arrivesAt:6000, remaining:['USA','NOR','SWE'], remainingDurationsMs:[5000,7000,8000] });
  const snapshot = structuredClone(state);
  expect(append('FIN', 5000)).toHaveProperty('error');
  expect(state).toEqual(snapshot);
  const saved = JSON.parse(JSON.stringify(state));
  advanceWorld(saved, 18000, 100000);
  expect(saved.units[0].movement).toMatchObject({ from:'NOR', to:'SWE', arrivesAt:26000 });
  advanceWorld(saved, 26000, 100000);
  expect(saved.units[0]).toMatchObject({ status:'idle', provinceId:'SWE' });
});

test('rerouting a moving unit preserves its current leg and changes its later route', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  state.provinces.NOR.neighbors.push('USA');
  state.provinces.USA.neighbors.push('NOR');
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, 5000).unit).toBe(unit);
  const leg = structuredClone(unit.movement);
  const result = orderMovement(state, player.ownerId, unit.id, 'USA', 2000, 8000);
  expect(result.unit).toBe(unit);
  expect(unit.movement).toMatchObject({ from: 'SWE', to: 'NOR', startedAt: leg.startedAt, arrivesAt: leg.arrivesAt, remaining: ['USA'], remainingDurationsMs: [8000] });
  advanceWorld(state, 6000, 100000);
  expect(unit.movement).toMatchObject({ from: 'NOR', to: 'USA', startedAt: 6000, arrivesAt: 14000 });
  advanceWorld(state, 14000, 100000);
  expect(unit).toMatchObject({ provinceId: 'USA', status: 'idle' });
});

test('rerouting to the current destination clears later legs and rejects other owners', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  state.provinces.NOR.neighbors.push('USA'); state.provinces.USA.neighbors.push('NOR');
  orderMovement(state, player.ownerId, unit.id, 'USA', 1000, 5000);
  const before = structuredClone(state);
  expect(orderMovement(state, 'other', unit.id, 'NOR', 2000, 5000).error).toMatch(/owned/);
  expect(state).toEqual(before);
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 2000, 5000).unit).toBe(unit);
  expect(unit.movement).toMatchObject({ to: 'NOR', arrivesAt: 6000, remaining: [], remainingDurationsMs: [] });
});

test('rerouting rejects unreachable destinations and blocked current legs without changing the order', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, 5000);
  const before = structuredClone(state);
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 2000, 5000).error).toMatch(/reachable/);
  expect(state).toEqual(before);
  state.provinces.NOR.troops = 5;
  const defended = structuredClone(state);
  expect(orderMovement(state, player.ownerId, unit.id, 'NOR', 2000, 5000).error).toMatch(/defended/);
  expect(state).toEqual(defended);
});

test('rerouting a legacy in-flight order preserves the current timing and uses geographic timing afterward', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  state.provinces.NOR.neighbors.push('USA'); state.provinces.USA.neighbors.push('NOR');
  unit.status = 'moving';
  unit.movement = { from: 'SWE', to: 'NOR', startedAt: 1000, arrivesAt: 6000, durationMs: 5000, remaining: [] };
  const timing = { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 20000 };
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 2000, timing).unit).toBe(unit);
  expect(unit.movement).toMatchObject({ startedAt: 1000, arrivesAt: 6000, remaining: ['USA'] });
  expect(unit.movement.remainingDurationsMs[0]).toBeGreaterThan(20000);
});

test('geographic movement rejects missing anchors without mutating state', () => {
  const { state, player } = fixture();
  state.provinces.SWE.neighbors.push('CUSTOM');
  state.provinces.CUSTOM = { ownerId: null, neighbors: ['SWE'], troops: 0 };
  const before = structuredClone(state);
  expect(orderMovement(state, player.ownerId, state.units[0].id, 'CUSTOM', 1000, { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 20000 }).error).toMatch(/geography/);
  expect(state).toEqual(before);
});

test('a route stops when its next step becomes defended', () => {
  const { state, player } = fixture();
  state.provinces.NOR.neighbors.push('USA');
  state.provinces.USA.neighbors.push('NOR');
  const unit = state.units[0];
  expect(orderMovement(state, player.ownerId, unit.id, 'USA', 1000, 1000).unit).toBe(unit);
  state.provinces.USA.troops = 1;
  advanceWorld(state, 3000, 100000);
  expect(unit).toMatchObject({ provinceId: 'NOR', status: 'idle', movement: null });
  expect(state.provinces.USA.ownerId).toBeNull();
});

test('does not enter territory that becomes defended in transit', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, 5000);
  state.provinces.NOR.ownerId = 'player-b';
  state.provinces.NOR.troops = 1;
  advanceWorld(state, 6000, 100000);
  expect(unit).toMatchObject({ provinceId: 'SWE', status: 'idle' });
  expect(state.provinces.NOR.ownerId).toBe('player-b');
});

test('captures undefended enemy territory but not territory with an enemy unit', () => {
  const { state, player } = fixture();
  state.provinces.FIN.troops = 0;
  const unit = state.units[0];
  state.units.push({ id: 'enemy', ownerId: 'player-b', provinceId: 'FIN', hp: 1 });
  expect(orderMovement(state, player.ownerId, unit.id, 'FIN', 1000, 5000).error).toMatch(/defended/);
  state.units.pop();
  expect(orderMovement(state, player.ownerId, unit.id, 'FIN', 1000, 5000).unit.status).toBe('moving');
  advanceWorld(state, 6000, 100000);
  expect(state.provinces.FIN.ownerId).toBe('player-a');
});

test('income changes only for days after capture, including catch-up after downtime', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, 1500);
  advanceWorld(state, 4000, 1000);
  expect(state.provinces.NOR.ownerId).toBe(player.ownerId);
  // Day 1 before arrival earns $1; days 2 and 3 earn $2 each.
  expect(player.cash).toBe(6);
  advanceWorld(state, 4000, 1000);
  expect(player.cash).toBe(6);
});

test('capture transfers future income from the former owner and preserves province metadata', () => {
  const { state, player } = fixture();
  const other = { ownerId: 'player-b', country: 'FIN', cash: 1 };
  state.players.push(other);
  state.provinces.FIN.ownerId = 'player-b|research:2|infantry:0';
  state.provinces.FIN.troops = 0;
  const unit = state.units[0];
  expect(orderMovement(state, player.ownerId, unit.id, 'FIN', 1000, 1500).unit).toBe(unit);
  advanceWorld(state, 4000, 1000);
  expect(state.provinces.FIN.ownerId).toBe('player-a|research:2|infantry:0');
  expect(player.cash).toBe(6);
  expect(other.cash).toBe(2);
});

test('legacy encoded defenders prevent capture', () => {
  const { state, player } = fixture();
  state.provinces.FIN.ownerId = 'player-b|infantry:1';
  state.provinces.FIN.troops = 0;
  const result = orderMovement(state, player.ownerId, state.units[0].id, 'FIN', 1000, 1000);
  expect(result.error).toMatch(/defended/);
  expect(state.provinces.FIN.ownerId).toBe('player-b|infantry:1');
});

test('dead infantry cannot capture on arrival', () => {
  const { state, player } = fixture();
  const unit = state.units[0];
  orderMovement(state, player.ownerId, unit.id, 'NOR', 1000, 1000);
  unit.hp = 0;
  advanceWorld(state, 2000, 100000);
  expect(state.provinces.NOR.ownerId).toBeNull();
  expect(unit.provinceId).toBe('SWE');
});

test('a destroyed unit does not continue through owned territory', () => {
  const { state, player } = fixture();
  state.provinces.NOR.ownerId = player.ownerId;
  state.provinces.NOR.neighbors.push('USA');
  state.provinces.USA.neighbors.push('NOR');
  const unit = state.units[0];
  orderMovement(state, player.ownerId, unit.id, 'USA', 1000, 1000);
  unit.hp = 0;
  advanceWorld(state, 3000, 100000);
  expect(unit.provinceId).toBe('SWE');
  expect(state.provinces.USA.ownerId).toBeNull();
});

test('income at the exact arrival boundary uses ownership before capture', () => {
  const { state, player } = fixture();
  orderMovement(state, player.ownerId, state.units[0].id, 'NOR', 1000, 1000);
  advanceWorld(state, 2000, 1000);
  expect(player.cash).toBe(2);
  expect(state.provinces.NOR.ownerId).toBe(player.ownerId);
  advanceWorld(state, 3000, 1000);
  expect(player.cash).toBe(4);
});

test('an owned infantry unit damages an adjacent enemy and observes its cooldown', () => {
  const { state, player } = fixture();
  const attacker = state.units[0];
  const enemy = { id: 'enemy', ownerId: 'player-b', provinceId: 'FIN', hp: 10, isAlive: true, status: 'idle' };
  state.units.push(enemy);
  const result = attackUnit(state, player.ownerId, attacker.id, enemy.id, 1000);
  expect(result).toMatchObject({ damage: 1, target: { hp: 9, isAlive: true } });
  expect(attackUnit(state, player.ownerId, attacker.id, enemy.id, 1001).error).toMatch(/cooldown/);
  expect(enemy.hp).toBe(9);
  expect(attackUnit(state, player.ownerId, attacker.id, enemy.id, 6000).target.hp).toBe(8);
});

test('attack rejects unauthorized, friendly, distant, moving, and destroyed targets without mutation', () => {
  const { state, player } = fixture();
  const attacker = state.units[0];
  const enemy = { id: 'enemy', ownerId: 'player-b', provinceId: 'FIN', hp: 10, isAlive: true, status: 'idle' };
  state.units.push(enemy);
  const before = JSON.stringify(state);
  expect(attackUnit(state, 'other', attacker.id, enemy.id, 1000).error).toMatch(/owned/);
  expect(attackUnit(state, player.ownerId, attacker.id, attacker.id, 1000).error).toMatch(/enemy/);
  enemy.provinceId = 'USA';
  expect(attackUnit(state, player.ownerId, attacker.id, enemy.id, 1000).error).toMatch(/range/);
  enemy.provinceId = 'FIN';
  enemy.status = 'moving';
  expect(attackUnit(state, player.ownerId, attacker.id, enemy.id, 1000).error).toMatch(/unavailable/);
  enemy.status = 'idle';
  expect(JSON.stringify(state)).toBe(before);
  enemy.hp = 0;
  const dead = JSON.stringify(state);
  expect(attackUnit(state, player.ownerId, attacker.id, enemy.id, 1000).error).toMatch(/unavailable/);
  expect(JSON.stringify(state)).toBe(dead);
});

test('a lethal hit marks the target destroyed and does not change territory ownership', () => {
  const { state, player } = fixture();
  const enemy = { id: 'enemy', ownerId: 'player-b', provinceId: 'FIN', hp: 1, isAlive: true, status: 'idle' };
  state.units.push(enemy);
  expect(attackUnit(state, player.ownerId, state.units[0].id, enemy.id, 1000)).toMatchObject({ damage: 1, target: { hp: 0, isAlive: false, status: 'destroyed' } });
  expect(state.provinces.FIN.ownerId).toBe('player-b');
});

test('the current infantry prototype captures after lethal direct fire and separate movement', () => {
  const { state, player } = fixture();
  const attacker = state.units[0];
  // This locks current one-type behavior, not eligibility for the proposed 39-type roster.
  expect(attacker.typeId).toBe('infantry');
  state.provinces.FIN.troops = 0;
  const enemy = { id: 'enemy', ownerId: 'player-b', provinceId: 'FIN', hp: 1, isAlive: true, status: 'idle' };
  state.units.push(enemy);

  const attack = attackUnit(state, player.ownerId, attacker.id, enemy.id, 1000);
  expect(attack.target).toMatchObject({ hp: 0, isAlive: false, status: 'destroyed' });
  expect(state.provinces.FIN.ownerId).toBe('player-b');

  const movement = orderMovement(state, player.ownerId, attacker.id, 'FIN', 1001, 1000);
  expect(movement.unit.status).toBe('moving');
  expect(state.provinces.FIN.ownerId).toBe('player-b');
  advanceWorld(state, movement.unit.movement.arrivesAt, 1000);
  expect(state.provinces.FIN.ownerId).toBe(player.ownerId);
  expect(attacker.provinceId).toBe('FIN');
});
