'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function availablePort() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const port = listener.address().port;
      listener.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function request(port, route) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: route }, response => {
      response.resume();
      response.once('end', () => resolve(response.statusCode));
    });
    req.once('error', reject);
  });
}

test('server starts exactly one GameLoopManager on the authoritative world callback', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'game-loop-runtime-'));
  const stateFile = path.join(directory, 'state.json');
  const marker = path.join(directory, 'loop.json');
  const shim = path.join(directory, 'instrument.js');
  const port = await availablePort();
  const now = Date.now();
  fs.writeFileSync(stateFile, JSON.stringify({
    id: 'game-loop-runtime-test',
    revision: 1,
    economy: { lastDayAt: now, day: 0, dayLengthMs: 1000 },
    provinces: { SWE: { provinceId: 'SWE', countryId: 'SWE', ownerId: 'p_owner', troops: 2, neighbors: [] } },
    players: [{ name: 'Existing', country: 'SWE', ownerId: 'p_owner', gameId: 'game-loop-runtime-test',
      infantryInitialized: true, cash: 1000 }],
    units: []
  }));
  fs.writeFileSync(shim, `
    const fs = require('fs');
    const path = require('path');
    const Module = require('module');
    const marker = process.env.GAME_LOOP_MARKER;
    let timerRegistrations = 0;
    const nativeSetInterval = global.setInterval;
    global.setInterval = (callback, delay, ...args) => {
      timerRegistrations += 1;
      const handle = nativeSetInterval(callback, delay, ...args);
      const previous = fs.existsSync(marker) ? JSON.parse(fs.readFileSync(marker, 'utf8')) : {};
      fs.writeFileSync(marker, JSON.stringify({ ...previous, timerRegistrations }));
      return handle;
    };
    const nativeLoad = Module._load;
    Module._load = function(request, parent, isMain) {
      const resolved = parent && request.startsWith('.') ? path.resolve(path.dirname(parent.filename), request) : '';
      if (resolved === path.join(process.cwd(), 'src/game-loop.js')) {
        const Manager = nativeLoad.call(this, request, parent, isMain);
        return class InstrumentedGameLoopManager extends Manager {
          constructor(options) {
            fs.writeFileSync(marker, JSON.stringify({
              intervalMs: options.intervalMs,
              hasOnTick: typeof options.onTick === 'function',
              hasEpochClock: typeof options.clock === 'function'
            }));
            super(options);
          }
        };
      }
      return nativeLoad.call(this, request, parent, isMain);
    };
  `);
  const child = spawn(process.execPath, ['--require', shim, 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: stateFile,
      GAME_LOOP_MARKER: marker, ECONOMY_DAY_MS: '1000' },
    stdio: 'ignore'
  });

  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) throw new Error(`server exited with ${child.exitCode}`);
      try {
        if (await request(port, '/api/game') === 200) { ready = true; break; }
      } catch (_) { /* wait for the isolated server */ }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    expect(ready).toBe(true);
    expect(fs.existsSync(marker)).toBe(true);
    const observed = JSON.parse(fs.readFileSync(marker, 'utf8'));
    expect(observed).toEqual({
      intervalMs: 1000,
      hasOnTick: true,
      hasEpochClock: true,
      timerRegistrations: 1
    });
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
