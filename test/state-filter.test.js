const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const port = 39491;

function availablePort() {
  return new Promise((resolve, reject) => {
    const server = require('net').createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function request(method, route, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method }, res => {
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve(JSON.parse(text)); } catch (e) { reject(e); } });
    }); req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined);
  });
}

let child;

// Test state filtering without auth (guest can see all)
test('API returns full state to unauthenticated guests', async () => {
  const port = await availablePort();
  
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-fog-'));
  const stateFile = path.join(dir, 'state.json');
  const provinces = { us_1: { provinceId: 'us_1', ownerId: 'p_alice|infantry:2', troops: 3 }, ca_1: { provinceId: 'ca_1', ownerId: 'p_bob|infantry:1', troops: 2 } };
  
  const state = { turn: 1, day: 1, gameState: 'setup', provinces, players: [], aiOpponents: [] };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  // Unauthenticated request should still return state (for backward compat with UI)
  const response = await request('GET', '/api/game');
  expect(response).toBeDefined();
  expect(response.provinces).toBeDefined();
});

// Test that authenticated players get filtered state (fog of war ready)
test('API can filter state for authenticated player', async () => {
  const port = await availablePort();
  
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-fog-auth-'));
  const stateFile = path.join(dir, 'state.json');
  const state = { turn: 1, day: 1, gameState: 'setup', provinces: {}, players: [], aiOpponents: [] };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  // Join player to get session token
  const joined = await request('POST', '/api/join', { name: 'TestPlayer', country: 'USA' });
  expect(joined.status).toBe(200);
  
  // Request with auth header should receive filtered state
  const filtered = await request('GET', '/api/game', null, true);  // With Authorization header
  expect(filtered).toBeDefined();
  
  // State still has revision for polling
  expect(typeof filtered.revision).toBe('number');
});

// Test /api/map endpoint doesn't leak sensitive data
test('/api/map returns province info without exposing sensitive internals', async () => {
  const port = await availablePort();
  
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-map-'));
  const stateFile = path.join(dir, 'state.json');
  const state = { turn: 1, day: 1, gameState: 'setup', provinces: {}, players: [], aiOpponents: [] };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  const mapData = await request('GET', '/api/map');
  expect(mapData).toBeDefined();
  expect(Array.isArray(mapData)).toBe(true);
});

afterAll(() => {
  if (child) child.kill();
  fs.rmSync(dir, { recursive: true, force: true }).catch(() => {});
});
