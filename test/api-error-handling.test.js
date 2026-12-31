'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function request(port, method, route, body, token, raw = false) {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method,
      headers }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, contentType: res.headers['content-type'], text }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : raw ? body : JSON.stringify(body));
  });
}

async function availablePort() {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const port = socket.address().port; socket.close(() => resolve(port)); });
  });
}

test.each(['development', 'production'])('API errors are structured and non-mutating in %s mode', async nodeEnv => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'api-error-'));
  const save = path.join(directory, 'state.json');
  const shim = path.join(directory, 'inject.js');
  const marker = path.join(directory, 'injected');
  const port = await availablePort();
  fs.writeFileSync(shim, `require(process.cwd() + '/src/world-operations').recruitInfantry = () => { require('fs').writeFileSync(${JSON.stringify(marker)}, 'called'); throw new Error('injected-private-detail'); };\n`);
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
    const game = JSON.parse((await request(port, 'GET', '/api/game')).text);
    const joined = await request(port, 'POST', '/api/join', { name: 'API error test', country: 'USA', gameId: game.id });
    expect(joined.status).toBe(200);
    const sessionToken = JSON.parse(joined.text).sessionId;
    const before = (await request(port, 'GET', '/api/game')).text;
    const original = fs.readFileSync(save, 'utf8');
    for (const [route, routeToken] of [
      ['/api/join', undefined],
      ['/api/units/recruit', sessionToken],
      ['/api/units/move', sessionToken],
      ['/api/units/attack', sessionToken],
      ['/api/cities/upgrade', sessionToken],
      ['/api/actions/research', sessionToken]
    ]) {
      const malformed = await request(port, 'POST', route, '{"broken":', routeToken, true);
      expect(malformed.status).toBe(400);
      expect(malformed.contentType).toMatch(/^application\/json/);
      expect(JSON.parse(malformed.text)).toEqual({ error: 'Invalid JSON body' });
      expect((await request(port, 'GET', '/api/game')).text).toBe(before);
      expect(fs.readFileSync(save, 'utf8')).toBe(original);
    }
    const oversized = await request(port, 'POST', '/api/units/recruit', { data: 'x'.repeat(110000) }, sessionToken);
    expect(oversized.status).toBe(413);
    expect(oversized.contentType).toMatch(/^application\/json/);
    expect(JSON.parse(oversized.text)).toEqual({ error: 'JSON body too large' });
    expect((await request(port, 'GET', '/api/game')).text).toBe(before);
    expect(fs.readFileSync(save, 'utf8')).toBe(original);
    for (const route of ['/api/units/recruit', '/API/units/recruit']) {
      const result = await request(port, 'POST', route, { provinceId: 'USA' }, sessionToken);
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
