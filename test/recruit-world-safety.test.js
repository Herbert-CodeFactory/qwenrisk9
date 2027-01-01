'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ownToken = 'disposable-own-token';
const foreignToken = 'disposable-foreign-token';
const duplicateToken = 'disposable-duplicate-token';
const invalidExpiryToken = 'disposable-expiry-token';
const duplicateOwnerToken = 'disposable-duplicate-owner-token';
const emptyOwnerToken = 'disposable-empty-owner-token';
const expiredToken = 'disposable-expired-token';
const damagedHistoryToken = 'disposable-damaged-history-token';
const duplicateHistoryToken = 'disposable-duplicate-history-token';
const wrongOwnerHistoryToken = 'disposable-wrong-owner-history-token';
const ambiguousBaseToken = 'disposable-ambiguous-base-token';
const emptyBaseToken = 'disposable-empty-base-token';
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
let child, directory, port, save, trigger;

function request(method, route, payload, token) {
  return new Promise((resolve, reject) => {
    const headers = payload === undefined ? {} : { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method, headers }, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, data: JSON.parse(text) }); } catch (error) { reject(error); } });
    });
    req.on('error', reject);
    req.end(payload === undefined ? undefined : JSON.stringify(payload));
  });
}

beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'recruit-world-safety-'));
  save = path.join(directory, 'state.json');
  trigger = path.join(directory, 'trigger');
  const flag = path.join(directory, 'save-counter');
  const shim = path.join(directory, 'inject.js');
  fs.writeFileSync(shim, `
    const fs = require('fs');
    const world = require(process.cwd() + '/src/world-operations');
    const advance = world.advanceWorld;
    world.advanceWorld = function(state, ...args) {
      if (fs.existsSync(${JSON.stringify(trigger)})) {
        fs.unlinkSync(${JSON.stringify(trigger)}); fs.writeFileSync(${JSON.stringify(flag)}, '0');
        state.economy.day++; state.revision++; return true;
      }
      return advance.call(this, state, ...args);
    };
    const open = fs.openSync, write = fs.writeSync, close = fs.closeSync, failed = new Set();
    fs.openSync = function(file, flags, ...args) {
      const fd = open.call(this, file, flags, ...args);
      if (String(file).endsWith('/snapshot') && flags === 'wx' && fs.existsSync(${JSON.stringify(flag)})) {
        const n = Number(fs.readFileSync(${JSON.stringify(flag)}, 'utf8')) + 1;
        fs.writeFileSync(${JSON.stringify(flag)}, String(n)); if (n === 2) failed.add(fd);
      }
      return fd;
    };
    fs.writeSync = function(fd, ...args) { if (failed.has(fd)) throw Object.assign(new Error('injected second-save failure'), { code: 'ENOSPC' }); return write.call(this, fd, ...args); };
    fs.closeSync = function(fd) { failed.delete(fd); return close.call(this, fd); };
  `);
  const future = Date.now() + 600000;
  const gameId = 'recruit-safety-game';
  fs.writeFileSync(save, JSON.stringify({ id: gameId, revision: 1,
    economy: { lastDayAt: Date.now(), day: 0 }, units: [],
    players: [
      { name: 'Owner', country: 'SWE', ownerId: 'owner', cash: 500, stockpile: { manpower: 100, supplies: 150, components: 100, fuel: 0, research: 0, electronics: 0 }, infantryInitialized: true, sessionHash: hash(ownToken), sessionExpiresAt: future },
      { name: 'Other', country: 'CAN', ownerId: 'other', cash: 500, stockpile: { manpower: 100, supplies: 150, components: 100, fuel: 0, research: 0, electronics: 0 }, infantryInitialized: true, sessionHash: hash(foreignToken), sessionExpiresAt: future },
      { name: 'Duplicate one', country: 'D1', ownerId: 'duplicate-one', cash: 1, infantryInitialized: true, sessionHash: hash(duplicateToken), sessionExpiresAt: future },
      { name: 'Duplicate two', country: 'D2', ownerId: 'duplicate-two', cash: 1, infantryInitialized: true, sessionHash: hash(duplicateToken), sessionExpiresAt: future },
      { name: 'Invalid expiration', country: 'D3', ownerId: 'invalid-expiry', cash: 1, infantryInitialized: true, sessionHash: hash(invalidExpiryToken), sessionExpiresAt: String(future) },
      { name: 'Shared owner', country: 'D4', ownerId: 'shared-owner', cash: 1, infantryInitialized: true, sessionHash: hash(duplicateOwnerToken), sessionExpiresAt: future },
      { name: 'Shared owner duplicate', country: 'D5', ownerId: 'shared-owner', cash: 1, infantryInitialized: true },
      { name: 'Empty owner', country: 'D6', ownerId: '', cash: 1, infantryInitialized: true, sessionHash: hash(emptyOwnerToken), sessionExpiresAt: future },
      { name: 'Expired session', country: 'D7', ownerId: 'expired-owner', cash: 1, infantryInitialized: true, sessionHash: hash(expiredToken), sessionExpiresAt: 1 },
      { name: 'Shared base one', country: 'D11', ownerId: 'shared-base|one', cash: 1, infantryInitialized: true, sessionHash: hash(ambiguousBaseToken), sessionExpiresAt: future },
      { name: 'Shared base two', country: 'D12', ownerId: 'shared-base|two', cash: 1, infantryInitialized: true },
      { name: 'Empty base', country: 'D13', ownerId: '|metadata', cash: 1, infantryInitialized: true, sessionHash: hash(emptyBaseToken), sessionExpiresAt: future },
      { name: 'Damaged history', country: 'D8', ownerId: 'damaged-owner', cash: 1, infantryInitialized: true, sessionHash: hash(damagedHistoryToken), sessionExpiresAt: future,
        recruitRequests: [{ requestId: 'damaged-request', provinceId: 'D8' }] },
      { name: 'Duplicate history', country: 'D9', ownerId: 'history-duplicate', cash: 1, infantryInitialized: true, sessionHash: hash(duplicateHistoryToken), sessionExpiresAt: future,
        recruitRequests: Array.from({ length: 2 }, () => ({ requestId: 'damaged-request', provinceId: 'D9', unit: { id: 'u1', ownerId: 'history-duplicate', provinceId: 'D9', typeId: 'infantry' } })) },
      { name: 'Wrong owner history', country: 'D10', ownerId: 'history-owner', cash: 1, infantryInitialized: true, sessionHash: hash(wrongOwnerHistoryToken), sessionExpiresAt: future,
        recruitRequests: [{ requestId: 'damaged-request', provinceId: 'D10', unit: { id: 'u1', ownerId: 'other', provinceId: 'D10', typeId: 'infantry' } }] }
    ].map(player => ({ ...player, gameId })),
    provinces: { SWE: { provinceId: 'SWE', ownerId: 'owner', troops: 2, neighbors: [] }, CAN: { provinceId: 'CAN', ownerId: 'other', troops: 2, neighbors: [] }, BAD: { provinceId: 'BAD', ownerId: 42, troops: 0, neighbors: [] }, D1: { provinceId: 'D1', ownerId: 'duplicate-one', troops: 0, neighbors: [] }, D2: { provinceId: 'D2', ownerId: 'duplicate-two', troops: 0, neighbors: [] }, D3: { provinceId: 'D3', ownerId: 'invalid-expiry', troops: 0, neighbors: [] }, D4: { provinceId: 'D4', ownerId: 'shared-owner', troops: 0, neighbors: [] }, D5: { provinceId: 'D5', ownerId: 'shared-owner', troops: 0, neighbors: [] }, D6: { provinceId: 'D6', ownerId: '', troops: 0, neighbors: [] } }
  }));
  port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const p = socket.address().port; socket.close(() => resolve(p)); });
  });
  child = spawn(process.execPath, ['--require', shim, 'server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save,
    ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000'
  }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('test server exited');
    try { if ((await request('GET', '/api/game')).status === 200) return; } catch (_) { /* wait */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('test server did not start');
}, 15000);

