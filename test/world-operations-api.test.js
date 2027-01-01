'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

let child, dir, port;
function request(method, route, payload, token) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const headers = body ? { 'Content-Type': 'application/json' } : {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.end(body);
  });
}

function requestStatus(method, route, payload) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const headers = body ? { 'Content-Type': 'application/json' } : {};
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers }, res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end(body);
  });
}

// Poll until a unit reaches the expected state. Test legs have a 2 s floor
// and advanceWorld ticks every 1 s, so wait for observed progress, not a sleep.
async function joinPlayer(name, country) {
  const gameId = (await request('GET', '/api/game')).data.id;
  return request('POST', '/api/join', { name, country, gameId });
}

async function waitForUnit(unitId, predicate, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() <= deadline) {
    last = (await request('GET', '/api/game')).data.units.find(u => u.id === unitId);
    if (last && predicate(last)) return last;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return last;
}

async function startServer() {
  child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: path.join(dir, 'state.json'),
    ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000', UNIT_MOVE_MS: '1000', INFANTRY_SPEED_KMH: '25000'
  }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('test server exited');
    try { if ((await request('GET', '/api/game')).status === 200) return; } catch (_) { /* wait */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('test server did not start');
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fossrisk-world-'));
  port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const p = socket.address().port; socket.close(() => resolve(p)); });
  });
  await startServer();
}, 15000);

afterAll(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
  }
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

test('public API does not expose a city production-focus action', async () => {
  const status = await requestStatus('POST', '/api/cities/focus', {
    gameId: 'not-a-game', cityId: 'city:AUT', focus: 'cash'
  });
  expect(status).toBe(404);
});

