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
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' } }, response => {
      response.setEncoding('utf8');
      let text = '';
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => {
        try { resolve({ status: response.statusCode, data: JSON.parse(text) }); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

async function availablePort() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.on('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const port = listener.address().port;
      listener.close(() => resolve(port));
    });
  });
}

test('loading and saving a current-format game preserves unrelated owner and roster strings', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-roundtrip-'));
  const stateFile = path.join(directory, 'state.json');
  const owners = ['p_player', 'p_other|unit1:2,unit2:3', 'ai_region|infantry:0,unknown:4'];
  const provinces = Object.fromEntries(owners.map((ownerId, index) => [`T${index}`, {
    provinceId: `T${index}`, ownerId, troops: 2, neighbors: []
  }]));
  provinces.JPN = { provinceId: 'JPN', countryId: 'JPN', ownerId: null, troops: 0, playable: true, neighbors: [] };
  const state = { id: 'owner-roundtrip-game', revision: 1, economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 },
    provinces, players: [], units: [] };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  const port = await availablePort();
  let child;
  const start = () => spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  const waitUntilReady = async () => {
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try {
        const result = await request(port, 'GET', '/api/game');
        if (result.status === 200) return result.data;
      } catch (_) { /* wait for isolated server */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('test server did not start');
  };
  try {
    child = start();
    const loaded = await waitUntilReady();
    expect(owners.map((_, index) => loaded.provinces[`T${index}`].ownerId)).toEqual(owners);
    const joined = await request(port, 'POST', '/api/join', {
      name: 'Writer', country: 'JPN', gameId: loaded.id
    });
    expect(joined.status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    expect(owners.map((_, index) => saved.provinces[`T${index}`].ownerId)).toEqual(owners);
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
    child = start();
    const restored = await waitUntilReady();
    expect(owners.map((_, index) => restored.provinces[`T${index}`].ownerId)).toEqual(owners);
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