afterEach(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await stopped;
  }
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

test('unauthorized and malformed recruitment requests do not alter game or save', async () => {
  const before = (await request('GET', '/api/game')).data;
  const bytes = fs.readFileSync(save, 'utf8');
  for (const [payload, token, status] of [
    [{ provinceId: 'SWE' }, undefined, 401],
    [{ provinceId: 'SWE' }, 'forged', 401],
    [{ provinceId: 'SWE' }, foreignToken, 400],
    [{ provinceId: '__proto__' }, ownToken, 400],
    [{ provinceId: 'BAD' }, ownToken, 400],
    [{ provinceId: ['SWE'] }, ownToken, 400],
    [{ provinceId: 'SWE', requestId: '' }, ownToken, 400],
    [{ provinceId: 'SWE', requestId: {} }, ownToken, 400],
    [{ province: 'SWE' }, ownToken, 400],
    [undefined, ownToken, 400]
  ]) {
    expect((await request('POST', '/api/units/recruit', payload, token)).status).toBe(status);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(save, 'utf8')).toBe(bytes);
  }
});

test('duplicate credentials, invalid owners and expired sessions cannot authorize active mutation routes', async () => {
  const before = (await request('GET', '/api/game')).data;
  const bytes = fs.readFileSync(save, 'utf8');
  for (const [token, provinceId] of [[duplicateToken, 'D1'], [invalidExpiryToken, 'D3'], [duplicateOwnerToken, 'D4'], [emptyOwnerToken, 'D6'], [expiredToken, 'D7'], [ambiguousBaseToken, 'D11'], [emptyBaseToken, 'D13']]) {
    for (const [route, payload] of [
      ['/api/session/restore', {}],
      ['/api/cities/upgrade', { gameId: 'game', cityId: 'city:x', type: 'industry', level: 1 }],
      ['/api/cities/cancel-construction', { gameId: 'game', cityId: 'city:x', type: 'industry' }],
      ['/api/units/garrison', { unitId: 'x', active: true }],
      ['/api/units/blockade', { unitId: 'x', active: true, passageId: 'x' }],
      ['/api/units/recruit', { provinceId }],
      ['/api/units/move', { unitId: 'x', destinationId: provinceId }],
      ['/api/units/attack', { unitId: 'x', targetId: 'y' }],
      ['/api/actions/research', { technologyId: 'motorized-infantry-l1' }]
    ]) {
      expect((await request('POST', route, payload, token)).status).toBe(401);
      expect((await request('GET', '/api/game')).data).toEqual(before);
      expect(fs.readFileSync(save, 'utf8')).toBe(bytes);
    }
  }
});

