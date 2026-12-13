'use strict';

const net = require('net');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawnSync } = require('child_process');

test('CI health check fails when its isolated server is unavailable', async () => {
  const port = await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const available = socket.address().port;
      socket.close(() => resolve(available));
    });
  });
  const result = spawnSync(process.execPath, [require.resolve('jest/bin/jest'), '--runInBand',
    'tests/ci.test.js', '-t', '/api/game returns game state'], {
    cwd: path.join(__dirname, '..'), env: { ...process.env, TEST_PORT: String(port) },
    encoding: 'utf8', timeout: 30000
  });
  expect(result.error).toBeUndefined();
  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(/ECONNREFUSED/);
}, 35000);

test('CI log check fails on a critical error in its isolated server log', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-log-check-'));
  try {
    const log = path.join(dir, 'server.log');
    const shim = path.join(dir, 'protect-live-log.js');
    fs.writeFileSync(log, 'uncaught exception: injected diagnostic\n');
    fs.writeFileSync(shim, `const fs = require('fs'); const read = fs.readFileSync; fs.readFileSync = function(file, ...args) { if (file === '/tmp/server.log') throw new Error('shared log access forbidden'); return read.call(this, file, ...args); };`);
    const result = spawnSync(process.execPath, ['-r', shim, require.resolve('jest/bin/jest'), '--runInBand',
      'tests/ci.test.js', '-t', 'Server logs contain no critical errors'], {
      cwd: path.join(__dirname, '..'), env: { ...process.env, TEST_PORT: '1', TEST_SERVER_LOG: log },
      encoding: 'utf8', timeout: 30000
    });
    expect(result.error).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/uncaught exception/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 35000);
