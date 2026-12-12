const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const port = 39487;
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
  dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'qwenrisk-test-'));
  const state = { turn: 0, day: 1, gameState: 'idle', players: [], aiOpponents: [], provinces: {
    a: { provinceId: 'a', countryId: 'us', ownerId: 'p1', troops: 3, x: 10, y: 10, vertices: [[0,0],[20,0],[0,20]], neighbors: ['b'] },
    b: { provinceId: 'b', countryId: 'ca', ownerId: 'p2', troops: 1, x: 30, y: 10, vertices: [[20,0],[40,0],[20,20]], neighbors: ['a'] }
  }};
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state));
  child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), GAME_STATE_FILE: path.join(dir, 'state.json') }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await request('GET', '/api/game'); return; } catch (_) { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error('test server did not start');
}, 10000);
afterAll(() => { if (child) child.kill(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
test('recruitment persists and turn zero advances', async () => {
  const recruit = await request('POST', '/api/actions/recruit', { provinceId: 'a' });
  expect(recruit.status).toBe(200);
  expect(recruit.data.troops).toBe(4);
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'))).provinces.a.troops).toBe(4);
  const turn = await request('POST', '/api/actions/end-turn', {});
  expect(turn.status).toBe(200);
  expect(turn.data.newTurn).toBe(1);
});
test('attack request reaches combat handler', async () => {
  const result = await request('POST', '/api/actions/attack', { attackerProvinceId: 'a', defenderProvinceId: 'b' });
  expect(result.status).toBe(200);
  expect(result.data).not.toHaveProperty('error');
});
