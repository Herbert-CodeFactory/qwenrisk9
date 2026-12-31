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

test.each(['array', 'invalid-object', 'invalid-null', 'invalid-string'])('public game state does not expose player credentials from %s', async shape => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'public-player-privacy-'));
  const save = path.join(directory, 'state.json');
  const port = await availablePort();
  const state = { gameState: 'idle', turn: 1, day: 1, revision: 1, units: [],
    economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 }, players: [{
    name: 'Existing', country: 'SWE', ownerId: 'p_existing', custom: 'keep',
    cash: 1, infantryInitialized: true,
    sessionHash: 'test-hash-secret', sessionExpiresAt: 123456, sessionToken: 'test-session-token',
    sessionId: 'test-session-id', token: 'test-token'
  }], provinces: {
    SWE: { provinceId: 'SWE', ownerId: 'p_existing', troops: 2, neighbors: [] }
  } };
  if (shape === 'invalid-object') state.players = { sessionToken: 'test-session-token' };
  if (shape === 'invalid-null') state.players = null;
  if (shape === 'invalid-string') state.players = 'invalid';
  const original = JSON.stringify(state);
  fs.writeFileSync(save, original);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false' }, stdio: ['ignore', 'ignore', 'pipe'] });
  let errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  try {
    if (shape !== 'array') {
      for (let i = 0; i < 30 && child.exitCode === null && child.signalCode === null; i++) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      expect(child.exitCode).not.toBeNull();
      expect(child.exitCode).not.toBe(0);
      expect(errors).toContain('Saved game has invalid player list');
      for (const secret of ['test-hash-secret', 'test-session-token', 'test-session-id', 'test-token']) expect(errors).not.toContain(secret);
      expect(fs.readFileSync(save, 'utf8')).toBe(original);
      return;
    }
    let game;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { game = await request(port, 'GET', '/api/game'); if (game.status) break; } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!game) throw new Error('test server did not start');
    expect(game.status).toBe(200);
    const stockpile = { manpower: 0, supplies: 0, fuel: 0, components: 0, research: 0, electronics: 0 };
    expect(game.data.players).toEqual([{ name: 'Existing', country: 'SWE', ownerId: 'p_existing', custom: 'keep',
      cash: 1, infantryInitialized: true, stockpile, daily: { ...stockpile, cash: 1 } }]);
    for (const secret of ['test-hash-secret', 'test-session-token', 'test-session-id', 'test-token']) expect(game.text).not.toContain(secret);
    expect(fs.readFileSync(save, 'utf8')).toBe(original);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
