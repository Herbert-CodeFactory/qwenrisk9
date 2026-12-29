'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

test('loading and saving an existing game preserves owner and roster strings', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-roundtrip-'));
  const stateFile = path.join(directory, 'state.json');
  const owners = ['p_player', 'p_other|unit1:2,unit2:3', 'ai_region|infantry:0,unknown:4'];
  const provinces = Object.fromEntries(owners.map((ownerId, index) => [`T${index}`, {
    provinceId: `T${index}`, ownerId, troops: 2, neighbors: []
  }]));
  fs.writeFileSync(stateFile, JSON.stringify({ turn: 8, day: 9, gameState: 'idle', provinces, players: [] }));
  const port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const available = socket.address().port;
      socket.close(() => resolve(available));
    });
  });
  let child;
  const request = (method, route) => new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method }, response => {
      response.setEncoding('utf8');
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        try { resolve({ status: response.statusCode, data: JSON.parse(body) }); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end();
  });
  try {
    child = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: stateFile, ENABLE_GAME_LOOP: 'false' },
      stdio: 'ignore'
    });
    let state;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('test server exited');
      try { state = await request('GET', '/api/game'); break; } catch (_) { /* wait for isolated server */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!state) throw new Error('test server did not start');
    expect(state.status).toBe(200);
    expect(owners.map((_, index) => state.data.provinces[`T${index}`].ownerId)).toEqual(owners);
    expect((await request('POST', '/api/actions/end-turn')).status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    expect(owners.map((_, index) => saved.provinces[`T${index}`].ownerId)).toEqual(owners);
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
