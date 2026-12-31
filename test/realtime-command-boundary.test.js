'use strict';

const crypto = require('crypto');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

let child;
let directory;
let recoverySocket;
let port;

function requestAt(targetPort, method, route, payload, token) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const headers = body === undefined ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: '127.0.0.1', port: targetPort, path: route, method, headers }, response => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

function request(method, route, payload, token) {
  return requestAt(port, method, route, payload, token);
}

beforeAll(async () => {
  directory = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'realtime-command-boundary-'));
  recoverySocket = path.join(directory, 'admin.sock');
  port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const address = socket.address();
      socket.close(() => resolve(address.port));
    });
  });
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      GAME_STATE_FILE: path.join(directory, 'state.json'),
      ADMIN_RECOVERY_SOCKET: recoverySocket,
      ENABLE_GAME_LOOP: 'true'
    },
    stdio: 'ignore'
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error('test server exited before becoming ready');
    try {
      if ((await request('GET', '/api/game')).status === 200) return;
    } catch (_) {
      // The server is still starting.
    }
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
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

test('end-turn is absent and new game state has no turn-phase fields', async () => {
  const before = await request('GET', '/api/game');
  expect(before.status).toBe(200);
  const state = JSON.parse(before.text);
  expect(state).not.toHaveProperty('turn');
  expect(state).not.toHaveProperty('gameState');
  expect(state).not.toHaveProperty('day');

  const response = await request('POST', '/api/actions/end-turn', {});
  expect(response.status).toBe(404);
  expect(await request('GET', '/api/game')).toEqual(before);
});

test('legacy turn-based saves are rejected without being rewritten', async () => {
  const legacyDirectory = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'legacy-save-rejected-'));
  const save = path.join(legacyDirectory, 'state.json');
  const original = JSON.stringify({ id: 'legacy-game', turn: 4, day: 5, gameState: 'combat', players: [],
    provinces: { SWE: { provinceId: 'SWE', ownerId: null, troops: 0, playable: true, neighbors: [] } } });
  fs.writeFileSync(save, original);
  const legacyPort = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const selected = socket.address().port;
      socket.close(() => resolve(selected));
    });
  });
  const legacyChild = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(legacyPort), GAME_STATE_FILE: save
  }, stdio: 'ignore' });
  try {
    const result = await new Promise(resolve => {
      const timeout = setTimeout(() => resolve({ timedOut: true }), 5000);
      legacyChild.once('exit', (code, signal) => {
        clearTimeout(timeout);
        resolve({ code, signal });
      });
    });
    expect(result.timedOut).not.toBe(true);
    expect(result.code).not.toBe(0);
    expect(fs.readFileSync(save, 'utf8')).toBe(original);
  } finally {
    if (legacyChild.exitCode === null && legacyChild.signalCode === null) {
      const stopped = new Promise(resolve => legacyChild.once('exit', resolve));
      legacyChild.kill();
      await stopped;
    }
    fs.rmSync(legacyDirectory, { recursive: true, force: true });
  }
}, 15000);

test('current saves without a valid revision are rejected without being rewritten', async () => {
  const invalidDirectory = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'revisionless-save-rejected-'));
  const save = path.join(invalidDirectory, 'state.json');
  const original = JSON.stringify({ id: 'revisionless-game', players: [],
    provinces: { SWE: { provinceId: 'SWE', ownerId: null, troops: 0, playable: true, neighbors: [] } } });
  fs.writeFileSync(save, original);
  const invalidPort = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const selected = socket.address().port;
      socket.close(() => resolve(selected));
    });
  });
  const invalidChild = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(invalidPort), GAME_STATE_FILE: save
  }, stdio: 'ignore' });
  try {
    const result = await new Promise(resolve => {
      const timeout = setTimeout(() => resolve({ timedOut: true }), 5000);
      invalidChild.once('exit', (code, signal) => {
        clearTimeout(timeout);
        resolve({ code, signal });
      });
    });
    expect(result.timedOut).not.toBe(true);
    expect(result.code).not.toBe(0);
    expect(fs.readFileSync(save, 'utf8')).toBe(original);
  } finally {
    if (invalidChild.exitCode === null && invalidChild.signalCode === null) {
      const stopped = new Promise(resolve => invalidChild.once('exit', resolve));
      invalidChild.kill();
      await stopped;
    }
    fs.rmSync(invalidDirectory, { recursive: true, force: true });
  }
}, 15000);

test('legacy action routes and player-controlled loop controls are absent', async () => {
  expect(fs.existsSync(recoverySocket)).toBe(false);
  for (const route of [
    '/api/start-game',
    '/api/actions/recruit',
    '/api/actions/resource',
    '/api/actions/naval-spawn',
    '/api/actions/unit-deploy',
    '/api/actions/attack',
    '/api/game-loop/start',
    '/api/game-loop/stop'
  ]) {
    expect((await request('POST', route, {})).status).toBe(404);
  }
  expect((await request('GET', '/api/game-loop/status')).status).toBe(404);
  expect((await request('GET', '/api/actions/attack?province=AUT')).status).toBe(404);
});

test('a session bound to another game cannot restore or issue a command', async () => {
  const scopedDirectory = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'session-game-scope-'));
  const save = path.join(scopedDirectory, 'state.json');
  const token = 'session-for-another-game';
  const now = Date.now();
  fs.writeFileSync(save, JSON.stringify({
    id: 'game-current',
    revision: 0,
    economy: { day: 0, lastDayAt: now, dayLengthMs: 86400000 },
    players: [{
      name: 'Existing player', country: 'SWE', ownerId: 'p_existing', gameId: 'game-previous',
      sessionHash: crypto.createHash('sha256').update(token).digest('hex'),
      sessionExpiresAt: now + 60000, cash: 300
    }],
    units: [],
    provinces: { SWE: { provinceId: 'SWE', countryId: 'SWE', ownerId: 'p_existing', playable: true, neighbors: [] } }
  }));
  const scopedPort = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const selected = socket.address().port;
      socket.close(() => resolve(selected));
    });
  });
  const scopedChild = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(scopedPort), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false'
  }, stdio: ['ignore', 'ignore', 'pipe'] });
  let scopedErrors = '';
  scopedChild.stderr.setEncoding('utf8');
  scopedChild.stderr.on('data', chunk => { scopedErrors += chunk; });
  try {
    let ready = false;
    let lastStatus;
    for (let attempt = 0; attempt < 80; attempt++) {
      if (scopedChild.exitCode !== null) throw new Error(`game-scoped test server exited: ${scopedErrors}`);
      try {
        lastStatus = (await requestAt(scopedPort, 'GET', '/api/game')).status;
        if (lastStatus === 200) { ready = true; break; }
      } catch (_) { /* wait for isolated server */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error(`isolated game server not ready; status=${lastStatus}; stderr=${scopedErrors}`);
    const before = fs.readFileSync(save, 'utf8');
    expect((await requestAt(scopedPort, 'POST', '/api/session/restore', undefined, token)).status).toBe(401);
    expect((await requestAt(scopedPort, 'POST', '/api/units/recruit', { provinceId: 'SWE' }, token)).status).toBe(401);
    expect(fs.readFileSync(save, 'utf8')).toBe(before);
  } finally {
    if (scopedChild.exitCode === null && scopedChild.signalCode === null) {
      const stopped = new Promise(resolve => scopedChild.once('exit', resolve));
      scopedChild.kill();
      await stopped;
    }
    fs.rmSync(scopedDirectory, { recursive: true, force: true });
  }
}, 15000);
