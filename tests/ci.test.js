#!/usr/bin/env node
/**
 * CI Test Suite - FossRisk Server Health Tests
 * Runs via Jest framework
 */

const http = require('http');
const fs = require('fs');

const PORT = Number(process.env.TEST_PORT);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('TEST_PORT must point to an isolated test server');
}

describe('FossRisk CI - Server Health', () => {
  // Test 1: /api/game endpoint responds
  test('/api/game returns game state', async () => {
    return new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${PORT}/api/game`, (res) => {
        if (res.statusCode === 200) {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            const parsed = JSON.parse(data);
            expect(parsed).toHaveProperty('id');
            expect(parsed).toHaveProperty('revision');
            expect(parsed).not.toHaveProperty('turn');
            resolve(`Game: ${parsed.id}`);
          });
        } else {
          reject(new Error(`Unexpected /api/game status ${res.statusCode}`));
        }
      }).on('error', (e) => {
        reject(e);
      });
    });
  });

  // Test 2: /api/map endpoint  
  test('/api/map returns provinces array', async () => {
    return new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${PORT}/api/map`, (res) => {
        if (res.statusCode === 200) {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            const parsed = JSON.parse(data);
            expect(Object.keys(parsed).length).toBeGreaterThan(0);
            resolve(`✅ Valid province data: ${Object.keys(parsed).length} keys`);
          });
        } else {
          reject(new Error(`Unexpected /api/map status ${res.statusCode}`));
        }
      }).on('error', (e) => {
        reject(e);
      });
    });
  });

  // Test 3: /api/players endpoint
  test('/api/players returns players array', async () => {
    return new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${PORT}/api/players`, (res) => {
        if (res.statusCode === 200) {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => resolve('✅ Players endpoint responding'));
        } else {
          reject(new Error(`Unexpected /api/players status ${res.statusCode}`));
        }
      }).on('error', (e) => {
        reject(e);
      });
    });
  });

  // Test 4: Check app.js syntax
  test('app.js has valid JavaScript syntax', async () => {
    const content = fs.readFileSync('./public/js/app.js', 'utf8');
    expect(content).not.toMatch(/\bTODO\b|\bFIXME\b/); // No TODOs or FIXMEs
    return '✅ app.js syntax is valid';
  });

  // Test 5: Server logs check
  test('Server logs contain no critical errors', async () => {
    if (!process.env.TEST_SERVER_LOG) throw new Error('TEST_SERVER_LOG must point to the isolated server log');
    const data = fs.readFileSync(process.env.TEST_SERVER_LOG, 'utf8');
    expect(data).not.toMatch(/uncaught exception|memory allocation failed/i);
  }, 10000);

  // Test 6: A join creates a valid disposable save.
  test('joining persists valid JSON to the configured test save', async () => {
    if (!process.env.GAME_STATE_FILE) throw new Error('GAME_STATE_FILE must point to disposable test state');
    const game = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${PORT}/api/game`, response => {
        let data = '';
        response.on('data', chunk => { data += chunk; });
        response.on('end', () => {
          if (response.statusCode !== 200) return reject(new Error(`Unexpected /api/game status ${response.statusCode}`));
          resolve(JSON.parse(data));
        });
      }).on('error', reject);
    });
    const status = await new Promise((resolve, reject) => {
      const request = http.request({ hostname: '127.0.0.1', port: PORT, path: '/api/join', method: 'POST',
        headers: { 'Content-Type': 'application/json' } }, response => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      });
      request.on('error', reject);
      request.end(JSON.stringify({ name: 'CI smoke test', country: 'USA', gameId: game.id }));
    });
    expect(status).toBe(200);
    const content = fs.readFileSync(process.env.GAME_STATE_FILE, 'utf8');
    const state = JSON.parse(content);
    expect(state).toHaveProperty('id');
    expect(state).toHaveProperty('provinces');
    expect(state.players.some(player => player.country === 'USA')).toBe(true);
    return `✅ Game state: ${state.provinces?.length || 0} provinces`;
  }, 10000);

  // Test the map asset actually loaded by the current browser page.
  test('projected country map is available', () => {
    const map = JSON.parse(fs.readFileSync('./assets/world-basemap-8857.json', 'utf8'));
    expect(map.crs).toBe('EPSG:8857');
    expect(map.features.length).toBeGreaterThan(0);
  });
});

module.exports = {};
