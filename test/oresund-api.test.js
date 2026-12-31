'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const Routing = require('../public/js/unit-routing');

let child, dir, port;
async function request(method, route, body, token) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`http://127.0.0.1:${port}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
}
async function joinPlayer(name, country) {
  const gameId = (await request('GET', '/api/game')).data.id;
  return request('POST', '/api/join', { name, country, gameId });
}
async function start() {
  child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: path.join(dir, 'state.json'),
    ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000', UNIT_MOVE_MS: '200', INFANTRY_SPEED_KMH: '1000000'
  }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('test server exited');
    try { if ((await request('GET', '/api/game')).status === 200) return; } catch (_) { /* wait */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('test server did not start');
}
async function stop() {
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill(); await stopped;
  }
}
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'oresund-api-'));
  port = await new Promise((resolve, reject) => {
    const socket = net.createServer(); socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const p = socket.address().port; socket.close(() => resolve(p)); });
  });
  await start();
}, 15000);
afterAll(async () => { await stop(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

test('authenticated hostile ship blockades the crossing, persists and can release it', async () => {
  const land = (await joinPlayer('Land', 'SWE')).data;
  const navy = (await joinPlayer('Navy', 'FIN')).data;
  const state = (await request('GET', '/api/game')).data;
  const infantry = state.units.find(unit => unit.ownerId === land.player.ownerId);
  await stop();
  const file = path.join(dir, 'state.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  saved.units.find(unit => unit.id === infantry.id).provinceId = 'SWE_1';
  saved.units.push({ id: 'test-ship', typeId: 'destroyer', ownerId: navy.player.ownerId, hp: 5, status: 'idle', seaZoneId: 'oresund' });
  fs.writeFileSync(file, JSON.stringify(saved));
  await start();
  const order = { unitId: 'test-ship', passageId: 'oresund', active: true };
  expect((await request('POST', '/api/units/blockade', order)).status).toBe(401);
  expect((await request('POST', '/api/units/blockade', order, land.sessionId)).status).toBe(400);
  expect((await request('POST', '/api/units/blockade', { ...order, passageId: 'toString' }, navy.sessionId)).status).toBe(400);
  const crossing = await request('POST', '/api/units/move', { unitId: infantry.id, destinationId: 'DNK' }, land.sessionId);
  expect(crossing.data.unit.movement.to).toBe('DNK');
  expect((await request('POST', '/api/units/blockade', order, navy.sessionId)).status).toBe(200);
  expect((await request('GET', '/api/game')).data.units.find(unit => unit.id === infantry.id)).toMatchObject({ provinceId: 'SWE_1', status: 'idle' });
  await stop(); await start();
  const blocked = (await request('GET', '/api/game')).data;
  expect(blocked.units.find(unit => unit.id === 'test-ship').blockadePassageId).toBe('oresund');
  const detour = Routing.findRoute(blocked, land.player.ownerId, infantry.id, 'SWE_1', 'DNK');
  expect(detour === null || detour[0] !== 'DNK').toBe(true);
  expect((await request('POST', '/api/units/blockade', { ...order, active: false }, navy.sessionId)).status).toBe(200);
  expect((await request('POST', '/api/units/move', { unitId: infantry.id, destinationId: 'DNK' }, land.sessionId)).status).toBe(200);
  await new Promise(resolve => setTimeout(resolve, 650));
  expect((await request('GET', '/api/game')).data.units.find(unit => unit.id === infantry.id)).toMatchObject({ provinceId: 'DNK', status: 'idle' });
}, 15000);

test('Gibraltar blockade stops a crossing, survives restart and can be released', async () => {
  const land = (await joinPlayer('Spain', 'ESP')).data;
  const navy = (await joinPlayer('Fleet', 'BRA')).data;
  const infantry = (await request('GET', '/api/game')).data.units.find(unit => unit.ownerId === land.player.ownerId);
  await stop();
  const file = path.join(dir, 'state.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  saved.units.find(unit => unit.id === infantry.id).provinceId = 'ESP_3';
  saved.units.push({ id: 'gibraltar-ship', typeId: 'destroyer', ownerId: navy.player.ownerId, hp: 5, status: 'idle', seaZoneId: 'gibraltar' });
  fs.writeFileSync(file, JSON.stringify(saved));
  await start();
  const move = { unitId: infantry.id, destinationId: 'MAR_5' };
  const block = { unitId: 'gibraltar-ship', passageId: 'gibraltar', active: true };
  expect((await request('POST', '/api/units/move', move, land.sessionId)).data.unit.movement.to).toBe('MAR_5');
  expect((await request('POST', '/api/units/blockade', block, navy.sessionId)).status).toBe(200);
  expect((await request('GET', '/api/game')).data.units.find(unit => unit.id === infantry.id)).toMatchObject({ provinceId: 'ESP_3', status: 'idle' });
  await stop(); await start();
  const blocked = (await request('GET', '/api/game')).data;
  expect(blocked.units.find(unit => unit.id === 'gibraltar-ship').blockadePassageId).toBe('gibraltar');
  const detour = Routing.findRoute(blocked, land.player.ownerId, infantry.id, 'ESP_3', 'MAR_5');
  expect(detour === null || detour[0] !== 'MAR_5').toBe(true);
  expect((await request('POST', '/api/units/blockade', { ...block, active: false }, navy.sessionId)).status).toBe(200);
  expect((await request('POST', '/api/units/move', move, land.sessionId)).data.unit.movement.to).toBe('MAR_5');
  await new Promise(resolve => setTimeout(resolve, 650));
  expect((await request('GET', '/api/game')).data.units.find(unit => unit.id === infantry.id)).toMatchObject({ provinceId: 'MAR_5', status: 'idle' });
}, 15000);
