'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('capture module can be loaded by a normal Node process', () => {
  const result = spawnSync(process.execPath, ['-e', "require('./src/capture-system.js')"], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8'
  });
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
});
