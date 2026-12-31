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
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fossrisk-country-'));
  port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const available = socket.address().port;
      socket.close(() => resolve(available));
    });
  });
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: path.join(dir, 'state.json'), ENABLE_GAME_LOOP: 'false' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('test server exited');
    try { if ((await request('GET', '/api/game')).status === 200) return; } catch (_) { /* Wait for the isolated process. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('test server did not start');
}, 15000);

afterAll(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
  }
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

test('joins require the current game and a playable country', async () => {
  const initial = await request('GET', '/api/game');
  expect(initial.data.provinces.USA.playable).toBe(true);
  expect(initial.data.provinces.MCO.playable).toBe(false);
  for (const country of ['CYP', 'MLT', 'VAT', 'SWE_1']) {
    expect((await request('POST', '/api/join', { name: 'Test', country, gameId: initial.data.id })).status).toBe(400);
  }
  for (const code of ['CYP', 'MLT', 'VAT']) {
    expect(initial.data.provinces[code].ownerId).toBe(`ai_${code}`);
    expect(initial.data.aiOpponents).toContainEqual({ id: `ai_${code}`, homeProvince: code });
  }
  expect((await request('POST', '/api/join', { name: 'Test', country: 'MCO', gameId: initial.data.id })).status).toBe(400);
  expect((await request('POST', '/api/join', { name: 'Test', country: 'DOES_NOT_EXIST', gameId: initial.data.id })).status).toBe(400);

  const savedBefore = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
  for (const [gameId, status] of [['old-game', 409], ['', 400], [null, 400], [{}, 400]]) {
    expect((await request('POST', '/api/join', { name: 'Test', country: 'USA', gameId })).status).toBe(status);
    expect((await request('GET', '/api/game')).data).toEqual(initial.data);
    expect(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).toBe(savedBefore);
  }
  const joined = await request('POST', '/api/join', { name: 'Test', country: 'USA', gameId: initial.data.id });
  expect(joined.status).toBe(200);
  expect(joined.data.gameId).toBe(initial.data.id);
  expect(joined.data.player.gameId).toBe(initial.data.id);
  expect(joined.data.sessionId).toBeTruthy();
  const state = (await request('GET', '/api/game')).data;
  expect(state.provinces.USA.ownerId.split('|')[0]).toBe(joined.data.player.ownerId);
  expect((await request('POST', '/api/session/restore', {}, joined.data.sessionId)).data)
    .toMatchObject({ gameId: initial.data.id, country: 'USA', ownerId: joined.data.player.ownerId });
  expect((await request('POST', '/api/units/recruit', {})).status).toBe(401);
  expect((await request('POST', '/api/units/recruit', {}, joined.data.sessionId)).status).toBe(400);
});
