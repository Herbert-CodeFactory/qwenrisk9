'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const Cities = require('../src/cities');
const WorldOperations = require('../src/world-operations');

const DAY_MS = 24 * 60 * 60 * 1000;

function availablePort() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const port = listener.address().port;
      listener.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function requestGame(port) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: '/api/game' }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.once('end', () => resolve({ status: response.statusCode, body }));
    });
    req.once('error', reject);
  });
}

async function waitForGame(child, port) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`server exited with ${child.exitCode}`);
    try {
      const response = await requestGame(port);
      if (response.status === 200) return response;
    } catch (_) { /* wait for isolated server startup */ }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('isolated server did not become ready');
}

async function stopServer(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const stopped = new Promise(resolve => child.once('exit', resolve));
  child.kill('SIGTERM');
  await stopped;
}

function currentFormatState() {
  const anchor = Date.now() - 3 * DAY_MS;
  const state = {
    id: 'world-tick-restart-test',
    revision: 1,
    economy: { day: 0, lastDayAt: anchor, dayLengthMs: DAY_MS },
    provinces: {
      A: { provinceId: 'A', countryId: 'A', city: 'Port', population: 5, capital: true,
        ownerId: 'one', neighbors: ['B'] },
      B: { provinceId: 'B', countryId: 'B', city: 'Hill', population: 4, capital: true,
        ownerId: 'two', neighbors: ['A'] }
    },
    players: [
      { ownerId: 'one', country: 'A', name: 'One', gameId: 'world-tick-restart-test', cash: 100000,
        stockpile: { manpower: 100000, supplies: 100000, components: 100000, fuel: 100000, research: 0, electronics: 100000 } },
      { ownerId: 'two', country: 'B', name: 'Two', gameId: 'world-tick-restart-test', cash: 100000,
        stockpile: { manpower: 100000, supplies: 100000, components: 100000, fuel: 100000, research: 0, electronics: 100000 } }
    ]
  };
  WorldOperations.initializeWorld(state, anchor);
  state.units = state.units.filter(unit => unit.ownerId === 'one');
  const movingUnit = state.units[0];
  const movement = WorldOperations.orderMovement(state, 'one', movingUnit.id, 'B', anchor, DAY_MS);
  if (movement.error) throw new Error(`movement fixture failed: ${movement.error}`);
  const construction = Cities.upgrade(state, 'one', 'city:A', 'industry', 1, anchor);
  if (!construction.order) throw new Error(`construction fixture failed: ${construction.error}`);
  const recruit = WorldOperations.recruitInfantry(state, 'one', 'A', anchor);
  if (!recruit.unit) throw new Error(`recruitment fixture failed: ${recruit.error}`);
  const research = WorldOperations.startResearch(state, 'one', 'motorized-infantry-l1', anchor);
  if (!research.order) throw new Error(`research fixture failed: ${research.error}`);
  return state;
}

test('current-format overdue gameplay settles once across an HTTP server restart', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'world-tick-restart-'));
  const stateFile = path.join(directory, 'state.json');
  const port = await availablePort();
  const initial = currentFormatState();
  fs.writeFileSync(stateFile, JSON.stringify(initial));
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: stateFile,
    ECONOMY_DAY_MS: String(DAY_MS) };
  delete env.GAME_SPEED;
  let child;

  const start = () => spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'), env, stdio: 'ignore'
  });

  try {
    child = start();
    expect((await waitForGame(child, port)).status).toBe(200);
    const firstSaved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));

    expect(firstSaved.economy.day).toBeGreaterThanOrEqual(3);
    expect(firstSaved.provinces.B.ownerId).toBe('one');
    expect(firstSaved.construction).toEqual([]);
    expect(Object.values(firstSaved.buildings)).toContainEqual(
      expect.objectContaining({ cityId: 'city:A', type: 'industry', level: 1 })
    );
    expect(firstSaved.recruitQueue).toEqual([]);
    expect(firstSaved.units.filter(unit => unit.ownerId === 'one')).toHaveLength(2);
    expect(firstSaved.researchQueue).toEqual([]);
    expect(firstSaved.researchedTechnologies).toContainEqual(
      expect.objectContaining({ ownerId: 'one', technologyId: 'motorized-infantry-l1' })
    );

    await stopServer(child);
    child = start();
    expect((await waitForGame(child, port)).status).toBe(200);
    const afterRestart = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    expect(afterRestart).toEqual(firstSaved);
  } finally {
    await stopServer(child);
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
