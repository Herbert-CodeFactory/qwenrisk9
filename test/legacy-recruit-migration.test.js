'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const xattr = require('fs-xattr');
const { spawn } = require('child_process');

function request(options, method, route, body, token) {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ ...options, method, path: route, headers }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (error) { reject(error); } });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

async function availablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); });
  });
}

test('legacy player can recover and recruit without a startup rewrite, then restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'task16-legacy-'));
  const save = path.join(dir, 'state.json');
  const socketPath = path.join(dir, 'admin.sock');
  const original = JSON.stringify({ gameState: 'idle', turn: 1, day: 1, revision: 1,
    players: [{ name: 'Existing', country: 'SWE', ownerId: 'legacy-owner', custom: 'preserve' }],
    provinces: { SWE: { provinceId: 'SWE', ownerId: 'legacy-owner|mystery:3,infantry:0|research:1', troops: 2, neighbors: [], custom: 'keep' } } });
  fs.writeFileSync(save, original);
  fs.chmodSync(save, 0o640);
  xattr.setSync(save, 'user.fossrisk-legacy-test', Buffer.from([0, 1, 255]));
  const savedStat = fs.statSync(save);
  const expectMetadata = () => {
    expect(xattr.getSync(save, 'user.fossrisk-legacy-test')).toEqual(Buffer.from([0, 1, 255]));
    const stat = fs.statSync(save);
    expect([stat.uid, stat.gid, stat.mode & 0o7777]).toEqual([savedStat.uid, savedStat.gid, savedStat.mode & 0o7777]);
  };
  const port = await availablePort();
  const publicServer = { hostname: '127.0.0.1', port };
  let child;
  async function start() {
    child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save,
      ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000', ADMIN_RECOVERY_SOCKET: socketPath
    }, stdio: 'ignore' });
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if (fs.existsSync(socketPath) && (await request(publicServer, 'GET', '/api/game')).status === 200) return; } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('test server did not start');
  }
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
  }
  try {
    await start();
    expect(fs.readFileSync(save, 'utf8')).toBe(original);
    expectMetadata();
    const before = (await request(publicServer, 'GET', '/api/game')).data;
    expect(typeof before.id).toBe('string');
    expect(before.id).toBeTruthy();
    expect(before.players[0].cash).toBe(1);
    expect(before.units).toHaveLength(1);
    expect(before.provinces.SWE.ownerId).toBe('legacy-owner|mystery:3,infantry:0|research:1');
    const recovered = await request({ socketPath }, 'POST', '/recover', { ownerId: 'legacy-owner' });
    expect(recovered.status).toBe(200);
    expectMetadata();
    const recruited = await request(publicServer, 'POST', '/api/units/recruit', { provinceId: 'SWE', requestId: 'legacy-order' }, recovered.data.sessionId);
    expect(recruited.status).toBe(200);
    expectMetadata();
    const after = (await request(publicServer, 'GET', '/api/game')).data;
    expect(after.players[0]).toMatchObject({ cash: 0, custom: 'preserve' });
    expect(after.units).toHaveLength(1);
    expect(after.recruitQueue).toEqual([recruited.data.unit]);
    expect(after.provinces.SWE).toMatchObject({ ownerId: 'legacy-owner|mystery:3,infantry:0|research:1', troops: 2, custom: 'keep' });
    const persistedIds = after.units.map(unit => unit.id).sort();
    await stop();
    fs.unlinkSync(socketPath);
    await start();
    expectMetadata();
    const restarted = (await request(publicServer, 'GET', '/api/game')).data;
    expect(restarted.id).toBe(before.id);
    expect(restarted.units.map(unit => unit.id).sort()).toEqual(persistedIds);
    expect(restarted.players[0]).toMatchObject({ cash: 0, custom: 'preserve' });
    expect(restarted.provinces.SWE.ownerId).toBe('legacy-owner|mystery:3,infantry:0|research:1');
    const replay = await request(publicServer, 'POST', '/api/units/recruit', { provinceId: 'SWE', requestId: 'legacy-order' }, recovered.data.sessionId);
    expect(replay.status).toBe(200);
    expectMetadata();
    expect(replay.data.unit.id).toBe(recruited.data.unit.id);
    const final = (await request(publicServer, 'GET', '/api/game')).data;
    expect(final.units).toHaveLength(1);
    expect(final.recruitQueue).toEqual(after.recruitQueue);
    expect(final.players[0].cash).toBe(0);
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 15000);

test('changing a previously persisted day length still saves accrued income', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'task16-speed-'));
  const save = path.join(dir, 'state.json');
  fs.writeFileSync(save, JSON.stringify({ id: 'existing-game', gameState: 'idle', turn: 1, day: 1, revision: 1, units: [],
    economy: { lastDayAt: Date.now() - 650000, day: 0, dayLengthMs: 300000 },
    players: [{ name: 'Existing', country: 'SWE', ownerId: 'legacy-owner', cash: 1, infantryInitialized: true }],
    provinces: { SWE: { provinceId: 'SWE', ownerId: 'legacy-owner', troops: 2, neighbors: [] } } }));
  const port = await availablePort();
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save,
    ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000'
  }, stdio: 'ignore' });
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if ((await request({ hostname: '127.0.0.1', port }, 'GET', '/api/game')).status === 200) { ready = true; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(ready).toBe(true);
    const saved = JSON.parse(fs.readFileSync(save, 'utf8'));
    expect(saved.players[0].cash).toBe(3);
    expect(saved.economy).toMatchObject({ day: 2, dayLengthMs: 600000 });
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
