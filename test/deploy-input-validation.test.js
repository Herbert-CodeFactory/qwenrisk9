'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

let child, directory, port, stateFile;
let registrationMarker;
function request(method, route, rawBody, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route, method,
      headers: rawBody === undefined ? extraHeaders : { 'Content-Type': 'application/json', ...extraHeaders } }, response => {
      response.setEncoding('utf8');
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        try { resolve({ status: response.statusCode, data: JSON.parse(body) }); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end(rawBody);
  });
}

beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-validation-'));
  stateFile = path.join(directory, 'state.json');
  registrationMarker = path.join(directory, 'registrations');
  const shim = path.join(directory, 'observe-registration.js');
  fs.writeFileSync(shim, `const crypto = require('crypto'); const original = crypto.randomUUID; crypto.randomUUID = (...args) => { require('fs').appendFileSync(${JSON.stringify(registrationMarker)}, 'registration\\n'); return original(...args); };\n`);
  fs.writeFileSync(stateFile, JSON.stringify({ turn: 1, day: 2, revision: 4, gameState: 'combat', players: [], units: [],
    economy: { lastDayAt: Date.now(), day: 0, dayLengthMs: 86400000 },
    provinces: {
      SWE: { provinceId: 'SWE', ownerId: 'p_owner', troops: 2, neighbors: ['GBR', 'FRA'] },
      GBR: { provinceId: 'GBR', ownerId: 'p_enemy', troops: 6, neighbors: ['SWE'] },
      NOR: { provinceId: 'NOR', ownerId: 'p_owner|mystery:7,infantry:0|research:3', troops: 10, neighbors: [] },
      FIN: { provinceId: 'FIN', ownerId: 'p_owner|research:3|mystery:7', troops: 10, neighbors: [] },
      DNK: { provinceId: 'DNK', ownerId: 'p_owner|INFANTRY:2,artillery:1', troops: 10, neighbors: [] },
      ISL: { provinceId: 'ISL', ownerId: 'p_owner|infantry:1,INFANTRY:2', troops: 10, neighbors: [] },
      EST: { provinceId: 'EST', ownerId: 'p_owner|infantry:broken,unknown:3', troops: 10, neighbors: [] },
      LVA: { provinceId: 'LVA', ownerId: 0, troops: 10, neighbors: [] },
      LTU: { provinceId: 'LTU', ownerId: 'p_owner|research:2|research:3', troops: 10, neighbors: [] },
      POL: { provinceId: 'POL', ownerId: 'p_owner|research:broken,infantry:2', troops: 10, neighbors: [] },
      DEU: { provinceId: 'DEU', ownerId: 'p_owner|research:10|infantry:2', troops: 10, neighbors: [] },
      FRA: { provinceId: 'FRA', ownerId: 'p_other', troops: '2', neighbors: ['SWE'] },
      ESP: { provinceId: 'ESP', ownerId: 'p_owner', troops: Number.MAX_SAFE_INTEGER, neighbors: [] },
      ITA: { provinceId: 'ITA', ownerId: 'p_owner', troops: -1, neighbors: [] },
      PRT: { provinceId: 'PRT', ownerId: 'p_owner', troops: 2.5, neighbors: [] },
      ZZZ: { provinceId: 'legacy-id', ownerId: 'p_owner', troops: 50, neighbors: ['YYY'] },
      YYY: { provinceId: 'YYY', ownerId: 'p_enemy', troops: 1, neighbors: ['ZZZ'] },
      OVR: { provinceId: 'OVR', ownerId: `p_owner|infantry:${Number.MAX_SAFE_INTEGER},tank:${Number.MAX_SAFE_INTEGER},carrier:${Number.MAX_SAFE_INTEGER}`, troops: 5, neighbors: ['OVD'] },
      OVD: { provinceId: 'OVD', ownerId: 'p_enemy', troops: 1, neighbors: ['OVR'] },
      AAA_0: { provinceId: 'AAA_0', ownerId: 'p_owner', troops: 2, neighbors: [] },
      AAA_1: { provinceId: 'AAA_1', ownerId: 'p_other', troops: 3, neighbors: [] },
      BBB_0: { provinceId: 'BBB_0', ownerId: 'p_owner', troops: 2, neighbors: [] },
      JPN: { provinceId: 'JPN', ownerId: null, troops: 0, playable: true, neighbors: ['BGR'] },
      KOR: { provinceId: 'KOR', ownerId: null, troops: 0, playable: true, neighbors: ['BGR'] },
      BGR: { provinceId: 'BGR', ownerId: 'p_empty', troops: 0, playable: true, neighbors: ['ROU'] },
      ROU: { provinceId: 'ROU', ownerId: 'p_other', troops: 5, neighbors: ['BGR'] }
    } }));
  port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const p = socket.address().port; socket.close(() => resolve(p)); });
  });
  child = spawn(process.execPath, ['--require', shim, 'server.js'], { cwd: path.join(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: stateFile, ENABLE_GAME_LOOP: 'false' }, stdio: 'ignore' });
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
  child = undefined;
  directory = undefined;
});

