const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

const runtimeStateDir = process.env.FOSSRISK_TEST_STATE_DIR
  || process.env.RUNNER_TEMP
  || '/workspace/FossRisk-runtime/state';
const stateFile = path.join(runtimeStateDir, `ops-candidate-${process.pid}-${crypto.randomUUID()}.json`);
let server;
let baseUrl;

function availablePort() {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const port = socket.address().port;
      socket.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function request(route, { method = 'GET', body, token } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const headers = {};
    if (payload) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request(`${baseUrl}${route}`, { method, headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let data;
        try { data = text ? JSON.parse(text) : null; }
        catch (error) { reject(error); return; }
        resolve({ status: response.statusCode, data });
      });
    });
    req.once('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error(`request timed out: ${route}`)));
    if (payload) req.write(payload);
    req.end();
  });
}

async function waitForGame() {
  const deadline = Date.now() + 30000;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await request('/api/game');
      if (response.status === 200) return response.data;
      lastError = new Error(`game API returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw lastError || new Error('candidate API did not become ready');
}

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  await new Promise(resolve => {
    const timeout = setTimeout(() => server.kill('SIGKILL'), 3000);
    server.once('close', () => {
      clearTimeout(timeout);
      resolve();
    });
    server.kill('SIGTERM');
  });
}

describe('isolated development-server operational contract', () => {
  beforeAll(async () => {
    if (fs.existsSync(stateFile)) throw new Error(`refusing to reuse candidate state: ${stateFile}`);
    const port = await availablePort();
    baseUrl = `http://127.0.0.1:${port}`;
    const env = {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      GAME_SPEED: '20',
      GAME_STATE_FILE: stateFile,
      INFANTRY_SPEED_KMH: '1000000',
      UNIT_MOVE_MS: '200',
      ENABLE_GAME_LOOP: 'false'
    };
    delete env.ECONOMY_DAY_MS;
    server = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env,
      stdio: 'ignore'
    });
    await waitForGame();
  }, 35000);

  afterAll(async () => {
    await stopServer();
    for (const candidate of [stateFile, `${stateFile}.tmp`]) fs.rmSync(candidate, { force: true });
  });

  test('derives 20x from the persisted day length and accepts the map array shape', async () => {
    const gameResponse = await request('/api/game');
    expect(gameResponse.status).toBe(200);
    const game = gameResponse.data;
    const dayLengthMs = game.economy?.dayLengthMs;
    expect(dayLengthMs).toBe(4_320_000);
    expect(86_400_000 / dayLengthMs).toBe(20);
    expect(game.provinces).toBeTruthy();
    expect(typeof game.provinces).toBe('object');
    expect(Array.isArray(game.provinces)).toBe(false);

    const mapResponse = await request('/api/map');
    expect(mapResponse.status).toBe(200);
    expect(Array.isArray(mapResponse.data)).toBe(true);
    expect(mapResponse.data).toHaveLength(Object.keys(game.provinces).length);
  });

  test('settles a scheduled unit movement against authoritative state', async () => {
    const game = await waitForGame();
    expect(game.players).toHaveLength(0);
    const provinces = game.provinces;
    const capitalId = Object.keys(provinces).sort().find(id => {
      const province = provinces[id];
      return province.capital && province.playable && !province.ownerId;
    });
    expect(capitalId).toBeTruthy();

    const joinResponse = await request('/api/join', {
      method: 'POST',
      body: { name: `ops-candidate-${crypto.randomUUID()}`, country: capitalId, gameId: game.id }
    });
    expect(joinResponse.status).toBe(200);
    const { player, sessionId } = joinResponse.data;
    expect(sessionId).toBeTruthy();
    expect(player?.ownerId).toBeTruthy();

    const joined = (await request('/api/game')).data;
    const playerState = joined.players.find(candidate => candidate.ownerId === player.ownerId);
    expect(playerState.stockpile).toMatchObject({ components: 700, supplies: 750 });
    const controlledCities = Object.entries(joined.provinces)
      .filter(([, province]) => province.cityId && province.ownerId?.split('|')[0] === player.ownerId)
      .map(([provinceId]) => provinceId).sort();
    const units = joined.units.filter(candidate => candidate.ownerId === player.ownerId);
    expect(units.map(candidate => candidate.provinceId).sort()).toEqual(controlledCities);
    const unit = units[0];
    expect(unit).toBeTruthy();
    const home = joined.provinces[unit.provinceId];
    const destinationId = home.neighbors.find(id => joined.provinces[id] && (
      !joined.provinces[id].ownerId ||
      joined.provinces[id].ownerId.split('|')[0] === player.ownerId
    ));
    expect(destinationId).toBeTruthy();

    const moveResponse = await request('/api/units/move', {
      method: 'POST',
      body: { unitId: unit.id, destinationId },
      token: sessionId
    });
    expect(moveResponse.status).toBe(200);

    const deadline = Date.now() + 12000;
    let arrived;
    while (Date.now() < deadline) {
      const current = (await request('/api/game')).data;
      const moved = current.units.find(candidate => candidate.id === unit.id);
      if (moved?.provinceId === destinationId && moved.status !== 'moving') {
        arrived = moved;
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(arrived?.provinceId).toBe(destinationId);
    expect(arrived?.status).not.toBe('moving');
  }, 20000);
});
