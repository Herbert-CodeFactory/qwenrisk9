const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

let child, dir, port;

function request(method, route, payload) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fossrisk-ui-'));
  port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const available = socket.address().port;
      socket.close(() => resolve(available));
    });
  });
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: path.join(dir, 'state.json'), ENABLE_GAME_LOOP: 'false' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('test server exited');
    try { if ((await request('GET', '/api/game')).status === 200) return; } catch (_) { /* Wait for the isolated process. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('test server did not start');
}, 15000);

afterAll(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
  }
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

test('serves the command screen and required country assets', async () => {
  const page = await request('GET', '/');
  expect(page.status).toBe(200);
  expect(page.text).toContain('id="startScreen"');
  for (const route of ['/public/css/command-ui.css', '/public/js/tech-groups.js', '/public/js/infantry-model.js', '/public/js/unit-markers.js', '/public/js/unit-capabilities.js', '/public/js/unit-routing.js', '/assets/natural-earth-50m-countries.geojson', '/assets/world-basemap-8857.json']) {
    expect((await request('GET', route)).status).toBe(200);
  }
});

test('registers a selected available country in disposable state', async () => {
  const gameId = JSON.parse((await request('GET', '/api/game')).text).id;
  const joined = await request('POST', '/api/join', { name: 'Commander', country: 'SWE', gameId });
  expect(joined.status).toBe(200);
  const game = JSON.parse((await request('GET', '/api/game')).text);
  expect(game.players.some(player => player.country === 'SWE')).toBe(true);
  expect(game.provinces.SWE.ownerId).toBeTruthy();
});

test('does not serve the obsolete phase-one page that calls removed mutation routes', async () => {
  expect((await request('GET', '/verify-phase1.html')).status).toBe(404);
});
