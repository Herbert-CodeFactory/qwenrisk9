'use strict';

const fs = require('fs');
const path = require('path');
const { extractUnitBlocks, parseUnitTerrain } = require('../src/unit-database-validator');
const source = fs.readFileSync(path.join(__dirname, '..', 'references', 'military-unit-database.txt'), 'utf8');
const blocks = extractUnitBlocks(source);
const find = name => blocks.find(block => block.name === name);

test('reads documented signed attack and defense terrain modifiers', () => {
  expect(parseUnitTerrain(find('MOTORIZED INFANTRY'))).toEqual([
    { terrain: 'Urban', percent: 35, stat: 'DEF' },
    { terrain: 'Mountain', percent: -25, stat: 'ATK' }
  ]);
});

test('preserves multiple distinct coastal modifiers and effective maximum HP', () => {
  expect(parseUnitTerrain(find('ATTACK SUBMARINE'))).toEqual([
    { terrain: 'High seas', percent: 25, stat: 'ATK' },
    { terrain: 'Coastal waters', percent: -25, stat: 'ATK' },
    { terrain: 'Coastal waters', percent: -50, stat: 'effective maximum HP' }
  ]);
});

test('neutral terrain has no explicit modifiers', () => {
  expect(parseUnitTerrain(find('AIRBORNE WARNING AND CONTROL SYSTEM (AWACS)'))).toEqual([]);
});

test('rejects invalid, missing, mixed neutral and duplicate terrain entries', () => {
  expect(() => parseUnitTerrain({ text: 'Terrain:\n  Urban: +2% ARMOR\n' })).toThrow(/invalid terrain/i);
  expect(() => parseUnitTerrain({ text: 'Role:\n  Something\n' })).toThrow(/missing terrain/i);
  expect(() => parseUnitTerrain({ text: 'Terrain:\n  Neutral\n  Urban: +2% ATK\n' })).toThrow(/invalid terrain/i);
  expect(() => parseUnitTerrain({ text: 'Terrain:\n  Urban: +2% ATK\n  Urban: -5% ATK\n' })).toThrow(/duplicate terrain/i);
});

test('accepts terrain sections in all 43 inventoried units', () => {
  expect(blocks).toHaveLength(43);
  for (const block of blocks) expect(() => parseUnitTerrain(block)).not.toThrow();
});
