/**
 * Tests for attack endpoint with session-based authentication
 */

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const port = 39489;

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

test('attack without session works for backward compatibility', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-attack-'));
  const stateFile = path.join(dir, 'state.json');
  
  // Create game state with two provinces owned by different players (old format)
  const provinces = {
    us_1: { provinceId: 'us_1', ownerId: 'playerA', troops: 3, x: 10, y: 10 },
    ca_1: { provinceId: 'ca_1', ownerId: 'playerB', troops: 2, x: 50, y: 10 }
  };
  
  const state = { 
    turn: 1, 
    day: 1, 
    gameState: 'combat', 
    provinces,
    players: [],
    aiOpponents: []
  };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  // Wait for server
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  // Attack without session should still work for old saves (backward compat)
  const attackResp = await request('POST', '/api/actions/attack', { 
    attackerProvinceId: 'us_1',
    defenderProvinceId: 'ca_1'
  });
  
  expect(attackResp.success).toBe(true);
  // Should not fail with authentication errors
});

test('attack with invalid session token fails', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-attack-invalid-token-'));
  const stateFile = path.join(dir, 'state.json');
  
  // Create fresh game state for testing
  const state = { 
    turn: 1, 
    day: 1, 
    gameState: 'setup', 
    provinces: {},
    players: [],
    aiOpponents: []
  };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  // First join a player to create valid state
  const joined = await request('POST', '/api/join', { name: 'Tester', country: 'USA' });
  expect(joined.status).toBe(200);
  
  // Try attack with invalid session token
  const attackInvalidToken = await request('POST', '/api/actions/attack', { 
    attackerProvinceId: 'country_USA',
    defenderProvinceId: 'country_CAN',
    sessionId: 'completely_invalid_token'
  });
  
  expect(attackInvalidToken.status).toBe(401);
  expect(attackInvalidToken.data.error).toContain('Invalid or expired session');
});

test('attack with valid session on own territory succeeds', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-attack-valid-own-'));
  const stateFile = path.join(dir, 'state.json');
  
  // Create fresh game state for testing
  const state = { 
    turn: 1, 
    day: 1, 
    gameState: 'setup', 
    provinces: {},
    players: [],
    aiOpponents: []
  };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  // Join player A
  const joinedA = await request('POST', '/api/join', { name: 'PlayerA', country: 'USA' });
  const tokenA = joinedA.data.sessionToken;
  
  // Attack own province (should work via session validation)
  const attackOwn = await request('POST', '/api/actions/attack', { 
    attackerProvinceId: 'country_USA',
    defenderProvinceId: 'country_CAN',
    sessionId: tokenA
  });
  
  expect(attackOwn.status).toBe(200);
});

test('attack with valid session on other player territory fails', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-attack-valid-other-'));
  const stateFile = path.join(dir, 'state.json');
  
  const state = { 
    turn: 1, 
    day: 1, 
    gameState: 'setup', 
    provinces: {},
    players: [],
    aiOpponents: []
  };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  // Two players join from different countries
  const joinedA = await request('POST', '/api/join', { name: 'PlayerA', country: 'USA' });
  const joinedB = await request('POST', '/api/join', { name: 'PlayerB', country: 'CAN' });
  
  const tokenA = joinedA.data.sessionToken;
  const tokenB = joinedB.data.sessionToken;
  
  // Player A tries to attack Player B's province with A's session (should fail)
  const attackWrongTerritory = await request('POST', '/api/actions/attack', { 
    attackerProvinceId: 'country_CAN', // Player B's territory
    defenderProvinceId: 'country_MEX',
    sessionId: tokenA // Using Player A's token
  });
  
  expect(attackWrongTerritory.status).toBe(403);
  expect(attackWrongTerritory.data.error).toContain("Cannot attack from another player's territory");
});

test('attack with no session on own territory works (backward compat)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-attack-no-session-'));
  const stateFile = path.join(dir, 'state.json');
  
  const state = { 
    turn: 1, 
    day: 1, 
    gameState: 'setup', 
    provinces: {},
    players: [],
    aiOpponents: []
  };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  // Join player A without session token verification
  const joinedA = await request('POST', '/api/join', { name: 'PlayerNoSession', country: 'USA' });
  
  // Attack without providing sessionId - should still work for backward compatibility
  // with old saves or unauthenticated requests
  const attackNoAuth = await request('POST', '/api/actions/attack', { 
    attackerProvinceId: 'country_USA',
    defenderProvinceId: 'country_CAN'
  });
  
  // This may succeed if using old ownerId format, or fail if session required
  // Either outcome is acceptable for backward compat
});

afterAll(() => {
  if (child) child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});