test('malformed and oversized JSON receive structured errors without state changes', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const route of ['/api/join', '/api/actions/recruit', '/api/actions/attack', '/api/actions/unit-deploy', '/api/actions/research']) {
    const result = await request('POST', route, '{"broken":');
    expect(result.status).toBe(400);
    expect(result.data).toEqual({ error: 'Invalid JSON body' });
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
  const oversized = await request('POST', '/api/actions/research', JSON.stringify({ data: 'x'.repeat(110000) }));
  expect(oversized.status).toBe(413);
  expect(oversized.data).toEqual({ error: 'JSON body too large' });
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
});

test('invalid join requests do not create players or change saved state', async () => {
  const before = (await request('GET', '/api/game')).data;
  const playersBefore = (await request('GET', '/api/players')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  const registrationsBefore = fs.existsSync(registrationMarker) ? fs.readFileSync(registrationMarker, 'utf8') : '';
  for (const [body, status] of [
    [{ name: 'Tester', country: '__proto__' }, 400],
    [{ name: 'Tester', country: 'constructor' }, 400],
    [{ name: 'Tester', country: ['JPN'] }, 400],
    [{ name: 'Tester', country: 'missing' }, 400],
    [{ name: {}, country: 'JPN' }, 400],
    [{ name: ['Tester'], country: 'JPN' }, 400],
    [{ name: 'Tester', country: 'BGR' }, 409]
  ]) {
    const result = await request('POST', '/api/join', JSON.stringify(body));
    expect(result.status).toBe(status);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect((await request('GET', '/api/players')).data).toEqual(playersBefore);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
    expect(fs.existsSync(registrationMarker) ? fs.readFileSync(registrationMarker, 'utf8') : '').toBe(registrationsBefore);
  }
  const valid = await request('POST', '/api/join', JSON.stringify({ name: 'Tester', country: 'JPN' }));
  expect(valid.status).toBe(200);
  expect(valid.data.player).toMatchObject({ name: 'Tester', country: 'JPN' });
  expect(fs.readFileSync(registrationMarker, 'utf8')).toBe(`${registrationsBefore}registration\n`);
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.JPN.ownerId).toBe(valid.data.player.ownerId);
});

test('research rejects inherited and malformed province identifiers without mutation', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const provinceId of ['__proto__', 'constructor', ['SWE']]) {
    const result = await request('POST', '/api/actions/research', JSON.stringify({ provinceId, targetUnit: 'INFANTRY' }));
    expect(result.status).toBe(400);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
});

test('resource collection rejects unknown and inherited province keys without mutating state', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const provinceId of ['__proto__', 'constructor', 'missing', ['SWE']]) {
    const result = await request('POST', '/api/actions/resource', JSON.stringify({ provinceId }));
    expect(result.status).toBe(400);
    expect(result.data).toEqual({ error: 'Invalid province' });
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
});

