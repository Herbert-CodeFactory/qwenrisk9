'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const xattr = require('fs-xattr');

function request(port, method, route, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' } }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(text) }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('server completes short writes without corrupting UTF-8 saves', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'server-short-write-'));
  const save = path.join(directory, 'state.json');
  const marker = path.join(directory, 'write-count');
  const shim = path.join(directory, 'shim.js');
  const state = { id: 'short-write-game', revision: 1, players: [], units: [],
    economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 },
    provinces: {
      SWE: { provinceId: 'SWE', name: 'Sverige åäö', ownerId: 'owner|mystery:3', troops: 2, neighbors: [] },
      USA: { provinceId: 'USA', playable: true, ownerId: null, troops: 0, neighbors: [] }
    } };
  fs.writeFileSync(save, JSON.stringify(state));
  xattr.setSync(save, 'user.fossrisk-test', Buffer.from([0, 1, 255]));

  fs.writeFileSync(shim, `
    const fs = require('fs');
    const open = fs.openSync;
    const write = fs.writeSync;
    const close = fs.closeSync;
    const saveFds = new Set();
    fs.openSync = function(file, flags, ...args) {
      const fd = open.call(this, file, flags, ...args);
      if (String(file).endsWith('/snapshot') && flags === 'wx') saveFds.add(fd);
      return fd;
    };
    fs.writeSync = function(fd, data, ...args) {
      if (!saveFds.has(fd)) return write.call(this, fd, data, ...args);
      fs.appendFileSync(${JSON.stringify(marker)}, 'x');
      if (typeof data === 'string') {
        const bytes = Buffer.from(data, 'utf8');
        return write.call(this, fd, bytes, 0, Math.min(7, bytes.length), null);
      }
      return write.call(this, fd, data, args[0], Math.min(7, args[1]), args[2]);
    };
    fs.closeSync = function(fd) { saveFds.delete(fd); return close.call(this, fd); };
  `);
  const port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const p = socket.address().port; socket.close(() => resolve(p)); });
  });
  const child = spawn(process.execPath, ['-r', shim, 'server.js'], { cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false' }, stdio: 'ignore' });
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if ((await request(port, 'GET', '/api/game')).status === 200) { ready = true; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error('test server did not start');
    const result = await request(port, 'POST', '/api/join', {
      name: 'Short write test', country: 'USA', gameId: 'short-write-game'
    });
    expect(result.status).toBe(200);
    const persisted = JSON.parse(fs.readFileSync(save, 'utf8'));
    expect(persisted).toMatchObject({ id: 'short-write-game', provinces: { SWE: state.provinces.SWE } });
    expect(persisted.revision).toBeGreaterThan(state.revision);
    expect(persisted.players.map(player => player.country)).toEqual(['USA']);
    expect(xattr.getSync(save, 'user.fossrisk-test')).toEqual(Buffer.from([0, 1, 255]));
    expect(fs.readFileSync(marker, 'utf8').length).toBeGreaterThan(1);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
