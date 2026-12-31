'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

let directory;
beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'save-load-safety-')); });
afterEach(() => { fs.rmSync(directory, { recursive: true, force: true }); });

function start(stateFile) {
  return spawnSync(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', GAME_STATE_FILE: stateFile, ENABLE_GAME_LOOP: 'false' },
    encoding: 'utf8',
    timeout: 2000
  });
}

test('corrupt existing save aborts startup without replacing it', () => {
  const stateFile = path.join(directory, 'state.json');
  const original = '{"turn": 8, broken';
  fs.writeFileSync(stateFile, original);
  const result = start(stateFile);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Error loading saved game state');
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(original);
});

test('a save without a province map aborts startup without replacing it', () => {
  const stateFile = path.join(directory, 'state.json');
  const original = JSON.stringify({ id: 'modern-game', revision: 1, provinces: [] });
  fs.writeFileSync(stateFile, original);
  const result = start(stateFile);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Error loading saved game state');
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(original);
});

test('a save without current economy state aborts startup without replacing it', () => {
  const stateFile = path.join(directory, 'state.json');
  const original = JSON.stringify({ id: 'modern-game', revision: 1, players: [], provinces: {} });
  fs.writeFileSync(stateFile, original);
  const result = start(stateFile);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Saved game has invalid economy');
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(original);
});

test.each([null, [], 7, 'invalid'])('a malformed province entry %j aborts without replacing the save', value => {
  const stateFile = path.join(directory, 'state.json');
  const original = JSON.stringify({ id: 'modern-game', revision: 1, players: [], provinces: { bad: value } });
  fs.writeFileSync(stateFile, original);
  const result = start(stateFile);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Error loading saved game state: Saved game contains an invalid province');
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(original);
});

test.each(['1', null, -1, Number.MAX_SAFE_INTEGER + 1])('invalid saved cash %j aborts before offline income changes the save', cash => {
  const stateFile = path.join(directory, 'state.json');
  const original = JSON.stringify({ id: 'modern-game', revision: 1, units: [],
    economy: { lastDayAt: Date.now() - 600000, day: 0, dayLengthMs: 240000 },
    players: [{ name: 'Existing', country: 'SWE', ownerId: 'owner', cash, infantryInitialized: true }],
    provinces: { SWE: { provinceId: 'SWE', ownerId: 'owner', troops: 2, neighbors: [] } } });
  fs.writeFileSync(stateFile, original);
  const result = start(stateFile);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(original);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Saved game contains an invalid player balance');
});

test.each([undefined, 0, 1.5])('a saved cash balance of %j still starts without changing the save', cash => {
  const stateFile = path.join(directory, 'state.json');
  const original = JSON.stringify({ id: 'modern-game', revision: 1, units: [],
    economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 },
    players: [{ name: 'Existing', country: 'SWE', ownerId: 'owner', cash, infantryInitialized: true }],
    provinces: { SWE: { provinceId: 'SWE', ownerId: 'owner', troops: 2, neighbors: [] } } });
  fs.writeFileSync(stateFile, original);
  const result = start(stateFile);
  expect(result.stdout).toContain('FossRisk HTTP server running');
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(original);
});

test('an unreadable save path aborts rather than initializing a new game', () => {
  const stateFile = path.join(directory, 'state-directory');
  fs.mkdirSync(stateFile);
  fs.writeFileSync(path.join(stateFile, 'sentinel'), 'preserve');
  const result = start(stateFile);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Error loading saved game state');
  expect(fs.readFileSync(path.join(stateFile, 'sentinel'), 'utf8')).toBe('preserve');
});

test('a dangling save symlink does not get treated as a missing save', () => {
  const stateFile = path.join(directory, 'state.json');
  const missingTarget = path.join(directory, 'missing-target.json');
  fs.symlinkSync(missingTarget, stateFile);
  const result = start(stateFile);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Error loading saved game state');
  expect(fs.lstatSync(stateFile).isSymbolicLink()).toBe(true);
  expect(fs.existsSync(missingTarget)).toBe(false);
});

test.each([
  ['empty map', {}],
  ['province with metadata', { example: { ownerId: 'player|unknown:2|research:1', troops: 2, customMetadata: { preserved: true } } }]
])('a valid existing save with %s still loads without replacement', async (_label, provinces) => {
  const stateFile = path.join(directory, 'state.json');
  const original = JSON.stringify({ id: 'modern-game', revision: 1,
    economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 }, provinces, players: [] });
  fs.writeFileSync(stateFile, original);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', GAME_STATE_FILE: stateFile, ENABLE_GAME_LOOP: 'false' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('server startup timed out')), 5000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`server exited: ${code}`)); });
      child.stdout.on('data', chunk => {
        output += chunk;
        if (output.includes('FossRisk HTTP server running')) {
          clearTimeout(timer);
          if (output.includes('Loaded game state from disk. Provinces:')) resolve();
          else reject(new Error('expected save was not loaded'));
        }
      });
    });
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(original);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
  }
}, 10000);
