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

test('loading existing save preserves owner formats exactly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-owner-'));
  const file = path.join(dir, 'state.json');
  
  // Test backward compatibility: old save format with arbitrary ownerId strings
  const provinces = createCountryWorld();
  provinces.CAN.ownerId = 'p_alice|INFANTRY:2,artillery:3';  // Old serialized format
  provinces.MEX.ownerId = 'p_bob|INFANTRY:1,INFANTRY:2';    // Another old format
  provinces.FRA.ownerId = '';                                 // Unowned
  provinces.DEU.ownerId = 42;                                 // Numeric (invalid but preserved)
  
  const state = { id: 'TEST', turn: 0, day: 1, gameState: 'setup', provinces, players: [], aiOpponents: [] };
  fs.writeFileSync(file, JSON.stringify(state));
  
  let child;
  try {
    const port = await availablePort();
    child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), GAME_STATE_FILE: file }, stdio: 'ignore' });
    
    let loaded;
    for (let i = 0; i < 80; i++) {
      try { loaded = await request(port, 'GET', '/api/game'); break; } catch (_) { await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    
    // Old save format is preserved exactly as-is (backward compatibility)
    expect(loaded).toBeDefined();
    expect(loaded.data.provinces.CAN.ownerId).toBe('p_alice|INFANTRY:2,artillery:3');
    expect(loaded.data.provinces.MEX.ownerId).toBe('p_bob|INFANTRY:1,INFANTRY:2');
    expect(loaded.data.provinces.FRA.ownerId).toBe('');
    expect(loaded.data.provinces.DEU.ownerId).toBe(42);
    expect(loaded.data.provinces.USA.ownerId).toBeNull();
    
  } finally {
    if (child) child.kill();
  }
});

test('new saves from /api/join use session-based format with p_ prefix', async () => {
  const port = await availablePort();
  
  // First join a player to get a valid session
  const joined = await request(port, 'POST', '/api/join', { name: 'TestPlayer', country: 'USA' });
  expect(joined.status).toBe(200);
  expect(joined.data.player.name).toBe('TestPlayer');
  expect(joined.data.player.ownerId).toMatch(/^p_/); // Session-based format
  
  const saved = JSON.parse(fs.readFileSync(process.env.GAME_STATE_FILE || '/workspace/QwenRisk9/country-game-state.json', 'utf8'));
  expect(saved.provinces.USA.ownerId).toMatch(/^p_/); // New save uses session token
});

test('session tokens validate on mutation endpoints', async () => {
  const port = await availablePort();
  
  // First join a player to get a valid session
  const joined = await request(port, 'POST', '/api/join', { name: 'SessionUser', country: 'USA' });
  expect(joined.status).toBe(200);
  const { token: sessionToken } = joined.data;
  
  // Without session token, recruit should still work (backward compatibility for old saves)
  const recruitNoAuth = await request(port, 'POST', '/api/actions/recruit', { provinceId: 'country_USA' });
  expect(recruitNoAuth.status).toBe(200);
  expect(recruitNoAuth.data.troops).toBeGreaterThanOrEqual(2);
  
  // With invalid session token, recruit should fail
  const recruitInvalidToken = await request(port, 'POST', '/api/actions/recruit', { 
    provinceId: 'country_USA',
    sessionId: 'invalid_token_here' 
  });
  expect(recruitInvalidToken.status).toBe(401);
  expect(recruitInvalidToken.data.error).toContain('Invalid or expired session');
  
});

test('owner verification blocks mutations on other player territories', async () => {
  const port = await availablePort();
  
  // Two players join from different countries
  const joined1 = await request(port, 'POST', '/api/join', { name: 'PlayerA', country: 'USA' });
  const joined2 = await request(port, 'POST', '/api/join', { name: 'PlayerB', country: 'CAN' });
  
  expect(joined1.status).toBe(200);
  expect(joined2.status).toBe(200);
  
  const tokenA = joined1.data.sessionToken;
  const tokenB = joined2.data.sessionToken;
  
  // Player A recruits in their own territory (should work)
  const recruitOwnTerritory = await request(port, 'POST', '/api/actions/recruit', { 
    provinceId: 'country_USA',
    sessionId: tokenA
  });
  expect(recruitOwnTerritory.status).toBe(200);
  
  // Player B recruits in their own territory (should work)
  const recruitB = await request(port, 'POST', '/api/actions/recruit', { 
    provinceId: 'country_CAN',
    sessionId: tokenB
  });
  expect(recruitB.status).toBe(200);
  
  // Player A tries to recruit in Player B's territory (should fail)
  const recruitOthersTerritory = await request(port, 'POST', '/api/actions/recruit', { 
    provinceId: 'country_CAN',
    sessionId: tokenA
  });
  expect(recruitOthersTerritory.status).toBe(403);
  expect(recruitOthersTerritory.data.error).toContain("Cannot perform action on another player's territory");
  
});

afterAll(() => {
  // Cleanup - any remaining servers will be killed by process exit
});
