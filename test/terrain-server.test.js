'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const proj4 = require('proj4');

test('isolated server uses configured terrain for authenticated movement and persists waypoints', async () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'terrain-server-'));
  const port = await new Promise(resolve => { const socket = net.createServer(); socket.listen(0, '127.0.0.1', () => { const port = socket.address().port; socket.close(() => resolve(port)); }); });
  const windowDir = path.join(dir, 'terrain'); fs.mkdirSync(windowDir);
  const point = coord => proj4('WGS84', '+proj=eqearth +datum=WGS84 +units=m +no_defs', coord);
  const districts = require('../assets/city-districts.json');
  const anchors = Object.fromEntries(['CHE', 'CHE_6'].map((id, index) => {
    const geographic = districts[id].anchor;
    return [id, { index, geographic, projected: point(geographic) }];
  }));
  fs.writeFileSync(path.join(windowDir, 'metadata.json'), JSON.stringify({ width: 2, height: 1, bounds: [7.0, 46, 8.6, 48], elevationEncoding: 'float32-le', landEncoding: 'uint8', edgeEncoding: 'uint8-east-south', territoryEncoding: 'uint16-le-one-based', territories: Object.keys(anchors), anchorProjection: 'EPSG:8857', anchorConnectors: anchors, nodata: -9999 }));
  const values = Buffer.alloc(8); values.writeFloatLE(0, 0); values.writeFloatLE(500, 4);
  for (const [name, data] of Object.entries({ 'elevation.f32': values, 'land.u8': Buffer.from([1, 1]), 'east.u8': Buffer.from([1, 0]), 'south.u8': Buffer.from([0, 0]), 'territory.u16': Buffer.from([1, 0, 2, 0]) })) fs.writeFileSync(path.join(windowDir, name), data);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: path.join(dir, 'state.json'), ENABLE_GAME_LOOP: 'false', TERRAIN_WINDOW_DIR: windowDir }, stdio: 'ignore' });
  const request = (method, route, payload, token) => new Promise((resolve, reject) => {
    const body = payload && JSON.stringify(payload); const headers = body ? { 'Content-Type': 'application/json' } : {}; if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers }, res => { res.setEncoding('utf8'); let text = ''; res.on('data', chunk => { text += chunk; }); res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (e) { reject(e); } }); }); req.on('error', reject); req.end(body);
  });
  try {
    let ready = false; for (let i = 0; i < 80; i++) { if (child.exitCode !== null) throw new Error('test server exited'); try { if ((await request('GET', '/api/game')).status === 200) { ready = true; break; } } catch (_) { /* wait for startup */ } await new Promise(resolve => setTimeout(resolve, 100)); }
    expect(ready).toBe(true);
    const gameId = (await request('GET', '/api/game')).data.id;
    const joined = await request('POST', '/api/join', { name: 'Terrain tester', country: 'CHE', gameId }); expect(joined.status).toBe(200);
    const state = (await request('GET', '/api/game')).data; const unit = state.units.find(u => u.ownerId === joined.data.player.ownerId);
    const moved = await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'CHE_6' }, joined.data.sessionId); expect(moved.status).toBe(200);
    expect(moved.data.unit.movement.waypoints).toHaveLength(4);
    expect(moved.data.unit.movement.waypoints[0].x).toBeCloseTo(anchors.CHE.projected[0], 4);
    expect(moved.data.unit.movement.waypoints.at(-1).x).toBeCloseTo(anchors.CHE_6.projected[0], 4);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'))); expect(saved.units.find(u => u.id === unit.id).movement.waypoints).toEqual(moved.data.unit.movement.waypoints);
    const rerouted = await request('POST', '/api/units/move', { unitId: unit.id, destinationId: 'CHE' }, joined.data.sessionId);
    expect(rerouted.status).toBe(200);
    expect(rerouted.data.unit.movement.waypoints).toEqual(moved.data.unit.movement.waypoints);
    expect(rerouted.data.unit.movement.remaining).toEqual(['CHE']);
    expect(rerouted.data.unit.movement.remainingWaypoints[0][0]).toEqual(moved.data.unit.movement.waypoints.at(-1));
    const savedReroute = JSON.parse(fs.readFileSync(path.join(dir, 'state.json')));
    expect(savedReroute.units.find(u => u.id === unit.id).movement.remainingWaypoints).toEqual(rerouted.data.unit.movement.remainingWaypoints);
  } finally { if (child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped; } fs.rmSync(dir, { recursive: true, force: true }); }
}, 15000);
