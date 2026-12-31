'use strict';

const fs = require('fs');
const path = require('path');
const { extractUnitBlocks, parseUnitScalars } = require('../src/unit-database-validator');

const source = fs.readFileSync(path.join(__dirname, '..', 'references', 'military-unit-database.txt'), 'utf8');
const blocks = extractUnitBlocks(source);
const find = name => blocks.find(block => block.name === name);

test('extracts documented base attributes without inventing optional values', () => {
  expect(parseUnitScalars(find('MOTORIZED INFANTRY'))).toEqual({
    class: 'Soft', hp: 30, speed: 1.2, sight: 48
  });
  expect(parseUnitScalars(find('AIRMOBILE INFANTRY'))).toEqual({
    class: 'Soft', hp: 30, groundSpeed: 0.12, sight: 48
  });
  expect(parseUnitScalars(find('AIRBORNE WARNING AND CONTROL SYSTEM (AWACS)'))).toEqual({
    class: 'Fixed', hp: 20, speed: 10.8, sight: 38, radius: 1800
  });
});

test('all 43 source entries have finite HP and sight plus documented speed', () => {
  for (const block of blocks) {
    const values = parseUnitScalars(block);
    expect(values.class).toBe(block.class);
    expect(Number.isFinite(values.hp)).toBe(true);
    expect(Number.isFinite(values.sight)).toBe(true);
    expect(Number.isFinite(values.speed ?? values.groundSpeed)).toBe(true);
  }
});

test('rejects malformed or repeated scalar fields rather than guessing', () => {
  for (const text of ['Class: Soft\nHP: nope', 'Class: Soft\nHP: 30x', 'Class: Soft\nHP: 30\nHP: 40']) {
    expect(() => parseUnitScalars({ text })).toThrow();
  }
});
