'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

let child;
let directory;
let port;

function request(method, route) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method }, response => {
      response.setEncoding('utf8');
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        try { resolve({ status: response.statusCode, data: JSON.parse(body) }); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('request preserves UTF-8 characters split across response chunks', async () => {
  const city = 'Székesfehérvár';
  const payload = Buffer.from(JSON.stringify({ city }), 'utf8');
  const splitAt = payload.indexOf(Buffer.from('é')) + 1;
  const server = http.createServer((_, response) => {
    response.write(payload.subarray(0, splitAt));
    setTimeout(() => response.end(payload.subarray(splitAt)), 10);
  });
  port = await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
  try {
    expect(await request('GET', '/')).toEqual({ status: 200, data: { city } });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

async function start(failProbe, initialState) {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'end-turn-api-'));
  if (initialState) fs.writeFileSync(path.join(directory, 'state.json'), JSON.stringify(initialState));
  const shim = path.join(directory, 'fs-shim.js');
  fs.writeFileSync(shim, `
    const fs = require('fs');
    const open = fs.openSync;
    fs.openSync = function(file, ...args) {
      if (String(file) === '/tmp/qwenrisk-endturn-healthcheck.json') {
        throw Object.assign(new Error('fixed path forbidden by test'), { code: 'EACCES' });
      }
      return open.call(this, file, ...args);
    };
    const mkdtemp = fs.mkdtempSync;
    fs.mkdtempSync = function(prefix, ...args) {
      if (String(prefix).includes('.qwenrisk-health-')) {
        fs.writeFileSync(process.env.PROBE_TEST_MARKER, String(prefix));
        if (process.env.FAIL_PROBE === '1') {
          throw Object.assign(new Error('injected probe failure'), { code: 'ENOSPC' });
        }
      }
      return mkdtemp.call(this, prefix, ...args);
    };
  `);
  port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const available = socket.address().port;
      socket.close(() => resolve(available));
    });
  });
  child = spawn(process.execPath, ['-r', shim, 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port),
      GAME_STATE_FILE: path.join(directory, 'state.json'), ENABLE_GAME_LOOP: 'false',
      PROBE_TEST_MARKER: path.join(directory, 'probe-marker'), FAIL_PROBE: failProbe ? '1' : '0' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('test server exited');
    try { if ((await request('GET', '/api/game')).status === 200) return; } catch (_) { /* wait */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('test server did not start');
}

afterEach(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
  }
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
  child = undefined;
  directory = undefined;
});

test('end turn uses the destination filesystem, not the forbidden fixed probe', async () => {
  await start(false);
  const before = (await request('GET', '/api/game')).data;
  const result = await request('POST', '/api/actions/end-turn');
  expect(result.status).toBe(200);
  expect(fs.readFileSync(path.join(directory, 'probe-marker'), 'utf8')).toBe(path.join(directory, '.qwenrisk-health-'));
  expect(result.data).toMatchObject({ newTurn: before.turn + 1, newDay: before.day + 1, phase: 'combat' });
  const saved = JSON.parse(fs.readFileSync(path.join(directory, 'state.json'), 'utf8'));
  expect(saved).toMatchObject({ turn: before.turn + 1, day: before.day + 1, gameState: 'combat' });
  expect(fs.readdirSync(directory).filter(name => name.startsWith('.qwenrisk-health-'))).toEqual([]);
}, 15000);

test.each([
  [{ turn: '3', day: 1 }, 'string turn'],
  [{ turn: -1, day: 1 }, 'negative turn'],
  [{ turn: 1.5, day: 1 }, 'fractional turn'],
  [{ turn: Number.MAX_SAFE_INTEGER, day: 1 }, 'overflow turn'],
  [{ turn: 1, day: null }, 'null day'],
  [{ turn: 1, day: Number.MAX_SAFE_INTEGER }, 'overflow day']
])('end turn rejects invalid persisted counters: %s (%s)', async (counters) => {
  await start(false, { ...counters, gameState: 'idle', players: [], provinces: {} });
  const file = path.join(directory, 'state.json');
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(file, 'utf8');
  const result = await request('POST', '/api/actions/end-turn');
  expect(result.status).toBe(400);
  expect(result.data).toEqual({ error: 'Invalid turn or day in game state' });
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(file, 'utf8')).toBe(savedBefore);
  expect(fs.existsSync(path.join(directory, 'probe-marker'))).toBe(false);
}, 15000);

test('failed destination probe rejects end turn without mutating state or save', async () => {
  await start(true);
  const before = (await request('GET', '/api/game')).data;
  const file = path.join(directory, 'state.json');
  const savedBefore = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const result = await request('POST', '/api/actions/end-turn');
  expect(result.status).toBe(503);
  expect(fs.readFileSync(path.join(directory, 'probe-marker'), 'utf8')).toBe(path.join(directory, '.qwenrisk-health-'));
  const after = (await request('GET', '/api/game')).data;
  expect(after).toEqual(before);
  expect(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null).toBe(savedBefore);
  expect(fs.readdirSync(directory).filter(name => name.startsWith('.qwenrisk-health-'))).toEqual([]);
}, 15000);