test('attack rejects malformed troop counts on either side without mutation', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  expect((await request('GET', '/api/actions/attack?province=SWE')).data.targets).toEqual(['GBR']);
  expect((await request('GET', '/api/actions/attack?province=FRA')).data.targets).toEqual([]);
  for (const [attackerProvinceId, defenderProvinceId] of [['SWE', 'FRA'], ['FRA', 'SWE']]) {
    const result = await request('POST', '/api/actions/attack', JSON.stringify({ attackerProvinceId, defenderProvinceId }));
    expect(result.status).toBe(400);
    expect(result.data).toMatchObject({ success: false, error: 'Invalid troop count in combat' });
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
});

test('attack rejects unsafe calculated casualties without changing state or save', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  const result = await request('POST', '/api/actions/attack', JSON.stringify({ attackerProvinceId: 'OVR', defenderProvinceId: 'OVD' }));
  expect(result.status).toBe(400);
  expect(result.data).toMatchObject({ success: false, error: 'Invalid combat result' });
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
});

test('attack persists attacker casualties when a saved province ID differs from its map key', async () => {
  const before = (await request('GET', '/api/game')).data;
  const response = await request('POST', '/api/actions/attack', JSON.stringify({ attackerProvinceId: 'ZZZ', defenderProvinceId: 'YYY' }));
  expect(response.status).toBe(200);
  expect(response.data.conquered).toBe(true);
  expect(response.data.casualties).toBeGreaterThan(0);
  const after = (await request('GET', '/api/game')).data;
  expect(after.provinces.ZZZ.troops).toBe(before.provinces.ZZZ.troops - response.data.casualties);
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.ZZZ.troops).toBe(after.provinces.ZZZ.troops);
});

test('attack with no troops returns an error without changing state or revision', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  const result = await request('POST', '/api/actions/attack', JSON.stringify({ attackerProvinceId: 'BGR', defenderProvinceId: 'ROU' }));
  expect(result.status).toBe(400);
  expect(result.data).toEqual({ success: false, error: 'Attacker has no troops' });
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
});

test('persisted actions advance the revision observed by another polling client', async () => {
  let observed = (await request('GET', '/api/game')).data;
  expect(observed.revision).toBe(4);
  for (const [route, body] of [
    ['/api/actions/recruit', { provinceId: 'SWE' }],
    ['/api/actions/research', { provinceId: 'FIN', targetUnit: 'INFANTRY' }],
    ['/api/actions/unit-deploy', { provinceId: 'SWE', unitType: 'INFANTRY', count: 2 }]
  ]) {
    const result = await request('POST', route, JSON.stringify(body));
    expect(result.status).toBe(200);
    const next = (await request('GET', '/api/game')).data;
    expect(next.revision).toBeGreaterThan(observed.revision);
    expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).revision).toBe(next.revision);
    observed = next;
  }
});

test('supplied invalid credentials cannot fall back to anonymous mutations', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const [route, body] of [
    ['/api/actions/recruit', { provinceId: 'SWE' }],
    ['/api/actions/attack', { attackerProvinceId: 'SWE', defenderProvinceId: 'GBR' }],
    ['/api/actions/unit-deploy', { provinceId: 'SWE', unitType: 'INFANTRY', count: 2 }],
    ['/api/actions/research', { provinceId: 'SWE', targetUnit: 'INFANTRY' }],
    ['/api/actions/resource', { provinceId: 'SWE' }],
    ['/api/actions/naval-spawn', { provinceId: 'SWE', unitType: 'corvette' }],
    ['/api/actions/end-turn', {}]
  ]) {
    for (const invalid of ['', null, 0, 'not-a-session']) {
      const result = await request('POST', route, JSON.stringify({ ...body, sessionId: invalid }));
      expect(result.status).toBe(401);
      expect((await request('GET', '/api/game')).data).toEqual(before);
      expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
    }
    for (const authorization of ['Basic invalid', 'Bearer', 'Bearer not-a-session']) {
      const result = await request('POST', route, JSON.stringify(body), { Authorization: authorization });
      expect(result.status).toBe(401);
      expect((await request('GET', '/api/game')).data).toEqual(before);
      expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
    }
  }
});

