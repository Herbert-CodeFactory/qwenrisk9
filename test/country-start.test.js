const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const port = 39489;
let child, dir;
function request(method, route, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers: { 'Content-Type': 'application/json' } }, res => {
      let data = ''; res.on('data', chunk => { data += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(data) }); } catch (e) { reject(e); } });
    });
    req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined);
  });
}
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'qwenrisk-country-'));
  child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), GAME_STATE_FILE: path.join(dir, 'state.json') }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { await request('GET', '/api/game'); return; } catch (_) { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error('test server did not start');
}, 15000);
afterAll(() => { if (child) child.kill(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
test('new game exposes one country per territory and NPC-only places cannot be selected', async () => {
  const state = await request('GET', '/api/game');
  expect(state.status).toBe(200);
  expect(Object.keys(state.data.provinces).length).toBeGreaterThan(200);
  expect(state.data.provinces.USA.name).toBe('United States of America');
  expect(state.data.provinces.USA.neighbors).toContain('CAN');
  expect(state.data.provinces.CAN.neighbors).toContain('USA');
  expect(state.data.provinces.MCO.playable).toBe(false);
  const npc = await request('POST', '/api/join', { name: 'Test', country: 'MCO' });
  expect(npc.status).toBe(400);
  const obsoleteStart = await request('POST', '/api/start-game', { player1Country: 'MCO' });
  expect(obsoleteStart.status).toBe(410);
  const invalid = await request('POST', '/api/join', { name: 'Test', country: 'XYZ' });
  expect(invalid.status).toBe(400);
  const joined = await request('POST', '/api/join', { name: 'Test', country: 'USA' });
  expect(joined.status).toBe(200);
  const after = await request('GET', '/api/game');
  expect(after.data.provinces.USA.ownerId.split('|')[0]).toBe(joined.data.player.ownerId);
  const targets = await request('GET', '/api/actions/attack?province=USA');
  expect(targets.status).toBe(200);
  expect(targets.data.targets).toEqual(expect.arrayContaining(['CAN', 'MEX']));
  expect(targets.data.targets).not.toContain('JPN');
  const unknownTargets = await request('GET', '/api/actions/attack?province=DOES_NOT_EXIST');
  expect(unknownTargets.status).toBe(404);
  expect(unknownTargets.data.error).toBeTruthy();
  expect((await request('GET', '/api/actions/attack')).status).toBe(400);
  const taken = await request('POST', '/api/join', { name: 'Other', country: 'USA' });
  expect(taken.status).toBe(409);
  for (let i = 0; i < 10; i++) {
    expect((await request('POST', '/api/actions/recruit', { provinceId: 'USA' })).status).toBe(200);
  }
  await request('POST', '/api/actions/end-turn');
  const beforeIllegalAttack = await request('GET', '/api/game');
  const distantAttack = await request('POST', '/api/actions/attack', { attackerProvinceId: 'USA', defenderProvinceId: 'JPN' });
  expect(distantAttack.status).toBe(400);
  expect(distantAttack.data.error).toMatch(/neighbor/i);
  const unownedAttack = await request('POST', '/api/actions/attack', { attackerProvinceId: 'CAN', defenderProvinceId: 'USA' });
  expect(unownedAttack.status).toBe(400);
  const invalidAttack = await request('POST', '/api/actions/attack', { attackerProvinceId: 'USA', defenderProvinceId: '__proto__' });
  expect(invalidAttack.status).toBe(400);
  expect((await request('GET', '/api/game')).data).toEqual(beforeIllegalAttack.data);
  const attack = await request('POST', '/api/actions/attack', { attackerProvinceId: 'USA', defenderProvinceId: 'CAN' });
  expect(attack.status).toBe(200);
  expect(attack.data.conquered).toBe(true);
  const conquered = await request('GET', '/api/game');
  expect(conquered.data.provinces.CAN.ownerId.split('|')[0]).toBe(joined.data.player.ownerId);
  const afterAttackTargets = await request('GET', '/api/actions/attack?province=USA');
  expect(afterAttackTargets.data.targets).not.toContain('CAN');
  const friendly = await request('POST', '/api/actions/attack', { attackerProvinceId: 'USA', defenderProvinceId: 'CAN' });
  expect(friendly.status).toBe(400);
  expect(friendly.data).toMatchObject({ error: 'Cannot attack friendly territory', attacker: 'USA', defender: 'CAN' });
});
