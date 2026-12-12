'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

test('persistence simulations leave no fixture files behind', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'persistence-fixture-check-'));
  try {
    const result = spawnSync(process.execPath, [require.resolve('jest/bin/jest'), '--runInBand', '--no-cache', 'test/persistence-crash.test.js'], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, TMPDIR: directory },
      encoding: 'utf8',
      timeout: 30000
    });
    expect(result.status).toBe(0);
    expect(fs.readdirSync(directory).filter(name => name.startsWith('qwenrisk-') || name.startsWith('persistence-simulation-'))).toEqual([]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 35000);
