'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function request(port, route, body, token) {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: '127.0.0.1', port, path: route,
      method: body === undefined ? 'GET' : 'POST', headers }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('browser entry, authenticated recruitment, retry and restart use isolated state', async () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'basic-game-'));
  const save = path.join(dir, 'state.json');
  const port = await new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.on('error', reject);
    listener.listen(0, '127.0.0.1', () => { const selected = listener.address().port; listener.close(() => resolve(selected)); });
  });
  let child;
  async function start() {
    child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save,
      ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000'
    }, stdio: 'ignore' });
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error(`isolated server exited: ${child.exitCode}`);
      try { if ((await request(port, '/api/game')).status === 200) return; } catch (_) { /* wait for startup */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('isolated server did not start');
  }
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
  }
  try {
    await start();
    const page = await request(port, '/');
    expect(page.status).toBe(200);
    expect(page.text).toContain('id="gameCanvas"');
    const initial = JSON.parse((await request(port, '/api/game')).text);
    expect(initial.provinces.USA.playable).toBe(true);
    const joined = await request(port, '/api/join', { name: 'Regression test', country: 'USA', gameId: initial.id });
    expect(joined.status).toBe(200);
    const session = JSON.parse(joined.text).sessionId;
    const joinedState = JSON.parse((await request(port, '/api/game')).text);
    const joinedPlayer = joinedState.players.find(player => player.country === 'USA');
    expect(joinedPlayer).toMatchObject({ cash: 300, stockpile: { components: 700, supplies: 750, manpower: 0 } });
    const ownedCityIds = Object.entries(joinedState.provinces).filter(([, province]) => province.cityId && province.ownerId === joinedPlayer.ownerId).map(([id]) => id).sort();
    expect(joinedState.units.filter(item => item.ownerId === joinedPlayer.ownerId).map(item => item.provinceId).sort()).toEqual(ownedCityIds);
    await stop();
    const fundedState = JSON.parse(fs.readFileSync(save, 'utf8'));
    const fundedPlayer = fundedState.players.find(player => player.country === 'USA');
    fundedPlayer.cash = 500;
    fundedPlayer.stockpile.manpower = 100;
    fs.writeFileSync(save, JSON.stringify(fundedState));
    await start();
    const order = { provinceId: 'USA', requestId: 'basic-regression-order' };
    expect((await request(port, '/api/units/recruit', order)).status).toBe(401);
    const recruited = await request(port, '/api/units/recruit', order, session);
    expect(recruited.status).toBe(200);
    const unit = JSON.parse(recruited.text).unit;
    const retry = await request(port, '/api/units/recruit', order, session);
    expect(retry.status).toBe(200);
    expect(JSON.parse(retry.text).unit.id).toBe(unit.id);
    const after = JSON.parse((await request(port, '/api/game')).text);
    expect(after.units.some(item => item.id === unit.id)).toBe(false);
    expect(after.recruitQueue).toEqual([unit]);
    expect(after.players.find(player => player.country === 'USA').cash).toBe(0);
    expect(after.players.find(player => player.country === 'USA').stockpile).toMatchObject({ components: 600, supplies: 600, manpower: 0 });
    await stop();
    await start();
    const restored = JSON.parse((await request(port, '/api/game')).text);
    expect(restored.id).toBe(initial.id);
    expect(restored.recruitQueue).toEqual([unit]);
    expect(restored.players.find(player => player.country === 'USA').cash).toBe(0);
    expect(restored.players.find(player => player.country === 'USA').stockpile).toMatchObject({ components: 600, supplies: 600, manpower: 0 });
    expect((await request(port, '/api/session/restore', {}, session)).status).toBe(200);
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 20000);
