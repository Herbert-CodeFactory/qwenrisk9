'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const script = path.join(__dirname, '..', 'scripts', 'export-unit-candidates.js');
let directory;

beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'candidate-export-')); });
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

test('prints a versioned candidate database without writing files', () => {
  const result = spawnSync(process.execPath, [script], { cwd: directory, encoding: 'utf8' });
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
  const output = JSON.parse(result.stdout);
  expect(output.schemaVersion).toBe(1);
  expect(output.status).toBe('candidate');
  expect(output.units).toHaveLength(43);
  const infantry = output.units.find(unit => unit.name === 'MOTORIZED INFANTRY');
  expect(infantry.attributes.hp).toBe(30);
  expect(infantry.combat.Hard).toEqual({ atk: 4.6, def: 5.8 });
  expect(infantry.capabilities).toContain('Capture territory');
  expect(fs.readdirSync(directory)).toEqual([]);
});

test('invalid source fails without emitting a partial JSON document', () => {
  const input = path.join(directory, 'invalid.txt');
  fs.writeFileSync(input, 'invalid source');
  const result = spawnSync(process.execPath, [script, input], { cwd: directory, encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(/43 source units/i);
  expect(result.stdout).toBe('');
  expect(fs.readdirSync(directory)).toEqual(['invalid.txt']);
});

test('rejects unexpected arguments instead of silently ignoring them', () => {
  const result = spawnSync(process.execPath, [script, 'first', 'second'], { cwd: directory, encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(/usage/i);
  expect(result.stdout).toBe('');
});