test('a malformed persisted retry result cannot be reported as a successful recruitment', async () => {
  const before = (await request('GET', '/api/game')).data;
  const bytes = fs.readFileSync(save, 'utf8');
  for (const [token, provinceId] of [[damagedHistoryToken, 'D8'], [duplicateHistoryToken, 'D9'], [wrongOwnerHistoryToken, 'D10']]) {
    const replay = await request('POST', '/api/units/recruit', { provinceId, requestId: 'damaged-request' }, token);
    expect(replay.status).toBe(500);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(save, 'utf8')).toBe(bytes);
  }
});

test('one successful recruitment charges once; another fails when funds are exhausted', async () => {
  const result = await request('POST', '/api/units/recruit', { provinceId: 'SWE' }, ownToken);
  expect(result.status).toBe(200);
  expect(result.data.unit).toMatchObject({ ownerId: 'owner', provinceId: 'SWE', typeId: 'infantry' });
  const after = (await request('GET', '/api/game')).data;
  expect(after.players.find(player => player.ownerId === 'owner').cash).toBe(0);
  expect(after.players.find(player => player.ownerId === 'owner').stockpile).toMatchObject({ manpower: 0, supplies: 0, components: 0 });
  expect(after.units).toHaveLength(0);
  expect(after.recruitQueue).toEqual([result.data.unit]);
  const bytes = fs.readFileSync(save, 'utf8');
  const repeat = await request('POST', '/api/units/recruit', { provinceId: 'SWE' }, ownToken);
  expect(repeat.status).toBe(400);
  expect(repeat.data).toEqual({ error: 'Insufficient funds' });
  expect((await request('GET', '/api/game')).data).toEqual(after);
  expect(fs.readFileSync(save, 'utf8')).toBe(bytes);
});

