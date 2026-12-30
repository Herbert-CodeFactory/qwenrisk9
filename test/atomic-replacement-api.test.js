'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const xattr = require('fs-xattr');
const { spawn } = require('child_process');

function request(port, method, route, payload, token) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const headers = body === undefined ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers }, response => {
      response.setEncoding('utf8');
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => { try { resolve({ status: response.statusCode, data: JSON.parse(body) }); } catch (error) { reject(error); } });
    });
    req.on('error', reject);
    req.end(body);
  });
}

test.each([
  ['partial', 'end-turn'], ['partial', 'join'], ['hardlink', 'end-turn'],
  ['missing-xattr', 'end-turn'], ['metadata-fail', 'end-turn'], ['metadata-discard', 'end-turn'],
  ['directory-sync', 'end-turn'], ['none', 'join']
])('save case %s during %s preserves the correct disk and memory boundary', async (mode, action) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-replacement-api-'));
  const save = path.join(directory, 'state.json');
  const shim = path.join(directory, 'injection.js');
  const marker = path.join(directory, 'token-marker');
  const original = JSON.stringify({ id: 'test-game', turn: 3, day: 4, revision: 1, gameState: 'idle', players: [],
    provinces: { SWE: { provinceId: 'SWE', name: 'Sverige', ownerId: 'owner', troops: 2, neighbors: [] },
      NOR: { provinceId: 'NOR', name: 'Norway', playable: true, ownerId: null, troops: 0, neighbors: [] } } });
  fs.writeFileSync(save, original);
  fs.chmodSync(save, 0o640);
  xattr.setSync(save, 'user.qwenrisk-api-test', Buffer.from([0, 1, 255]));
  const originalStat = fs.statSync(save);
  const hardlink = path.join(directory, 'linked.json');
  if (mode === 'hardlink') fs.linkSync(save, hardlink);
  fs.writeFileSync(shim, `
    const fs = require('fs');
    const crypto = require('crypto'), randomBytes = crypto.randomBytes;
    crypto.randomBytes = function(...args) {
      const value = randomBytes.apply(this, args);
      if (args[0] === 16 && Buffer.isBuffer(value)) fs.writeFileSync(process.env.TOKEN_MARKER, value.toString('hex'));
      return value;
    };
    const Module = require('module'), load = Module._load;
    Module._load = function(name, ...args) {
      if (process.env.INJECT_MODE === 'missing-xattr' && name === 'fs-xattr') throw new Error('injected missing xattr');
      if (name === 'fs-xattr' && ['metadata-fail', 'metadata-discard'].includes(process.env.INJECT_MODE)) {
        const xattr = load.call(this, name, ...args);
        xattr.setSync = () => { if (process.env.INJECT_MODE === 'metadata-fail') throw new Error('injected xattr failure'); };
        return xattr;
      }
      return load.call(this, name, ...args);
    };
    const open = fs.openSync, write = fs.writeSync, close = fs.closeSync, sync = fs.fsyncSync;
    const targets = new Set(), seen = new Set();
    fs.openSync = function(file, flags, ...args) {
      const fd = open.call(this, file, flags, ...args);
      if ((String(file) === process.env.GAME_STATE_FILE && flags === 'w') || (String(file).endsWith('/snapshot') && flags === 'wx')) targets.add(fd);
      return fd;
    };
    fs.writeSync = function(fd, buffer, offset, length, position) {
      if (process.env.INJECT_MODE !== 'partial' || !targets.has(fd)) return write.apply(this, arguments);
      if (seen.has(fd)) throw Object.assign(new Error('injected disk full'), { code: 'ENOSPC' });
      seen.add(fd); return write.call(this, fd, buffer, offset, Math.min(7, length), position);
    };
    fs.closeSync = function(fd) { targets.delete(fd); seen.delete(fd); return close.call(this, fd); };
    fs.fsyncSync = function(fd) {
      if (process.env.INJECT_MODE === 'directory-sync' && fs.fstatSync(fd).isDirectory()) throw new Error('injected directory sync failure');
      return sync.call(this, fd);
    };
  `);
  const port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const selected = socket.address().port; socket.close(() => resolve(selected)); });
  });
  const child = spawn(process.execPath, ['-r', shim, 'server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false', INJECT_MODE: mode, TOKEN_MARKER: marker
  }, stdio: 'ignore' });
  try {
    let before;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { const result = await request(port, 'GET', '/api/game'); if (result.status === 200) { before = result.data; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(before).toBeDefined();
    const response = action === 'join'
      ? await request(port, 'POST', '/api/join', { name: 'Test commander', country: 'NOR' })
      : await request(port, 'POST', '/api/actions/end-turn');
    if (mode === 'none') {
      expect(response.status).toBe(200);
      const issuedToken = fs.readFileSync(marker, 'utf8');
      expect(issuedToken).toBe(response.data.sessionId);
      expect((await request(port, 'POST', '/api/actions/recruit', { provinceId: 'NOR' }, issuedToken)).status).toBe(200);
      expect(JSON.parse(fs.readFileSync(save, 'utf8')).players).toHaveLength(1);
    } else if (mode === 'directory-sync') {
      expect(response.status).toBe(500);
      expect(response.data).toEqual({ error: 'Internal server error' });
      const saved = JSON.parse(fs.readFileSync(save, 'utf8'));
      expect(saved).toMatchObject({ turn: 4, day: 5, revision: 2, gameState: 'combat' });
      delete saved.researchQueue;
      delete saved.researchedTechnologies;
      expect((await request(port, 'GET', '/api/game')).data).toEqual(saved);
    } else {
      expect(response.status).toBe(500);
      expect(response.data).toEqual({ error: 'Internal server error' });
      expect(fs.readFileSync(save, 'utf8')).toBe(original);
      expect((await request(port, 'GET', '/api/game')).data).toEqual(before);
      if (action === 'join') {
        const issuedToken = fs.readFileSync(marker, 'utf8');
        expect((await request(port, 'POST', '/api/actions/recruit', { provinceId: 'SWE' }, issuedToken)).status).toBe(401);
        expect((await request(port, 'GET', '/api/game')).data).toEqual(before);
      }
      if (mode === 'hardlink') {
        expect(fs.readFileSync(hardlink, 'utf8')).toBe(original);
        expect(fs.statSync(save).ino).toBe(fs.statSync(hardlink).ino);
      }
    }
    expect(xattr.getSync(save, 'user.qwenrisk-api-test')).toEqual(Buffer.from([0, 1, 255]));
    const actualStat = fs.statSync(save);
    expect([actualStat.uid, actualStat.gid, actualStat.mode & 0o7777])
      .toEqual([originalStat.uid, originalStat.gid, originalStat.mode & 0o7777]);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
