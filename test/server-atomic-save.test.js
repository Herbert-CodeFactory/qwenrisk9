'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function request(port, method, route, body, token) {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (error) { reject(error); } });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test.each(['write-failure', 'hard-link', 'directory-failure'])('server handles save failure at %s', async mode => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-server-save-'));
  const save = path.join(directory, 'state.json');
  const linked = path.join(directory, 'linked.json');
  const shim = path.join(directory, 'inject.js');
  const marker = path.join(directory, 'session-token');
  const original = JSON.stringify({ id: 'atomic-save-game', revision: 1, players: [], units: [],
    economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 },
    provinces: { SWE: { provinceId: 'SWE', ownerId: 'owner', troops: 2, neighbors: [] },
      JPN: { provinceId: 'JPN', ownerId: null, troops: 0, neighbors: [], playable: true } } });
  fs.writeFileSync(save, original);
  if (mode === 'hard-link') fs.linkSync(save, linked);
  fs.writeFileSync(shim, `
    const fs = require('fs');
    const crypto = require('crypto'), randomBytes = crypto.randomBytes;
    crypto.randomBytes = function(...args) { const result = randomBytes.apply(this, args); if (args[0] === 16 && Buffer.isBuffer(result)) fs.writeFileSync(${JSON.stringify(marker)}, result.toString('hex')); return result; };
    const open = fs.openSync, write = fs.writeSync, close = fs.closeSync, sync = fs.fsyncSync;
    fs.fsyncSync = function(fd) { if (process.env.INJECT_DIRECTORY === '1' && fs.fstatSync(fd).isDirectory()) throw Object.assign(new Error('directory sync failure'), { code: 'EIO' }); return sync.call(this, fd); };
    const tracked = new Set(); let calls = 0;
    fs.openSync = function(file, flags, ...rest) {
      const fd = open.call(this, file, flags, ...rest);
      if (process.env.INJECT_FAILURE === '1' && (String(file) === process.env.GAME_STATE_FILE || String(file).endsWith('/snapshot')) && (flags === 'w' || flags === 'wx')) tracked.add(fd);
      return fd;
    };
    fs.writeSync = function(fd, buffer, ...args) {
      if (!tracked.has(fd)) return write.call(this, fd, buffer, ...args);
      if (++calls > 1) throw Object.assign(new Error('injected disk full'), { code: 'ENOSPC' });
      return write.call(this, fd, buffer, args[0], Math.min(7, args[1]), args[2]);
    };
    fs.closeSync = function(fd) { tracked.delete(fd); return close.call(this, fd); };
  `);
  const port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const p = socket.address().port; socket.close(() => resolve(p)); });
  });
  const child = spawn(process.execPath, ['--require', shim, 'server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false',
    INJECT_FAILURE: mode === 'write-failure' ? '1' : '0', INJECT_DIRECTORY: mode === 'directory-failure' ? '1' : '0'
  }, stdio: 'ignore' });
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if ((await request(port, 'GET', '/api/game')).status === 200) { ready = true; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error('test server did not start');
    const before = (await request(port, 'GET', '/api/game')).data;
    const result = await request(port, 'POST', '/api/join', {
      name: 'Persistence test', country: 'JPN', gameId: 'atomic-save-game'
    });
    expect(result.status).toBe(500);
    if (mode === 'directory-failure') {
      const after = (await request(port, 'GET', '/api/game')).data;
      expect(after).toMatchObject({ id: 'atomic-save-game', players: [{ country: 'JPN' }] });
      expect(after.revision).toBeGreaterThan(before.revision);
      const persisted = JSON.parse(fs.readFileSync(save, 'utf8'));
      delete persisted.researchQueue;
      delete persisted.researchedTechnologies;
      persisted.players = persisted.players.map((player, index) => {
        const visible = { ...player, daily: after.players[index].daily };
        delete visible.sessionHash;
        delete visible.sessionExpiresAt;
        delete visible.startingGarrisonsInitialized;
        return visible;
      });
      expect(persisted).toEqual(after);
      return;
    }
    expect(fs.readFileSync(save, 'utf8')).toBe(original);
    expect((await request(port, 'GET', '/api/game')).data).toEqual(before);
    if (mode === 'hard-link') {
      expect(fs.readFileSync(linked, 'utf8')).toBe(original);
      expect(fs.statSync(save).ino).toBe(fs.statSync(linked).ino);
    }
    const join = await request(port, 'POST', '/api/join', { name: 'Tester', country: 'JPN', gameId: 'atomic-save-game' });
    expect(join.status).toBe(500);
    const orphanToken = fs.readFileSync(marker, 'utf8');
    const orphanSession = await request(port, 'POST', '/api/session/restore', {}, orphanToken);
    expect(orphanSession.status).toBe(401);
    expect((await request(port, 'GET', '/api/game')).data).toEqual(before);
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
