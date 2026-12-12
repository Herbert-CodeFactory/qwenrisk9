const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { createCountryWorld } = require('../src/map/country-world');

function availablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function request(port, method, route, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers: { 'Content-Type': 'application/json' } }, res => {
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (error) { reject(error); } });
    });
    req.on('error', reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

test('loading and saving preserve the existing owner and unit serialization', async () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'qwenrisk-owner-'));
  const file = path.join(dir, 'state.json');
  const provinces = createCountryWorld();
  provinces.CAN.ownerId = 'p_alice|INFANTRY:2,artillery:3';
  provinces.MEX.ownerId = 'p_bob|INFANTRY:1,INFANTRY:2';
  provinces.FRA.ownerId = '';
  provinces.DEU.ownerId = 42;
  const state = { id: 'TEST', turn: 0, day: 1, gameState: 'setup', provinces, players: [], aiOpponents: [], settings: { spawnRate: 1, maxTroopsPerDay: 5, combatModifier: 0.8 } };
  fs.writeFileSync(file, JSON.stringify(state));
  let child;
  try {
    const port = await availablePort();
    child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), GAME_STATE_FILE: file }, stdio: 'ignore' });
    let loaded;
    for (let i = 0; i < 80; i++) {
      try { loaded = await request(port, 'GET', '/api/game'); break; } catch (_) { await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    expect(loaded).toBeDefined();
    expect(loaded.data.provinces.CAN.ownerId).toBe('p_alice|infantry:2,artillery:3');
    expect(loaded.data.provinces.MEX.ownerId).toBe('p_bob|infantry:2');
    expect(loaded.data.provinces.FRA.ownerId).toBe('');
    expect(loaded.data.provinces.DEU.ownerId).toBe(42);
    expect(loaded.data.provinces.USA.ownerId).toBeNull();
    const joined = await request(port, 'POST', '/api/join', { name: 'Test', country: 'USA' });
    expect(joined.status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(saved.provinces.CAN.ownerId).toBe('p_alice|infantry:2,artillery:3');
    expect(saved.provinces.MEX.ownerId).toBe('p_bob|infantry:2');
    expect(saved.provinces.FRA.ownerId).toBe('');
    expect(saved.provinces.DEU.ownerId).toBe(42);
    expect(saved.provinces.USA.ownerId.split('|')[0]).toBe(joined.data.player.ownerId);
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill();
      await new Promise(resolve => child.once('exit', resolve));
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