test('a recruitment request ID replays the original result without another charge', async () => {
  const payload = { provinceId: 'SWE', requestId: 'retry-case-1' };
  const first = await request('POST', '/api/units/recruit', payload, ownToken);
  expect(first.status).toBe(200);
  const after = (await request('GET', '/api/game')).data;
  const bytes = fs.readFileSync(save, 'utf8');
  const replay = await request('POST', '/api/units/recruit', payload, ownToken);
  expect(replay).toEqual(first);
  expect((await request('GET', '/api/game')).data).toEqual(after);
  expect(fs.readFileSync(save, 'utf8')).toBe(bytes);
  expect(after.players.find(player => player.ownerId === 'owner').recruitRequests).toBeUndefined();
  expect((await request('POST', '/api/units/recruit', { ...payload, provinceId: 'CAN' }, ownToken)).status).toBe(409);
  expect(fs.readFileSync(save, 'utf8')).toBe(bytes);
  const stopped = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await stopped;
  child = spawn(process.execPath, ['--require', path.join(directory, 'inject.js'), 'server.js'], { cwd: path.join(__dirname, '..'), env: {
    ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: save,
    ENABLE_GAME_LOOP: 'false', ECONOMY_DAY_MS: '600000'
  }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('test server exited');
    try { if ((await request('GET', '/api/game')).status === 200) break; } catch (_) { /* wait */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  expect(await request('POST', '/api/units/recruit', payload, ownToken)).toEqual(first);
  expect((await request('GET', '/api/game')).data.units).toEqual(after.units);
  const foreign = await request('POST', '/api/units/recruit', { ...payload, provinceId: 'CAN' }, foreignToken);
  expect(foreign.status).toBe(200);
  expect(foreign.data.unit.ownerId).toBe('other');
});

test('a hard-linked save rejects recruitment and rolls back cash, unit and revision', async () => {
  const before = (await request('GET', '/api/game')).data;
  const bytes = fs.readFileSync(save, 'utf8');
  const linked = path.join(directory, 'linked.json');
  fs.linkSync(save, linked);
  const payload = { provinceId: 'SWE', requestId: 'failed-save-retry' };
  const result = await request('POST', '/api/units/recruit', payload, ownToken);
  expect(result.status).toBe(500);
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(save, 'utf8')).toBe(bytes);
  expect(fs.readFileSync(linked, 'utf8')).toBe(bytes);
  expect(fs.statSync(save).ino).toBe(fs.statSync(linked).ino);
  fs.unlinkSync(linked);
  const retried = await request('POST', '/api/units/recruit', payload, ownToken);
  expect(retried.status).toBe(200);
  expect((await request('GET', '/api/game')).data.recruitQueue).toEqual([retried.data.unit]);
});

test('failure of a second save retains an earlier commit from the same request', async () => {
  const before = (await request('GET', '/api/game')).data;
  fs.writeFileSync(trigger, 'go');
  const result = await request('POST', '/api/units/recruit', { provinceId: 'SWE' }, ownToken);
  expect(result.status).toBe(500);
  const after = (await request('GET', '/api/game')).data;
  const persisted = JSON.parse(fs.readFileSync(save, 'utf8'));
  expect(after.economy.day).toBe(before.economy.day + 1);
  expect(after.revision).toBe(before.revision + 2);
  expect(after.units).toEqual(before.units);
  expect(after.players.find(player => player.ownerId === 'owner').cash).toBe(500);
  expect(after.players.find(player => player.ownerId === 'owner').stockpile).toMatchObject({ manpower: 100, supplies: 150, components: 100 });
  expect(persisted.economy.day).toBe(after.economy.day);
  expect(persisted.revision).toBe(after.revision);
  expect(persisted.units).toEqual(after.units);
  expect(persisted.players.find(player => player.ownerId === 'owner').cash).toBe(500);
  expect(persisted.players.find(player => player.ownerId === 'owner').stockpile).toEqual(after.players.find(player => player.ownerId === 'owner').stockpile);
});