test('valid session tokens reach ownership checks and conflicting credentials are rejected', async () => {
  const joined = await request('POST', '/api/join', JSON.stringify({ name: 'Tester', country: 'JPN' }));
  expect(joined.status).toBe(200);
  const token = joined.data.sessionId;
  expect(typeof token).toBe('string');
  const body = { provinceId: 'SWE' };
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  const header = await request('POST', '/api/actions/recruit', JSON.stringify(body), { Authorization: `Bearer ${token}` });
  expect(header.status).toBe(403);
  const field = await request('POST', '/api/actions/recruit', JSON.stringify({ ...body, sessionId: token }));
  expect(field.status).toBe(403);
  const foreignResource = await request('POST', '/api/actions/resource', JSON.stringify({ ...body, sessionId: token }));
  expect(foreignResource.status).toBe(403);
  const both = await request('POST', '/api/actions/recruit', JSON.stringify({ ...body, sessionId: token }), { Authorization: `Bearer ${token}` });
  expect(both.status).toBe(403);
  const conflict = await request('POST', '/api/actions/recruit', JSON.stringify({ ...body, sessionId: token }), { Authorization: 'Bearer another-token' });
  expect(conflict.status).toBe(401);
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
});

test('naval spawn checks province IDs, supplied sessions and ownership before calling the engine', async () => {
  const first = await request('POST', '/api/join', JSON.stringify({ name: 'One', country: 'JPN' }));
  const second = await request('POST', '/api/join', JSON.stringify({ name: 'Two', country: 'KOR' }));
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const provinceId of ['__proto__', 'constructor', ['JPN']]) {
    expect((await request('POST', '/api/actions/naval-spawn', JSON.stringify({ provinceId, unitType: 'corvette' }))).status).toBe(400);
  }
  const foreign = await request('POST', '/api/actions/naval-spawn', JSON.stringify({ provinceId: 'JPN', unitType: 'corvette', sessionId: second.data.sessionId }));
  expect(foreign.status).toBe(403);
  const own = await request('POST', '/api/actions/naval-spawn', JSON.stringify({ provinceId: 'JPN', unitType: 'corvette', sessionId: first.data.sessionId }));
  expect(own.status).toBe(400);
  expect(own.data.error).toMatch(/only spawn in ocean/);
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
});

test('end turn accepts valid credentials and rejects conflicting credentials', async () => {
  const joined = await request('POST', '/api/join', JSON.stringify({ name: 'Tester', country: 'JPN' }));
  const token = joined.data.sessionId;
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  const conflict = await request('POST', '/api/actions/end-turn', JSON.stringify({ sessionId: token }), { Authorization: 'Bearer another-token' });
  expect(conflict.status).toBe(401);
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  const result = await request('POST', '/api/actions/end-turn', JSON.stringify({ sessionId: token }));
  expect(result.status).toBe(200);
  expect(result.data).toMatchObject({ newTurn: before.turn + 1, newDay: before.day + 1, phase: 'combat' });
});

