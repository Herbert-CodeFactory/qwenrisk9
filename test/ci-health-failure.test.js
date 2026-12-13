'use strict';

const net = require('net');
const path = require('path');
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
