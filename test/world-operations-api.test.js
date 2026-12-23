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
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.end(body);
  });
}

// Poll until a unit reaches the expected state. Leg durations have a
// 400 ms floor and advanceWorld ticks every 200 ms, so a fixed sleep
// races the tick; wait for the observed state instead.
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
    ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000', UNIT_MOVE_MS: '200', INFANTRY_SPEED_KMH: '25000'
  }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('test server exited');
    try { if ((await request('GET', '/api/game')).status === 200) return; } catch (_) { /* wait */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('test server did not start');
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'qwenrisk-world-'));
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

test('country receives infantry and can recruit and move only with its session', async () => {
  const joined = await request('POST', '/api/join', { name: 'Commander', country: 'AUT' });
  expect(joined.status).toBe(200);
  const token = joined.data.sessionId;
  let state = (await request('GET', '/api/game')).data;
  const player = state.players.find(p => p.country === 'AUT');
  const unit = state.units.find(u => u.ownerId === player.ownerId);
  expect(player.cash).toBe(1);
  const focus = { gameId: state.id, cityId: 'city:AUT', focus: 'cash' };
  const set = (body, auth) => request('POST', '/api/cities/focus', body, auth);
  expect((await set(focus)).status).toBe(401);
  for (const invalid of [{ gameId: 'other' }, { cityId: 'city:CAN' }, { focus: '__proto__' }]) {
    expect((await set({ ...focus, ...invalid }, token)).status).toBe(400);
  }
  const project = { gameId: state.id, cityId: focus.cityId, type: 'example', level: 1 };
  expect((await request('POST', '/api/cities/upgrade', project)).status).toBe(401);
  expect((await request('POST', '/api/cities/upgrade', project, token)).data.error).toBe('Unknown building');
  expect((await set(focus, token)).status).toBe(200);
  const updated = (await request('GET', '/api/game')).data;
  expect(updated.players.find(p => p.country === 'AUT').daily.cash).toBe(23); // 18 provinces + 5 cash focus
  expect(updated.cities[focus.cityId]).toMatchObject({ focus: 'cash', output: 5 });
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'))).cities[focus.cityId].focus).toBe('cash');
  expect(unit).toMatchObject({ typeId: 'infantry', provinceId: 'AUT', status: 'idle' });
  expect((await request('POST', '/api/units/recruit', { provinceId: 'AUT' })).status).toBe(401);
  const other = await request('POST', '/api/join', { name: 'Other', country: 'CAN' });
  expect(other.status).toBe(200);
  const canadian = (await request('GET', '/api/game')).data.units.find(u => u.ownerId === other.data.player.ownerId);
  const longMove = await request('POST', '/api/units/move', { unitId: canadian.id, destinationId: 'USA_6' }, other.data.sessionId);
  expect(longMove.status).toBe(200);
  expect(longMove.data.unit.movement).toMatchObject({ from: 'CAN', to: 'CAN_3', remaining: ['USA', 'USA_6d', 'USA_6'] });
  expect(longMove.data.unit.movement.durationMs).toBeGreaterThanOrEqual(400);
  expect(longMove.data.unit.movement.remainingDurationsMs[0]).toBeGreaterThanOrEqual(400);
  const queued = await request('POST', '/api/units/move', { unitId: canadian.id, destinationId: 'USA', append: true }, other.data.sessionId);
  expect(queued.status).toBe(200);
  expect(queued.data.unit.movement).toMatchObject({ arrivesAt: longMove.data.unit.movement.arrivesAt, remaining: ['USA', 'USA_6d', 'USA_6', 'USA_6d', 'USA'] });
  const redirected = await request('POST', '/api/units/move', { unitId: canadian.id, destinationId: 'CAN_3' }, other.data.sessionId);
  expect(redirected.status).toBe(200);
  expect(redirected.data.unit.movement).toMatchObject({ from: 'CAN', to: 'CAN_3', arrivesAt: longMove.data.unit.movement.arrivesAt, remaining: [] });
  const redirectedAgain = await request('POST', '/api/units/move', { unitId: canadian.id, destinationId: 'USA_6' }, other.data.sessionId);
  expect(redirectedAgain.status).toBe(200);
  expect(redirectedAgain.data.unit.movement).toMatchObject({ from: 'CAN', to: 'CAN_3', arrivesAt: longMove.data.unit.movement.arrivesAt, remaining: ['USA', 'USA_6d', 'USA_6'] });
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).units.find(u => u.id === canadian.id).movement.remaining).toEqual(['USA', 'USA_6d', 'USA_6']);
  const arrived = await waitForUnit(canadian.id, u => u.provinceId === 'USA_6' && u.status === 'idle');
  expect(arrived).toMatchObject({ provinceId: 'USA_6', status: 'idle' });
  const routed = (await request('GET', '/api/game')).data;
  expect(routed.provinces.USA.ownerId).toBe(other.data.player.ownerId);
  expect(routed.provinces.USA_6.ownerId).toBe(other.data.player.ownerId);
  const defender = await request('POST', '/api/join', { name: 'Defender', country: 'SVK' });
  expect(defender.status).toBe(200);
  // Vienna's capital piece is interior now; the Slovak border runs
  // through its sibling AUTa, so hop there before attacking.
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'AUTa' }, token)).status).toBe(200);
  const arrivedAut = await waitForUnit(unit.id, u => u.provinceId === 'AUTa' && u.status === 'idle');
  expect(arrivedAut).toMatchObject({ provinceId: 'AUTa', status: 'idle' });
  const enemy = (await request('GET', '/api/game')).data.units.find(u => u.ownerId === defender.data.player.ownerId);
  const attack = { unitId: unit.id, targetId: enemy.id };
  expect((await request('POST', '/api/units/attack', attack)).status).toBe(401);
  expect((await request('POST', '/api/units/attack', attack, other.data.sessionId)).status).toBe(400);
  const hit = await request('POST', '/api/units/attack', attack, token);
  expect(hit.status).toBe(200);
  expect(hit.data.damage).toBeCloseTo(1 / 1.66);
  expect(hit.data.target.hp).toBeCloseTo(10 - 1 / 1.66);
  expect((await request('POST', '/api/units/attack', attack, token)).status).toBe(400);
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).units.find(u => u.id === enemy.id).hp).toBeCloseTo(10 - 1 / 1.66);
  expect((await request('POST', '/api/units/recruit', { provinceId: 'AUT' }, other.data.sessionId)).status).toBe(400);
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'HUN_6' }, other.data.sessionId)).status).toBe(400);
  const recruit = await request('POST', '/api/units/recruit', { provinceId: 'AUT' }, token);
  expect(recruit.status).toBe(200);
  expect(recruit.data.unit.id).not.toBe(unit.id);
  expect((await request('POST', '/api/units/recruit', { provinceId: 'AUT' }, token)).status).toBe(400);
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'INVALID' }, token)).status).toBe(400);
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'HUN_6' })).status).toBe(401);
  expect((await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'HUN_6' }, token)).status).toBe(200);
  const arrivedHun = await waitForUnit(unit.id, u => u.provinceId === 'HUN_6' && u.status === 'idle');
  expect(arrivedHun).toMatchObject({ provinceId: 'HUN_6', status: 'idle' });
  state = (await request('GET', '/api/game')).data;
  expect(state.units.find(u => u.id === recruit.data.unit.id)).toBeUndefined();
  expect(state.recruitQueue).toContainEqual(recruit.data.unit);
  expect(state.provinces.HUN_6.ownerId).toBe(player.ownerId);
  expect(state.cities[state.provinces.HUN_6.cityId]).toMatchObject({ provinceId: 'HUN_6', ownerId: player.ownerId });
  expect((await request('POST', '/api/join', { name: 'Late arrival', country: 'USA' })).status).toBe(409);
  expect((await request('POST', '/api/join', { name: 'Hungary', country: 'HUN' })).status).toBe(200);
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
});
