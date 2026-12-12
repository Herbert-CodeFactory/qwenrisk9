'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'src', 'unit-database-validator.js');
let directory;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'unit-validator-test-'));
  fs.mkdirSync(path.join(directory, 'docs'));
  fs.writeFileSync(path.join(directory, 'docs', 'military-unit-database.txt'), 'BROKEN\n');
  fs.writeFileSync(path.join(directory, 'unit-definitions.json'), 'preserve existing file\n');
});

afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

test('importing the validator does not rewrite files or run the CLI', () => {
  const result = spawnSync(process.execPath, ['-e', 'require(process.argv[1])', script], {
    cwd: directory, encoding: 'utf8'
  });
  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
  expect(fs.readFileSync(path.join(directory, 'unit-definitions.json'), 'utf8')).toBe('preserve existing file\n');
});

test('invalid database exits unsuccessfully without replacing an existing export', () => {
  const result = spawnSync(process.execPath, [script], { cwd: directory, encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(fs.readFileSync(path.join(directory, 'unit-definitions.json'), 'utf8')).toBe('preserve existing file\n');
});

test('empty database cannot replace an existing export', () => {
  fs.writeFileSync(path.join(directory, 'docs', 'military-unit-database.txt'), '');
  const result = spawnSync(process.execPath, [script], { cwd: directory, encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(fs.readFileSync(path.join(directory, 'unit-definitions.json'), 'utf8')).toBe('preserve existing file\n');
});

test('current source database cannot replace an existing export while validation fails', () => {
  fs.copyFileSync(path.join(__dirname, '..', 'docs', 'military-unit-database.txt'),
    path.join(directory, 'docs', 'military-unit-database.txt'));
  const result = spawnSync(process.execPath, [script], { cwd: directory, encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('export was not written');
  expect(fs.readFileSync(path.join(directory, 'unit-definitions.json'), 'utf8')).toBe('preserve existing file\n');
});