test('supplied credentials authorize attack discovery only for the owning player', async () => {
  const first = await request('POST', '/api/join', JSON.stringify({ name: 'One', country: 'JPN' }));
  const second = await request('POST', '/api/join', JSON.stringify({ name: 'Two', country: 'KOR' }));
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  const own = await request('GET', '/api/actions/attack?province=JPN', undefined, { Authorization: `Bearer ${first.data.sessionId}` });
  expect(own.status).toBe(200);
  expect(own.data.targets).toEqual(['BGR']);
  const foreign = await request('GET', '/api/actions/attack?province=JPN', undefined, { Authorization: `Bearer ${second.data.sessionId}` });
  expect(foreign.status).toBe(403);
  for (const authorization of ['Basic invalid', 'Bearer', 'Bearer not-a-session']) {
    expect((await request('GET', '/api/actions/attack?province=JPN', undefined, { Authorization: authorization })).status).toBe(401);
  }
  const anonymous = await request('GET', '/api/actions/attack?province=JPN');
  expect(anonymous.status).toBe(200);
  expect(anonymous.data.targets).toEqual(['BGR']);
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
});

test('supplied sessions restrict deployment and research to the owning player', async () => {
  const first = await request('POST', '/api/join', JSON.stringify({ name: 'One', country: 'JPN' }));
  const second = await request('POST', '/api/join', JSON.stringify({ name: 'Two', country: 'KOR' }));
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const [route, body] of [
    ['/api/actions/unit-deploy', { provinceId: 'JPN', unitType: 'INFANTRY', count: 2 }],
    ['/api/actions/research', { provinceId: 'JPN', targetUnit: 'INFANTRY' }]
  ]) {
    const foreign = await request('POST', route, JSON.stringify(body), { Authorization: `Bearer ${second.data.sessionId}` });
    expect(foreign.status).toBe(403);
    const conflict = await request('POST', route, JSON.stringify({ ...body, sessionId: first.data.sessionId }), { Authorization: 'Bearer another-token' });
    expect(conflict.status).toBe(401);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
  const deploy = await request('POST', '/api/actions/unit-deploy', JSON.stringify({ provinceId: 'JPN', unitType: 'INFANTRY', count: 2 }), { Authorization: `Bearer ${first.data.sessionId}` });
  expect(deploy.status).toBe(200);
  const research = await request('POST', '/api/actions/research', JSON.stringify({ provinceId: 'JPN', targetUnit: 'INFANTRY', sessionId: first.data.sessionId }));
  expect(research.status).toBe(200);
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  expect(saved.provinces.JPN.ownerId).toContain('infantry:2');
  expect(saved.provinces.JPN.ownerId).toContain('research:2');
});

test('a newly joined player can recruit and attack from their own province', async () => {
  const joined = await request('POST', '/api/join', JSON.stringify({ name: 'Tester', country: 'JPN' }));
  expect(joined.status).toBe(200);
  const token = joined.data.sessionId;
  const recruit = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId: 'JPN' }), { Authorization: `Bearer ${token}` });
  expect(recruit.status).toBe(200);
  expect(recruit.data.troops).toBe(3);
  const deploy = await request('POST', '/api/actions/unit-deploy', JSON.stringify({ provinceId: 'JPN', unitType: 'INFANTRY', count: 10 }));
  expect(deploy.status).toBe(200);
  const attack = await request('POST', '/api/actions/attack', JSON.stringify({ attackerProvinceId: 'JPN', defenderProvinceId: 'BGR' }), { Authorization: `Bearer ${token}` });
  expect(attack.status).toBe(200);
  expect(attack.data).toMatchObject({ winner: 'JPN', conquered: true });
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  expect(saved.provinces.BGR.ownerId.split('|')[0]).toBe(joined.data.player.ownerId);
});

test.each(['country_AAA', 'aaa'])('recruitment rejects ambiguous legacy alias %s without changing state', async provinceId => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  const result = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId }));
  expect(result.status).toBe(400);
  expect(result.data).toEqual({ error: 'Ambiguous province ID' });
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
});

test.each(['country_BBB', 'bbb'])('recruitment retains an unambiguous legacy alias %s', async provinceId => {
  const result = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId }));
  expect(result.status).toBe(200);
  expect(result.data).toMatchObject({ provinceId: 'BBB_0', troops: 3 });
});