test('country receives infantry and can recruit and move only with its session', async () => {
  const joined = await joinPlayer('Commander', 'AUT');
  expect(joined.status).toBe(200);
  const token = joined.data.sessionId;
  let state = (await request('GET', '/api/game')).data;
  const player = state.players.find(p => p.country === 'AUT');
  const unit = state.units.find(u => u.ownerId === player.ownerId && u.provinceId === 'AUT');
  for (const payload of [undefined, null]) {
    expect((await request('POST', '/api/units/move', payload, token)).status).toBe(400);
    expect((await request('POST', '/api/units/attack', payload, token)).status).toBe(400);
  }
  expect(player.cash).toBe(300);
  const project = { gameId: state.id, cityId: 'city:AUT', type: 'industry', level: 1 };
  for (const invalid of [{ gameId: 'other' }, { cityId: 'city:CAN' }, { type: '__proto__' }, {type:'port'}]) {
    expect((await request('POST','/api/cities/upgrade',{ ...project, ...invalid }, token)).status).toBe(400);
  }
  expect((await request('POST', '/api/cities/upgrade', project)).status).toBe(401);
  expect((await request('POST', '/api/cities/upgrade', project, token)).status).toBe(200);
  const updated = (await request('GET', '/api/game')).data;
  expect(updated.players.find(p => p.country === 'AUT')).toMatchObject({cash:200,daily:{cash:331.5}});
  expect(updated.construction.find(job => job.type === 'industry').cost).toEqual({ cash: 100 });
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).construction[0].cost).toEqual({ cash: 100 });
  expect(updated.cities[project.cityId]).toMatchObject({ output: 52.5 });
  expect((await request('POST', '/api/cities/cancel-construction', { ...project, type:'industry' })).status).toBe(401);
  expect((await request('POST', '/api/cities/cancel-construction', { ...project, cityId:'city:CAN' }, token)).status).toBe(400);
  const cancelled = await request('POST', '/api/cities/cancel-construction', { ...project, type:'industry' }, token);
  expect(cancelled.status).toBe(200);
  expect(cancelled.data).toMatchObject({ changed:true, refund:{cash:50} });
  const afterCancellation = (await request('GET', '/api/game')).data;
  expect(afterCancellation.players.find(p => p.country === 'AUT').cash).toBe(250);
  expect(afterCancellation.construction).toEqual([]);
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'))).construction).toEqual([]);

  expect(unit).toMatchObject({ typeId: 'infantry', provinceId: 'AUT', status: 'idle' });
  expect((await request('POST', '/api/units/recruit', { provinceId: 'AUT' })).status).toBe(401);
  const other = await joinPlayer('Other', 'CAN');
  expect(other.status).toBe(200);
  const canadian = (await request('GET', '/api/game')).data.units.find(u => u.ownerId === other.data.player.ownerId && u.provinceId === 'CAN');
  const longMove = await request('POST', '/api/units/move', { unitId: canadian.id, destinationId: 'USA_6' }, other.data.sessionId);
  expect(longMove.status).toBe(200);
  const initialMovement = longMove.data.unit.movement;
  expect(initialMovement).toMatchObject({ from: 'CAN', to: 'CAN_3', remaining: ['USA_r27by','USA_r24br','USA_6'] });
  expect(initialMovement.durationMs).toBeGreaterThanOrEqual(2000);
  expect(initialMovement.arrivesAt).toBe(initialMovement.startedAt + initialMovement.durationMs);
  expect(initialMovement.remainingDurationsMs).toHaveLength(initialMovement.remaining.length);
  expect(initialMovement.remainingDurationsMs.every(duration => duration >= 2000)).toBe(true);
  const queued = await request('POST', '/api/units/move', { unitId: canadian.id, destinationId: 'USA', append: true }, other.data.sessionId);
  expect(queued.status).toBe(200);
  expect(queued.data.unit.movement).toMatchObject({
    from: 'CAN', to: 'CAN_3', startedAt: initialMovement.startedAt, arrivesAt: initialMovement.arrivesAt,
    remaining: ['USA_r27by','USA_r24br','USA_6','USA_r16cd','USA']
  });
  expect(queued.data.unit.movement.remainingDurationsMs).toHaveLength(5);
  expect(queued.data.unit.movement.remainingDurationsMs.every(duration => duration >= 2000)).toBe(true);
  const redirected = await request('POST', '/api/units/move', { unitId: canadian.id, destinationId: 'USA_r19p' }, other.data.sessionId);
  expect(redirected.status).toBe(200);
  expect(redirected.data.unit.movement).toMatchObject({
    from: 'CAN', to: 'CAN_3', startedAt: initialMovement.startedAt, arrivesAt: initialMovement.arrivesAt,
    remaining: ['USA_r19p']
  });
  expect(redirected.data.unit.movement.remainingDurationsMs).toHaveLength(1);
  const reachedCan3 = await waitForUnit(canadian.id, u => u.provinceId === 'CAN_3' && u.status === 'moving');
  expect(reachedCan3).toMatchObject({
    provinceId: 'CAN_3', status: 'moving',
    movement: { from: 'CAN_3', to: 'USA_r19p', startedAt: initialMovement.arrivesAt, remaining: [] }
  });
  expect(reachedCan3.movement.arrivesAt).toBe(reachedCan3.movement.startedAt + reachedCan3.movement.durationMs);
  const redirectedAgain = await request('POST', '/api/units/move', { unitId: canadian.id, destinationId: 'USA' }, other.data.sessionId);
  expect(redirectedAgain.status).toBe(200);
  const redirectedAgainMovement = redirectedAgain.data.unit.movement;
  expect(redirectedAgainMovement).toMatchObject({
    from: reachedCan3.movement.from, to: reachedCan3.movement.to,
    startedAt: reachedCan3.movement.startedAt, arrivesAt: reachedCan3.movement.arrivesAt,
    durationMs: reachedCan3.movement.durationMs, remaining: ['USAaa','USA']
  });
  expect(redirectedAgainMovement.remainingDurationsMs).toHaveLength(2);
  expect(redirectedAgainMovement.remainingDurationsMs.every(duration => duration >= 2000)).toBe(true);
  const persistedMovement = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).units.find(u => u.id === canadian.id).movement;
  expect(persistedMovement).toMatchObject({
    from: redirectedAgainMovement.from, to: redirectedAgainMovement.to,
    startedAt: redirectedAgainMovement.startedAt, arrivesAt: redirectedAgainMovement.arrivesAt,
    remaining: ['USAaa','USA']
  });
  expect(persistedMovement.remainingDurationsMs).toEqual(redirectedAgainMovement.remainingDurationsMs);
  const arrivedUs = await waitForUnit(canadian.id, u => u.provinceId === 'USA' && u.status === 'idle');
  expect(arrivedUs).toMatchObject({ provinceId: 'USA', status: 'idle' });
  const routed = (await request('GET', '/api/game')).data;
  expect(routed.units.find(u => u.id === canadian.id)).toMatchObject({ provinceId: 'USA', status: 'idle' });
  expect(routed.provinces.USA.ownerId).toBe(other.data.player.ownerId);
  const defender = await joinPlayer('Defender', 'SVK');
  expect(defender.status).toBe(200);
  // Vienna's capital piece is interior now; the Slovak border runs
  // through its sibling AUTa, so hop there before attacking.
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'AUT_8b' }, token)).status).toBe(200);
  const arrivedAut = await waitForUnit(unit.id, u => u.provinceId === 'AUT_8b' && u.status === 'idle');
  expect(arrivedAut).toMatchObject({ provinceId: 'AUT_8b', status: 'idle' });
  const enemy = (await request('GET', '/api/game')).data.units.find(u => u.ownerId === defender.data.player.ownerId && u.provinceId === 'SVK');
  const attack = { unitId: unit.id, targetId: enemy.id };
  expect((await request('POST', '/api/units/attack', attack)).status).toBe(401);
  expect((await request('POST', '/api/units/attack', attack, other.data.sessionId)).status).toBe(400);
  const hit = await request('POST', '/api/units/attack', attack, token);
  expect(hit.status).toBe(200);
  expect(hit.data.damage).toBeCloseTo(1 / 1.66);
  expect(hit.data.target.hp).toBeCloseTo(30 - 1 / 1.66);
  expect((await request('POST', '/api/units/attack', attack, token)).status).toBe(400);
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).units.find(u => u.id === enemy.id).hp).toBeCloseTo(30 - 1 / 1.66);
  expect((await request('POST', '/api/units/recruit', { provinceId: 'AUT' }, other.data.sessionId)).status).toBe(400);
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'HUN_6' }, other.data.sessionId)).status).toBe(400);
  const beforeRecruit = (await request('GET', '/api/game')).data;
  const recruit = await request('POST', '/api/units/recruit', { provinceId: 'AUT' }, token);
  expect(recruit.status).toBe(400);
  expect(recruit.data).toEqual({ error: 'Insufficient funds' });
  expect((await request('GET', '/api/game')).data).toEqual(beforeRecruit);
  expect((await request('POST', '/api/units/recruit', { provinceId: 'AUT_2' }, token)).status).toBe(400);
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'INVALID' }, token)).status).toBe(400);
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'HUN_6' })).status).toBe(401);
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'HUN_6' }, token)).status).toBe(200);
  const arrivedHun = await waitForUnit(unit.id, u => u.provinceId === 'HUN_6' && u.status === 'idle');
  expect(arrivedHun).toMatchObject({ provinceId: 'HUN_6', status: 'idle' });
  state = (await request('GET', '/api/game')).data;
  expect(state.provinces.HUN_6.ownerId).toBe(player.ownerId);
  expect(state.cities[state.provinces.HUN_6.cityId]).toMatchObject({ provinceId: 'HUN_6', ownerId: player.ownerId });
  expect((await joinPlayer('Late arrival', 'USA')).status).toBe(409);
  expect((await joinPlayer('Hungary', 'HUN')).status).toBe(200);
  expect((await request('GET', '/api/game')).data.provinces.HUN_6.ownerId).toBe(player.ownerId);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  expect(saved.units.find(u => u.id === unit.id).provinceId).toBe('HUN_6');
  expect(saved.provinces.HUN_6.ownerId).toBe(player.ownerId);
  expect(JSON.stringify(state)).not.toContain(token);
  expect(state.players.find(p => p.country === 'AUT')).not.toHaveProperty('sessionHash');
  const stopped = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await stopped;
  await startServer();
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'AUT' }, token)).status).toBe(200);
}, 30000);
