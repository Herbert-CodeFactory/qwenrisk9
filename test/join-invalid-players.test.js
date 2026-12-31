'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

function request(port, method, route, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' } }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (_) { resolve({ status: res.statusCode, data: text }); } });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

async function availablePort() {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const port = socket.address().port; socket.close(() => resolve(port)); });
  });
}

test.each([undefined, null, {}, 'invalid'])('join fails without registering a ghost player when in-memory players is %j', async players => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'join-invalid-players-'));
  const save = path.join(directory, 'state.json');
  const marker = path.join(directory, 'registrations');
  const mutationMarker = path.join(directory, 'mutation');
  const shim = path.join(directory, 'observe-registration.js');
  const port = await availablePort();
  const state = { id: 'invalid-players-game', revision: 1, players: [], units: [],
    economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 }, provinces: {
    JPN: { provinceId: 'JPN', ownerId: null, troops: 0, playable: true, neighbors: [] }
  } };
  fs.writeFileSync(save, JSON.stringify(state));
  fs.writeFileSync(shim, `const crypto = require('crypto'); const original = crypto.randomUUID; crypto.randomUUID = (...args) => { require('fs').appendFileSync(${JSON.stringify(marker)}, 'registration\\n'); return original(...args); };\n
    if (process.env.INJECT_INVALID_PLAYERS === '1') {
      setImmediate(() => { global.gameStateObj.players = ${JSON.stringify(players)}; require('fs').writeFileSync(${JSON.stringify(mutationMarker)}, 'done'); });
    }
  `);
  const probe = spawnSync(process.execPath, ['--require', shim, '-e', "require('crypto').randomUUID()"], { encoding: 'utf8' });
  expect(probe.status).toBe(0);
  expect(fs.readFileSync(marker, 'utf8')).toBe('registration\n');
  const child = spawn(process.execPath, ['--require', shim, 'server.js'], { cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false', INJECT_INVALID_PLAYERS: '1' }, stdio: 'ignore' });
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if ((await request(port, 'GET', '/api/players')).status === 200) { ready = true; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error('test server did not start');
    expect(fs.readFileSync(mutationMarker, 'utf8')).toBe('done');
    const before = (await request(port, 'GET', '/api/players')).data;
    const mapBefore = (await request(port, 'GET', '/api/map')).data;
    const savedBefore = fs.readFileSync(save, 'utf8');
    const registrationsBefore = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : '';
    const result = await request(port, 'POST', '/api/join', {
      name: 'Tester', country: 'JPN', gameId: 'invalid-players-game'
    });
    expect(fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : '').toBe(registrationsBefore);
    expect((await request(port, 'GET', '/api/players')).data).toEqual(before);
    expect(result.status).toBe(500);
    expect(result.data).toEqual({ error: 'Invalid player list in game state' });
    expect((await request(port, 'GET', '/api/map')).data).toEqual(mapBefore);
    expect(fs.readFileSync(save, 'utf8')).toBe(savedBefore);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
