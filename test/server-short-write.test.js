'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function request(port, method, route) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method }, res => {
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(text) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('server completes short writes without corrupting UTF-8 saves or hard links', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'server-short-write-'));
  const save = path.join(directory, 'state.json');
  const hardlink = path.join(directory, 'linked-state.json');
  const shim = path.join(directory, 'shim.js');
  const state = { turn: 3, day: 4, revision: 1, gameState: 'idle', players: [],
    provinces: { SWE: { provinceId: 'SWE', name: 'Sverige åäö', ownerId: 'owner|mystery:3', troops: 2, neighbors: [] } } };
  fs.writeFileSync(save, JSON.stringify(state));
  fs.linkSync(save, hardlink);
  fs.writeFileSync(shim, `
    const fs = require('fs');
    const open = fs.openSync;
    const write = fs.writeSync;
    const close = fs.closeSync;
    const saveFds = new Set();
    fs.openSync = function(file, flags, ...args) {
      const fd = open.call(this, file, flags, ...args);
      if (String(file) === process.env.GAME_STATE_FILE && flags === 'w') saveFds.add(fd);
      return fd;
    };
    fs.writeSync = function(fd, data, ...args) {
      if (!saveFds.has(fd)) return write.call(this, fd, data, ...args);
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
    const result = await request(port, 'POST', '/api/actions/end-turn');
    expect(result.status).toBe(200);
    const persisted = JSON.parse(fs.readFileSync(save, 'utf8'));
    expect(persisted).toMatchObject({ turn: 4, day: 5, revision: 2, gameState: 'combat', provinces: state.provinces });
    expect(JSON.parse(fs.readFileSync(hardlink, 'utf8'))).toEqual(persisted);
    expect(fs.statSync(save).ino).toBe(fs.statSync(hardlink).ino);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
