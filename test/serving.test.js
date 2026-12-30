const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

let child, dir, port;

function request(route, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: route, headers }, res => {
      res.setEncoding('utf8');
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
  });
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fossrisk-serving-'));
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
    try { await request('/'); return; } catch (_) { await new Promise(resolve => setTimeout(resolve, 100)); }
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

test('serves the active country-map page and its required files', async () => {
  const page = await request('/');
  expect(page.status).toBe(200);
  expect(page.body).toContain('<title>FossRisk - World Conquest Strategy Game</title>');
  expect(page.body).toBe(fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8'));
  for (const route of ['/public/js/map-viewport.js', '/public/js/map-geometry.js', '/assets/world-basemap-8857.json']) {
    expect((await request(route)).status).toBe(200);
  }
});

test('does not expose source, saved games, or git files through static hosting', async () => {
  for (const route of ['/server.js', '/game-state.json', '/country-game-state.json', '/.git/config']) {
    expect((await request(route)).status).toBe(404);
  }
});

test('only an exact game, revision and clock match skips the snapshot', async () => {
  const {id,revision,economy} = JSON.parse((await request('/api/game')).body);
  const poll = version => request('/api/game',{'X-Game-Version':version});
  expect(await poll(`${id}:${revision}:${economy.dayLengthMs}`)).toEqual({status:204,body:''});
  for (const version of [`other:${revision}:${economy.dayLengthMs}`,`${id}:-1:${economy.dayLengthMs}`,`${id}:${revision}:1`]) {
    expect(JSON.parse((await poll(version)).body).id).toBe(id);
  }
});

test('map API returns the country catalog with its existing map fields', async () => {
  const game = JSON.parse((await request('/api/game')).body);
  const response = await request('/api/map');
  expect(response.status).toBe(200);
  const provinces = JSON.parse(response.body);
  expect(Array.isArray(provinces)).toBe(true);
  expect(provinces).toHaveLength(Object.keys(game.provinces).length);
  const usa = provinces.find(province => province.provinceId === 'USA');
  expect(usa.countryId).toBe('USA');
  expect(usa.neighbors).toEqual(['USA_r16cd', 'USA_r16n', 'USA_r24br', 'USAaa']);
  expect(usa.neighbors).not.toContain('CAN');
  expect(usa).toHaveProperty('vertices');
  expect(usa).toHaveProperty('capital');
});

const external = Object.values(os.networkInterfaces()).flat().find(address => address && address.family === 'IPv4' && !address.internal);
(external ? test : test.skip)('configured loopback host does not listen on an external IPv4 address', async () => {
  const connected = await new Promise(resolve => {
    const socket = net.createConnection({ host: external.address, port });
    socket.setTimeout(1000);
    socket.on('connect', () => { socket.destroy(); resolve(true); });
    socket.on('error', () => resolve(false));
    socket.on('timeout', () => { socket.destroy(); resolve(false); });
  });
  expect(connected).toBe(false);
});
