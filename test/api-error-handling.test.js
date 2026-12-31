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
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' } }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, contentType: res.headers['content-type'], text }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

async function availablePort() {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const port = socket.address().port; socket.close(() => resolve(port)); });
  });
}

test.each(['development', 'production'])('unexpected API errors are sanitized JSON in %s mode', async nodeEnv => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'api-error-'));
  const save = path.join(directory, 'state.json');
  const shim = path.join(directory, 'inject.js');
  const marker = path.join(directory, 'injected');
  const port = await availablePort();
  const state = { gameState: 'combat', turn: 1, day: 1, revision: 1, players: [], settings: {}, provinces: {
    SWE: { provinceId: 'SWE', ownerId: 'one', troops: 2, neighbors: [] }
  } };
  const original = JSON.stringify(state);
  fs.writeFileSync(save, original);
  fs.writeFileSync(shim, `require(process.cwd() + '/src/game-engine').getProvinceResearchLevel = () => { require('fs').writeFileSync(${JSON.stringify(marker)}, 'called'); throw new Error('injected-private-detail'); };\n`);
  const child = spawn(process.execPath, ['--require', shim, 'server.js'], { cwd: path.join(__dirname, '..'),
    env: { ...process.env, NODE_ENV: nodeEnv, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false' }, stdio: 'ignore' });
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if ((await request(port, 'GET', '/api/game')).status === 200) { ready = true; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error('test server did not start');
    const before = (await request(port, 'GET', '/api/game')).text;
    for (const route of ['/api/actions/resource', '/API/actions/resource']) {
      const result = await request(port, 'POST', route, { provinceId: 'SWE' });
      expect(fs.readFileSync(marker, 'utf8')).toBe('called');
      expect(result.status).toBe(500);
      expect(result.contentType).toMatch(/^application\/json/);
      expect(JSON.parse(result.text)).toEqual({ error: 'Internal server error' });
      expect(result.text).not.toContain('injected-private-detail');
    }
    expect((await request(port, 'GET', '/api/game')).text).toBe(before);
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
