'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function request(port, method, route, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' } }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

async function availablePort() {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const port = socket.address().port;
      socket.close(() => resolve(port));
    });
  });
}

test.each(['idle', 'combat'])('target discovery agrees with attack submission during %s phase', async phase => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'attack-discovery-phase-'));
  const save = path.join(directory, 'state.json');
  const port = await availablePort();
  const state = { gameState: phase, turn: 1, day: 1, revision: 1, players: [], settings: { combatModifier: 0.8 }, provinces: {
    a: { provinceId: 'a', ownerId: 'one', troops: 30, terrain: 'plains', neighbors: ['b'] },
    b: { provinceId: 'b', ownerId: 'two', troops: 1, terrain: 'plains', neighbors: ['a'] }
  } };
  fs.writeFileSync(save, JSON.stringify(state));
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save, ENABLE_GAME_LOOP: 'false' }, stdio: 'ignore' });
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { if ((await request(port, 'GET', '/api/game')).status === 200) { ready = true; break; } } catch (_) { /* wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error('test server did not start');
    const before = (await request(port, 'GET', '/api/game')).data;
    const savedBefore = fs.readFileSync(save, 'utf8');
    const discovered = await request(port, 'GET', '/api/actions/attack?province=a');
    expect(discovered.status).toBe(200);
    expect(discovered.data.targets).toEqual(phase === 'combat' ? ['b'] : []);
    const attack = await request(port, 'POST', '/api/actions/attack', { attackerProvinceId: 'a', defenderProvinceId: 'b' });
    if (phase === 'idle') {
      expect(attack.status).toBe(400);
      expect(attack.data).toEqual({ success: false, error: 'Cannot attack - not combat phase' });
      expect((await request(port, 'GET', '/api/game')).data).toEqual(before);
      expect(fs.readFileSync(save, 'utf8')).toBe(savedBefore);
    } else {
      expect(attack.status).toBe(200);
      expect(attack.data).toMatchObject({ winner: 'a', conquered: true });
      expect(JSON.parse(fs.readFileSync(save, 'utf8')).provinces.b.ownerId).toBe('one');
    }
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
