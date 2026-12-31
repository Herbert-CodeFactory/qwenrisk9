'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function request(port, route) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: route }, response => {
      response.setEncoding('utf8');
      let text = '';
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => {
        try { resolve({ status: response.statusCode, data: JSON.parse(text) }); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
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

test('a day-length change settles and persists elapsed world time from a current-format save', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'day-length-persistence-'));
  const stateFile = path.join(directory, 'state.json');
  const port = await availablePort();
  const startedAt = Date.now();
  const state = {
    id: 'day-length-game',
    revision: 1,
    economy: { lastDayAt: startedAt - 650000, day: 0, dayLengthMs: 300000 },
    provinces: { SWE: { provinceId: 'SWE', countryId: 'SWE', ownerId: 'p_owner', troops: 2, neighbors: [] } },
    players: [{ name: 'Existing', country: 'SWE', ownerId: 'p_owner', gameId: 'day-length-game',
      infantryInitialized: true, cash: 1 }],
    units: []
  };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: stateFile,
      ECONOMY_DAY_MS: '600000' },
    stdio: 'ignore'
  });
  try {
    let game;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try {
        const response = await request(port, '/api/game');
        if (response.status === 200) { game = response.data; break; }
      } catch (_) { /* wait for isolated server */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!game) throw new Error('test server did not start');
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    expect(game.economy.dayLengthMs).toBe(600000);
    expect(saved.economy.dayLengthMs).toBe(600000);
    expect(saved.economy.day).toBeGreaterThan(0);
    expect(saved.players[0].cash).toBeGreaterThan(state.players[0].cash);
    expect(saved.revision).toBeGreaterThan(state.revision);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
