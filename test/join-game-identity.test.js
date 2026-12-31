'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

function request(port, method, route, body, token) {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method,
      headers }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (error) { reject(error); } });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('join requires the current game ID before registering each player', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'join-game-id-'));
  const save = path.join(dir, 'state.json');
  const marker = path.join(dir, 'registrations');
  const shim = path.join(dir, 'registration-shim.js');
  const state = { id: 'existing-game', revision: 1,
    economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 }, players: [], provinces: {
    JPN: { provinceId: 'JPN', ownerId: null, troops: 0, playable: true, neighbors: [] },
    USA: { provinceId: 'USA', ownerId: null, troops: 0, playable: true, neighbors: [] },
    FRA: { provinceId: 'FRA', ownerId: null, troops: 0, playable: true, neighbors: [] }
  } };
  fs.writeFileSync(save, JSON.stringify(state));
  fs.writeFileSync(shim, `const crypto = require('crypto'); const uuid = crypto.randomUUID; crypto.randomUUID = (...args) => { require('fs').appendFileSync(${JSON.stringify(marker)}, 'registered\\n'); return uuid(...args); };`);
  const probe = spawnSync(process.execPath, ['-r', shim, '-e', "require('crypto').randomUUID()"], { encoding: 'utf8' });
  expect(probe.status).toBe(0);
  expect(fs.readFileSync(marker, 'utf8')).toBe('registered\n');
  const port = await new Promise((resolve, reject) => {
    const listener = net.createServer(); listener.on('error', reject);
    listener.listen(0, '127.0.0.1', () => { const p = listener.address().port; listener.close(() => resolve(p)); });
  });
  const start = () => spawn(process.execPath, ['-r', shim, 'server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false'
  }, stdio: 'ignore' });
  let child = start();
  try {
    let before;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { const result = await request(port, 'GET', '/api/game'); if (result.status === 200) { before = result.data; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(before.id).toBe('existing-game');
    const savedBefore = fs.readFileSync(save, 'utf8');
    const registrations = fs.readFileSync(marker, 'utf8');
    for (const [gameId, status] of [[undefined, 400], ['old-game', 409], ['', 400], [null, 400], [{}, 400]]) {
      expect((await request(port, 'POST', '/api/join', { name: 'Tester', country: 'JPN', gameId })).status).toBe(status);
      expect((await request(port, 'GET', '/api/game')).data).toEqual(before);
      expect(fs.readFileSync(save, 'utf8')).toBe(savedBefore);
      expect(fs.readFileSync(marker, 'utf8')).toBe(registrations);
    }
    const joined = await request(port, 'POST', '/api/join', { name: 'Tester', country: 'JPN', gameId: before.id });
    expect(joined.status).toBe(200);
    expect(joined.data.gameId).toBe(before.id);
    expect(joined.data.player.gameId).toBe(before.id);
    expect(joined.data.player).not.toHaveProperty('sessionToken');
    expect(fs.readFileSync(marker, 'utf8').length).toBeGreaterThan(registrations.length);
    const savedAfterJoin = fs.readFileSync(save, 'utf8');
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
    child = start();
    let restored;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited on restart');
      try { const result = await request(port, 'GET', '/api/game'); if (result.status === 200) { restored = result.data; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(restored.id).toBe(before.id);
    expect(restored.players.map(player => player.country)).toEqual(['JPN']);
    expect(restored.provinces.JPN.ownerId).toBe(joined.data.player.ownerId);
    expect(restored.players[0].gameId).toBe(restored.id);
    expect(fs.readFileSync(save, 'utf8')).toBe(savedAfterJoin);
    expect((await request(port, 'POST', '/api/join', { name: 'Stale', country: 'FRA', gameId: 'old-game' })).status).toBe(409);
    expect(fs.readFileSync(save, 'utf8')).toBe(savedAfterJoin);

    const mismatchedState = JSON.parse(savedAfterJoin);
    mismatchedState.players[0].gameId = 'other-game';
    fs.writeFileSync(save, JSON.stringify(mismatchedState));
    const mismatchedSave = fs.readFileSync(save, 'utf8');
    const stoppedAgain = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stoppedAgain;
    child = start();
    let mismatchServerReady = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited on mismatched-game restart');
      try {
        if ((await request(port, 'GET', '/api/game')).status === 200) { mismatchServerReady = true; break; }
      } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(mismatchServerReady).toBe(true);
    expect((await request(port, 'POST', '/api/session/restore', {}, joined.data.sessionId)).status).toBe(401);
    expect(fs.readFileSync(save, 'utf8')).toBe(mismatchedSave);
  } finally {
    if (child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