test('recruitment accepts an exact province ID even when a legacy alias is ambiguous', async () => {
  const exact = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId: 'AAA_0' }));
  expect(exact.status).toBe(200);
  expect(exact.data).toMatchObject({ provinceId: 'AAA_0', troops: 3 });
});

test('recruitment rejects inherited and malformed province keys without mutation', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const provinceId of ['__proto__', 'constructor', ['SWE']]) {
    const result = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId }));
    expect(result.status).toBe(400);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
  const valid = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId: 'swe' }));
  expect(valid.status).toBe(200);
  expect(valid.data).toMatchObject({ provinceId: 'SWE', troops: 3 });
});

test('recruitment rejects invalid stored troop counts and preserves state', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const provinceId of ['FRA', 'ESP', 'ITA']) {
    const result = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId }));
    expect(result.status).toBe(400);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
  const valid = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId: 'SWE' }));
  expect(valid.status).toBe(200);
  expect(valid.data.troops).toBe(3);
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.SWE.troops).toBe(3);
  const fractional = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId: 'PRT' }));
  expect(fractional.status).toBe(200);
  expect(fractional.data.troops).toBe(3.5);
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.PRT.troops).toBe(3.5);
});

test('rejects malformed deployment counts and identifiers without changing state', async () => {
  const before = (await request('GET', '/api/game')).data;
  const fileBefore = fs.readFileSync(stateFile, 'utf8');
  const invalid = [
    '{"provinceId":"SWE","unitType":"INFANTRY","count":0.5}',
    '{"provinceId":"SWE","unitType":"INFANTRY","count":0}',
    '{"provinceId":"SWE","unitType":"INFANTRY","count":-1}',
    '{"provinceId":"SWE","unitType":"INFANTRY","count":9007199254740992}',
    '{"provinceId":"SWE","unitType":"INFANTRY","count":1e309}',
    '{"provinceId":["SWE"],"unitType":"INFANTRY","count":1}',
    '{"provinceId":"__proto__","unitType":"INFANTRY","count":1}',
    '{"provinceId":"constructor","unitType":"INFANTRY","count":1}',
    '{"provinceId":"SWE","unitType":{},"count":1}'
  ];
  for (const body of invalid) {
    const result = await request('POST', '/api/actions/unit-deploy', body);
    expect(result.status).toBe(400);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(fileBefore);
  }
});

test('deployed infantry affects the actual attack endpoint', async () => {
  const deploy = await request('POST', '/api/actions/unit-deploy', JSON.stringify({ provinceId: 'SWE', unitType: 'INFANTRY', count: 10 }));
  expect(deploy.status).toBe(200);
  const attack = await request('POST', '/api/actions/attack', JSON.stringify({ attackerProvinceId: 'SWE', defenderProvinceId: 'GBR' }));
  expect(attack.status).toBe(200);
  expect(attack.data).toMatchObject({ winner: 'SWE', conquered: true });
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.GBR.ownerId.split('|')[0]).toBe('p_owner');
  const afterCombat = (await request('GET', '/api/game')).data.provinces.GBR.troops;
  expect(Number.isInteger(afterCombat)).toBe(false);
  const recruit = await request('POST', '/api/actions/recruit', JSON.stringify({ provinceId: 'GBR' }));
  expect(recruit.status).toBe(200);
  expect(recruit.data.troops).toBe(afterCombat + 1);
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.GBR.troops).toBe(afterCombat + 1);
});

test('a valid integer deployment still succeeds', async () => {
  const result = await request('POST', '/api/actions/unit-deploy', JSON.stringify({ provinceId: 'SWE', unitType: 'INFANTRY', count: 2 }));
  expect(result.status).toBe(200);
  expect(result.data).toMatchObject({ success: true, provinceId: 'SWE', unitType: 'INFANTRY', deployed: 2, totalCount: 2 });
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.SWE.ownerId).toBe('p_owner|infantry:2');
});

