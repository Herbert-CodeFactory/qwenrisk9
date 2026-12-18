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

test.each([
  ['clean startup', 'Server started normally\n', 0],
  ['critical startup error', 'Uncaught Exception: broken startup\n', 1]
])('CI log check detects %s', (_name, logText, expectedStatus) => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ci-log-check-'));
  try {
    const logfile = path.join(dir, 'server.log');
    fs.writeFileSync(logfile, logText);
    const result = spawnSync(process.execPath, [require.resolve('jest/bin/jest'), '--runInBand',
      'tests/ci.test.js', '-t', 'Server logs contain no critical errors'], {
      cwd: path.join(__dirname, '..'), env: { ...process.env, TEST_PORT: '12345', TEST_SERVER_LOG: logfile },
      encoding: 'utf8', timeout: 30000
    });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(expectedStatus);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}, 35000);
