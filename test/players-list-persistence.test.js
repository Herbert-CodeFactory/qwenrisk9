'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function request(port, method, route, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' } }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text), text }); } catch (error) { reject(error); } });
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

async function start(port, save) {
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if ((await request(port, 'GET', '/api/players')).status === 200) return child; } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('test server did not start');
  } catch (error) {
    await stop(child);
    throw error;
  }
}

async function stop(child) {
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
  }
}

test('player listing reflects persisted participants before and after a join and restart', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'players-list-'));
  const save = path.join(directory, 'state.json');
  const port = await availablePort();
  const ownerStrings = ['p_player', 'p_other|unit1:2,unit2:3', 'ai_region|infantry:0,unknown:4'];
  const saved = { id: 'players-list-game', revision: 1,
    economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 },
    players: [{ name: 'Existing', country: 'SWE', gameId: 'players-list-game', ownerId: 'p_existing', sessionHash: 'private-test-hash' }],
    provinces: {
      SWE: { provinceId: 'SWE', ownerId: 'p_existing', troops: 2, neighbors: [] },
      JPN: { provinceId: 'JPN', ownerId: null, troops: 0, playable: true, neighbors: [] },
      T0: { provinceId: 'T0', ownerId: ownerStrings[0], troops: 2, neighbors: [] },
      T1: { provinceId: 'T1', ownerId: ownerStrings[1], troops: 2, neighbors: [] },
      T2: { provinceId: 'T2', ownerId: ownerStrings[2], troops: 2, neighbors: [] }
    } };
  fs.writeFileSync(save, JSON.stringify(saved));
  let child;
  try {
    child = await start(port, save);
    const existing = { name: 'Existing', country: 'SWE', ownerId: 'p_existing', sessionId: null };
    const first = await request(port, 'GET', '/api/players');
    expect(first.data.players).toEqual([existing]);
    expect(first.text).not.toContain('private-test-hash');
    const gameId = (await request(port, 'GET', '/api/game')).data.id;
    const joined = await request(port, 'POST', '/api/join', { name: 'New', country: 'JPN', gameId });
    expect(joined.status).toBe(200);
    const added = { name: 'New', country: 'JPN', ownerId: joined.data.player.ownerId, sessionId: null };
    expect((await request(port, 'GET', '/api/players')).data.players).toEqual([existing, added]);
    const savedAfterJoin = fs.readFileSync(save, 'utf8');
    const roundTripped = JSON.parse(savedAfterJoin);
    expect(ownerStrings.map((_, index) => roundTripped.provinces[`T${index}`].ownerId)).toEqual(ownerStrings);
    await stop(child);
    child = await start(port, save);
    const afterRestart = await request(port, 'GET', '/api/players');
    expect(afterRestart.data.players).toEqual([existing, added]);
    expect(afterRestart.text).not.toContain('private-test-hash');
    expect(afterRestart.text).not.toContain(joined.data.sessionId);
    expect(fs.readFileSync(save, 'utf8')).toBe(savedAfterJoin);
  } finally {
    await stop(child);
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