test('deployment preserves unrelated roster entries and metadata', async () => {
  const result = await request('POST', '/api/actions/unit-deploy', JSON.stringify({ provinceId: 'NOR', unitType: 'INFANTRY', count: 2 }));
  expect(result.status).toBe(200);
  expect(result.data).toMatchObject({ deployed: 2, totalCount: 2 });
  const ownerId = 'p_owner|mystery:7,infantry:2|research:3';
  expect((await request('GET', '/api/game')).data.provinces.NOR.ownerId).toBe(ownerId);
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.NOR.ownerId).toBe(ownerId);
});

test('adding a new entry preserves other sections and existing deployment limits', async () => {
  const added = await request('POST', '/api/actions/unit-deploy', JSON.stringify({ provinceId: 'FIN', unitType: 'INFANTRY', count: 2 }));
  expect(added.status).toBe(200);
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.FIN.ownerId).toBe('p_owner|research:3,infantry:2|mystery:7');
  const capped = await request('POST', '/api/actions/unit-deploy', JSON.stringify({ provinceId: 'DNK', unitType: 'infantry', count: 50 }));
  expect(capped.status).toBe(200);
  expect(capped.data).toMatchObject({ deployed: 10, totalCount: 12 });
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.DNK.ownerId).toBe('p_owner|INFANTRY:12,artillery:1');
});

test('ambiguous and malformed target entries are rejected without changing state', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const [provinceId, error] of [['ISL', 'Invalid or ambiguous unit roster'], ['EST', 'Invalid or ambiguous unit roster'], ['LVA', 'Invalid owner roster']]) {
    const result = await request('POST', '/api/actions/unit-deploy', JSON.stringify({ provinceId, unitType: 'INFANTRY', count: 5 }));
    expect(result.status).toBe(400);
    expect(result.data.error).toBe(error);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
});

test('research advances the existing level without discarding roster data', async () => {
  const result = await request('POST', '/api/actions/research', JSON.stringify({ provinceId: 'NOR', targetUnit: 'INFANTRY' }));
  expect(result.status).toBe(200);
  expect(result.data).toMatchObject({ success: true, previousLevel: 3, currentLevel: 4 });
  const ownerId = 'p_owner|mystery:7,infantry:0|research:4';
  expect((await request('GET', '/api/game')).data.provinces.NOR.ownerId).toBe(ownerId);
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.NOR.ownerId).toBe(ownerId);
});

test('research adds a missing level without losing units and respects the existing maximum', async () => {
  const first = await request('POST', '/api/actions/research', JSON.stringify({ provinceId: 'DNK', targetUnit: 'INFANTRY' }));
  expect(first.status).toBe(200);
  expect(first.data).toMatchObject({ success: true, previousLevel: 1, currentLevel: 2 });
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).provinces.DNK.ownerId).toBe('p_owner|research:2|INFANTRY:2,artillery:1');
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  const before = (await request('GET', '/api/game')).data;
  const max = await request('POST', '/api/actions/research', JSON.stringify({ provinceId: 'DEU', targetUnit: 'INFANTRY' }));
  expect(max.data).toMatchObject({ success: false, currentLevel: 10 });
  expect((await request('GET', '/api/game')).data).toEqual(before);
  expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
});

test('invalid or ambiguous research metadata is rejected without mutation', async () => {
  const before = (await request('GET', '/api/game')).data;
  const savedBefore = fs.readFileSync(stateFile, 'utf8');
  for (const [provinceId, error] of [['LTU', 'Invalid or ambiguous research level'], ['POL', 'Invalid or ambiguous research level'], ['LVA', 'Invalid owner roster']]) {
    const result = await request('POST', '/api/actions/research', JSON.stringify({ provinceId, targetUnit: 'INFANTRY' }));
    expect(result.status).toBe(400);
    expect(result.data.error).toBe(error);
    expect((await request('GET', '/api/game')).data).toEqual(before);
    expect(fs.readFileSync(stateFile, 'utf8')).toBe(savedBefore);
  }
});
