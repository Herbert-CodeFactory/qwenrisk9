/**
 * Tests for semi-real-time game loop functionality
 */

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const port = 39488;

function request(method, route, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method }, res => {
      let data = ''; res.on('data', chunk => { data += chunk; });
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }); req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined);
  });
}

let child;

test('game loop status endpoint works when enabled', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-loop-'));
  const stateFile = path.join(dir, 'state.json');
  
  // Create a minimal game state
  const state = {
    turn: 0,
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
  
  // Wait for server to start
  for (let i = 0; i < 50; i++) {
    try {
      await request('GET', '/api/game');
      break;
    } catch (_) {
      await new Promise(r => setTimeout(r, 100));
    }
  }
  
  // Game loop should be enabled by default
  const status = await request('GET', '/api/game-loop/status');
  expect(status.enabled).toBe(true);
  expect(typeof status.simulationTime).toBe('number');
  expect(status.tickRateMs).toBe(1000);
  
  // Cleanup
  if (child) child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('game loop can be started and stopped', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-loop-'));
  const stateFile = path.join(dir, 'state.json');
  
  const state = { turn: 0, day: 1, gameState: 'setup', provinces: {}, players: [], aiOpponents: [] };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  // Stop the loop
  const stopResp = await request('POST', '/api/game-loop/stop');
  expect(stopResp.enabled).toBe(false);
  
  // Start it back
  const startResp = await request('POST', '/api/game-loop/start');
  expect(startResp.enabled).toBe(true);
  
  if (child) child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('game loop disabled by environment variable', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-loop-disabled-'));
  const stateFile = path.join(dir, 'state.json');
  
  const state = { turn: 0, day: 1, gameState: 'setup', provinces: {}, players: [], aiOpponents: [] };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile, ENABLE_GAME_LOOP: 'false' },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  // Game loop should be disabled
  const status = await request('GET', '/api/game-loop/status');
  expect(status.enabled).toBe(false);
  
  if (child) child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('game loop simulation time advances', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwenrisk-loop-time-'));
  const stateFile = path.join(dir, 'state.json');
  
  const state = { turn: 0, day: 1, gameState: 'setup', provinces: {}, players: [], aiOpponents: [] };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  
  child = spawn(process.execPath, ['server.js'], { 
    cwd: path.join(__dirname, '..'), 
    env: { ...process.env, PORT: String(port), GAME_STATE_FILE: stateFile },
    stdio: 'ignore'
  });
  
  for (let i = 0; i < 50; i++) {
    try { await request('GET', '/api/game'); break; } catch (_) { await new Promise(r => setTimeout(r, 100)); }
  }
  
  const status1 = await request('GET', '/api/game-loop/status');
  await new Promise(r => setTimeout(r, 200)); // Wait 200ms
  
  const status2 = await request('GET', '/api/game-loop/status');
  expect(status2.simulationTime).toBeGreaterThan(status1.simulationTime);
  
  if (child) child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

afterAll(() => {
  if (child) child.kill();
});
