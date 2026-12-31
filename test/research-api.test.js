'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

let child, directory, port, stateFile, token, otherToken;

function request(method, route, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const requestHeaders = body === undefined ? headers : { 'Content-Type': 'application/json', ...headers };
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers: requestHeaders }, response => {
      response.setEncoding('utf8');
      let text = '';
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => {
        try { resolve({ status: response.statusCode, data: JSON.parse(text), headers: response.headers }); }
        catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

beforeAll(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'technology-research-'));
  stateFile = path.join(directory, 'state.json');
  token = crypto.randomBytes(24).toString('hex');
  otherToken = crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  fs.writeFileSync(stateFile, JSON.stringify({
    id: 'research-test-game',
    revision: 0,
    players: [{
      name: 'Research Tester',
      ownerId: 'p_research-tester',
      country: 'SWE',
      gameId: 'research-test-game',
      sessionHash: crypto.createHash('sha256').update(token).digest('hex'),
      sessionExpiresAt: now + 7 * 24 * 60 * 60 * 1000,
      cash: 5000,
      stockpile: { manpower: 5000, supplies: 0, components: 1000, fuel: 1000, electronics: 100 }
    }, {
      name: 'Other Tester',
      ownerId: 'p_other-tester',
      country: 'NOR',
      gameId: 'research-test-game',
      sessionHash: crypto.createHash('sha256').update(otherToken).digest('hex'),
      sessionExpiresAt: now + 7 * 24 * 60 * 60 * 1000,
      cash: 5000,
      stockpile: { manpower: 5000, supplies: 0, components: 1000, fuel: 1000, electronics: 100 }
    }],
    provinces: {
      SWE: { provinceId: 'SWE', countryId: 'SWE', ownerId: 'p_research-tester', neighbors: [], playable: true },
      NOR: { provinceId: 'NOR', countryId: 'NOR', ownerId: 'p_other-tester', neighbors: [], playable: true }
    },
    units: [],
    economy: { day: 1, lastDayAt: now, dayLengthMs: 86400000 },
    researchQueue: [{ ownerId: 'p_other-tester', technologyId: 'fighter-jet-l1', startedAt: now - 1000, readyAt: now + 60000, cost: {} }],
    researchedTechnologies: [{ ownerId: 'p_other-tester', technologyId: 'tank-l1', completedAt: now - 1000 }]
  }));
  port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const availablePort = socket.address().port;
      socket.close(() => resolve(availablePort));
    });
  });
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: stateFile, ENABLE_GAME_LOOP: 'false' },
    stdio: 'ignore'
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error('test server exited');
    try {
      if ((await request('GET', '/api/game')).status === 200) return;
    } catch (_) { /* wait for startup */ }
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
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

test('authenticated research API lists technologies, charges costs and keeps owner research private', async () => {
  const unauthorized = await request('GET', '/api/research');
  expect(unauthorized.status).toBe(401);

  const headers = { Authorization: `Bearer ${token}` };
  const before = await request('GET', '/api/research', undefined, headers);
  expect(before.status).toBe(200);
  expect(before.headers['cache-control']).toBe('no-store');
  expect(before.data.technologies.map(item => item.id)).toEqual([
    'motorized-infantry-l1', 'fighter-jet-l1', 'tank-l1'
  ]);
  expect(before.data.active).toEqual([]);
  expect(before.data.completed).toEqual([]);

  const started = await request('POST', '/api/actions/research', { technologyId: 'motorized-infantry-l1' }, headers);
  expect(started.status).toBe(202);
  expect(started.data.order).toMatchObject({
    technologyId: 'motorized-infantry-l1',
    cost: { credits: 1000, components: 50, manpower: 2500 }
  });

  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  expect(saved.players[0]).toMatchObject({ cash: 4000, stockpile: { components: 950, manpower: 2500 } });
  expect(saved.researchQueue).toHaveLength(2);
  const after = await request('GET', '/api/research', undefined, headers);
  expect(after.data.active).toEqual([expect.objectContaining({ technologyId: 'motorized-infantry-l1' })]);
  const other = await request('GET', '/api/research', undefined, { Authorization: `Bearer ${otherToken}` });
  expect(other.data.active).toEqual([expect.objectContaining({ technologyId: 'fighter-jet-l1' })]);
  expect(other.data.completed).toEqual([expect.objectContaining({ technologyId: 'tank-l1' })]);

  const publicState = await request('GET', '/api/game');
  expect(publicState.data).not.toHaveProperty('researchQueue');
  expect(publicState.data).not.toHaveProperty('researchedTechnologies');
});

test('research API rejects anonymous and unknown technology starts without charging resources', async () => {
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  const anonymous = await request('POST', '/api/actions/research', { technologyId: 'motorized-infantry-l1' });
  expect(anonymous.status).toBe(401);
  for (const technologyId of ['not-configured', '__proto__', 'constructor', ['motorized-infantry-l1']]) {
    const invalid = await request('POST', '/api/actions/research', { technologyId }, {
      Authorization: `Bearer ${token}`
    });
    expect(invalid.status).toBe(400);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
});
