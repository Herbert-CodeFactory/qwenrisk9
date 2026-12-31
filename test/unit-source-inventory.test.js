'use strict';

const fs = require('fs');
const path = require('path');
const { extractUnitBlocks } = require('../src/unit-database-validator');

const source = fs.readFileSync(path.join(__dirname, '..', 'references', 'military-unit-database.txt'), 'utf8');

test('inventories all source unit blocks, including parenthesized aircraft names', () => {
  const blocks = extractUnitBlocks(source);
  expect(blocks).toHaveLength(43);
  expect(new Set(blocks.map(block => block.name)).size).toBe(43);
  const motorized = blocks.find(block => block.name === 'MOTORIZED INFANTRY');
  expect(motorized.class).toBe('Soft');
  expect(motorized.text).toContain('HP: 30');
  expect(motorized.text).toContain('Capture territory');
  expect(motorized.text).not.toContain('MECHANIZED INFANTRY');
  const awacs = blocks.find(block => block.name === 'AIRBORNE WARNING AND CONTROL SYSTEM (AWACS)');
  expect(awacs.class).toBe('Fixed');
  expect(awacs.text).toContain('Radius: 1800');
  expect(blocks.some(block => block.name === 'MILITARY UNIT DATABASE')).toBe(false);
});

test('rejects duplicate unit names instead of silently overwriting one', () => {
  const unit = '------------------------------------------------------------\nTEST UNIT\n------------------------------------------------------------\nClass: Soft\nHP: 30\n';
  expect(() => extractUnitBlocks(unit + unit)).toThrow(/duplicate/i);
});
