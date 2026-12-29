'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');

function request(options, method, route, body, token) {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ ...options, method, path: route, headers }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (_) { resolve({ status: res.statusCode, data: text }); } });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('a private administrator socket restores an existing player without public claiming', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recovery-test-'));
  const save = path.join(dir, 'state.json');
  const socketPath = path.join(dir, 'admin.sock');
  const marker = path.join(dir, 'inject-response-failure');
  const shim = path.join(dir, 'inject.js');
  fs.writeFileSync(shim, `
    const fs = require('fs');
    const response = require(process.cwd() + '/node_modules/express/lib/response');
    const json = response.json;
    response.json = function(body) {
      if (this.req.path === '/recover' && body && body.sessionId && fs.existsSync(${JSON.stringify(marker)})) {
        fs.unlinkSync(${JSON.stringify(marker)}); throw new Error('injected response failure');
      }
      return json.call(this, body);
    };
  `);
  fs.writeFileSync(save, JSON.stringify({ id: 'existing-game', gameState: 'idle', turn: 1, day: 1, revision: 1,
    economy: { lastDayAt: Date.now(), day: 0 }, units: [],
    players: [{ name: 'Existing', country: 'SWE', ownerId: 'legacy-owner', cash: 1, infantryInitialized: true },
      { name: 'Other', country: 'CAN', ownerId: 'p_legacy-owner', cash: 1, infantryInitialized: true },
      { name: 'Base one', country: 'D1', ownerId: 'base|one', cash: 1, infantryInitialized: true },
      { name: 'Base two', country: 'D2', ownerId: 'base|two', cash: 1, infantryInitialized: true },
      { name: 'Ambiguous one', country: 'A', ownerId: 'duplicate', cash: 1, infantryInitialized: true },
      { name: 'Ambiguous two', country: 'B', ownerId: 'duplicate', cash: 1, infantryInitialized: true }],
    provinces: { SWE: { provinceId: 'SWE', ownerId: 'legacy-owner', troops: 2, neighbors: [] },
      CAN: { provinceId: 'CAN', ownerId: 'p_legacy-owner', troops: 2, neighbors: [] } } }));
  const port = await new Promise((resolve, reject) => {
    const socket = net.createServer(); socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const p = socket.address().port; socket.close(() => resolve(p)); });
  });
  let child = spawn(process.execPath, ['--require', shim, 'server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save,
    ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000', ADMIN_RECOVERY_SOCKET: socketPath
  }, stdio: 'ignore' });
  const publicServer = { hostname: '127.0.0.1', port };
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if (fs.existsSync(socketPath) && (await request(publicServer, 'GET', '/api/game')).status === 200) { ready = true; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(ready).toBe(true);
    expect(fs.statSync(socketPath).mode & 0o777).toBe(0o600);
    const before = (await request(publicServer, 'GET', '/api/game')).data;
    expect((await request(publicServer, 'POST', '/api/admin/recover', { ownerId: 'legacy-owner' })).status).toBe(404);
    expect((await request(publicServer, 'POST', '/api/units/recruit', { provinceId: 'SWE' })).status).toBe(401);
    const missing = await request({ socketPath }, 'POST', '/recover', { ownerId: 'not-a-player' });
    expect(missing.status).toBe(404);
    expect((await request({ socketPath }, 'POST', '/recover', { ownerId: 'duplicate' })).status).toBe(404);
    expect((await request({ socketPath }, 'POST', '/recover', { ownerId: 'base|one' })).status).toBe(404);
    expect((await request({ socketPath }, 'POST', '/recover', { ownerId: {} })).status).toBe(400);
    expect((await request(publicServer, 'GET', '/api/game')).data).toEqual(before);
    const bytes = fs.readFileSync(save, 'utf8');
    const link = path.join(dir, 'hardlink.json');
    fs.linkSync(save, link);
    const blocked = await request({ socketPath }, 'POST', '/recover', { ownerId: 'legacy-owner' });
    expect(blocked.status).toBe(500);
    expect(blocked.data).not.toHaveProperty('sessionId');
    expect((await request(publicServer, 'GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(save, 'utf8')).toBe(bytes);
    expect(fs.readFileSync(link, 'utf8')).toBe(bytes);
    fs.unlinkSync(link);
    const recovered = await request({ socketPath }, 'POST', '/recover', { ownerId: 'legacy-owner' });
    expect(recovered.status).toBe(200);
    expect(recovered.data.sessionId).toMatch(/^[a-f0-9]{32}$/);
    const publicGame = (await request(publicServer, 'GET', '/api/game')).data;
    expect(publicGame.players[0]).not.toHaveProperty('sessionHash');
    expect(publicGame.players[0].ownerId).toBe('legacy-owner');
    expect((await request(publicServer, 'POST', '/api/session/restore', {}, 'incorrect-token')).status).toBe(401);
    const restored = await request(publicServer, 'POST', '/api/session/restore', {}, recovered.data.sessionId);
    expect(restored).toEqual({ status: 200, data: { gameId: 'existing-game', country: 'SWE', ownerId: 'legacy-owner' } });
    fs.writeFileSync(marker, 'inject');
    const responseFailure = await request({ socketPath }, 'POST', '/recover', { ownerId: 'legacy-owner' });
    expect(responseFailure.status).toBe(500);
    expect(responseFailure.data).not.toHaveProperty('sessionId');
    expect(JSON.parse(fs.readFileSync(save, 'utf8')).players[0].sessionHash).not.toBe(crypto.createHash('sha256').update(recovered.data.sessionId).digest('hex'));
    expect((await request(publicServer, 'POST', '/api/session/restore', {}, recovered.data.sessionId)).status).toBe(401);
    const rotated = await request({ socketPath }, 'POST', '/recover', { ownerId: 'legacy-owner' });
    expect(rotated.status).toBe(200);
    expect(rotated.data.sessionId).not.toBe(recovered.data.sessionId);
    expect((await request(publicServer, 'POST', '/api/units/recruit', { provinceId: 'SWE' }, recovered.data.sessionId)).status).toBe(401);
    expect((await request(publicServer, 'POST', '/api/actions/recruit', { provinceId: 'SWE' }, recovered.data.sessionId)).status).toBe(401);
    expect((await request(publicServer, 'POST', '/api/actions/recruit', { provinceId: 'CAN' }, rotated.data.sessionId)).status).toBe(403);
    const result = await request(publicServer, 'POST', '/api/units/recruit', { provinceId: 'SWE' }, rotated.data.sessionId);
    expect(result.status).toBe(200);
    expect(result.data.unit.ownerId).toBe('legacy-owner');
    expect(JSON.parse(fs.readFileSync(save, 'utf8')).players[0].sessionHash).toBe(crypto.createHash('sha256').update(rotated.data.sessionId).digest('hex'));
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
    fs.unlinkSync(socketPath);
    child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save,
      ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000', ADMIN_RECOVERY_SOCKET: socketPath
    }, stdio: 'ignore' });
    let restarted = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if (fs.existsSync(socketPath) && (await request(publicServer, 'GET', '/api/game')).status === 200) { restarted = true; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(restarted).toBe(true);
    expect((await request(publicServer, 'POST', '/api/units/recruit', { provinceId: 'SWE' }, recovered.data.sessionId)).status).toBe(401);
    expect(await request(publicServer, 'POST', '/api/session/restore', {}, rotated.data.sessionId)).toEqual({
      status: 200, data: { gameId: 'existing-game', country: 'SWE', ownerId: 'legacy-owner' }
    });
    expect((await request(publicServer, 'POST', '/api/actions/recruit', { provinceId: 'CAN' }, rotated.data.sessionId)).status).toBe(403);
    expect((await request(publicServer, 'POST', '/api/actions/recruit', { provinceId: 'SWE' }, rotated.data.sessionId)).status).toBe(200);
    expect((await request(publicServer, 'POST', '/api/actions/recruit', { provinceId: 'SWE' }, recovered.data.sessionId)).status).toBe(401);
    const afterRestart = await request(publicServer, 'POST', '/api/units/recruit', { provinceId: 'SWE' }, rotated.data.sessionId);
    expect(afterRestart.status).toBe(400);
    expect(afterRestart.data).toEqual({ error: 'Insufficient funds' });
  } finally {
    if (child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 15000);

test.each(['shared-directory', 'oversized-socket', 'injected-bind-failure'])('%s recovery configuration fails before modifying an existing save', async mode => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recovery-config-test-'));
  const unsafe = path.join(dir, 'shared');
  fs.mkdirSync(unsafe, { mode: mode === 'shared-directory' ? 0o777 : 0o700 });
  if (mode === 'shared-directory') fs.chmodSync(unsafe, 0o777);
  const socketPath = path.join(unsafe, mode === 'oversized-socket' ? 's'.repeat(150) : 'admin.sock');
  const shim = path.join(dir, 'bind-injection.js');
  fs.writeFileSync(shim, `
    const net = require('net');
    const listen = net.Server.prototype.listen;
    net.Server.prototype.listen = function(...args) {
      if (process.env.INJECT_BIND_FAILURE === '1' && args[0] === process.env.ADMIN_RECOVERY_SOCKET) {
        process.nextTick(() => this.emit('error', Object.assign(new Error('injected bind error'), { code: 'EADDRINUSE' })));
        return this;
      }
      return listen.apply(this, args);
    };
  `);
  const save = path.join(dir, 'state.json');
  const original = JSON.stringify({ id: 'existing-game', gameState: 'idle', turn: 1, day: 1, revision: 1,
    economy: { lastDayAt: Date.now() - 600000, day: 0, dayLengthMs: 300000 }, units: [],
    players: [{ name: 'Existing', country: 'SWE', ownerId: 'legacy-owner', cash: 1, infantryInitialized: true }],
    provinces: { SWE: { provinceId: 'SWE', ownerId: 'legacy-owner', troops: 2, neighbors: [] } } });
  fs.writeFileSync(save, original);
  const child = spawn(process.execPath, ['--require', shim, 'server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: '0', GAME_STATE_FILE: save,
    ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000', ADMIN_RECOVERY_SOCKET: socketPath,
    INJECT_BIND_FAILURE: mode === 'injected-bind-failure' ? '1' : '0'
  }, stdio: 'ignore' });
  try {
    const exit = await new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
    expect(exit.code).not.toBe(0);
    expect(fs.readFileSync(save, 'utf8')).toBe(original);
    expect(fs.existsSync(socketPath)).toBe(false);
    expect(fs.readdirSync(unsafe)).toEqual([]);
  } finally {
    if (child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
