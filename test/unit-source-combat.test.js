'use strict';

const fs = require('fs');
const path = require('path');
const { extractUnitBlocks, parseUnitCombat } = require('../src/unit-database-validator');
const source = fs.readFileSync(path.join(__dirname, '..', 'references', 'military-unit-database.txt'), 'utf8');
const blocks = extractUnitBlocks(source);
const find = name => blocks.find(block => block.name === name);

test('reads documented target-class ATK and DEF values without materializing absent classes', () => {
  expect(parseUnitCombat(find('MOTORIZED INFANTRY'))).toEqual({
    Soft: { atk: 6, def: 7.6 },
    Hard: { atk: 4.6, def: 5.8 },
    Fixed: { atk: 0, def: 0.6 },
    Rotary: { atk: 0, def: 1.2 },
    Building: { atk: 0.2, def: 0 },
    Civilian: { atk: 4, def: 0 }
  });
  expect(parseUnitCombat(find('NAVAL PATROL AIRCRAFT'))).toEqual({
    Surface: { atk: 14, def: 0 }, Sub: { atk: 10, def: 10 }
  });
});

test('records no explicitly listed combat values for non-combat aircraft', () => {
  expect(parseUnitCombat(find('AIRBORNE WARNING AND CONTROL SYSTEM (AWACS)'))).toEqual({});
  expect(parseUnitCombat(find('UNMANNED AERIAL VEHICLE (UAV)'))).toEqual({});
});

test('rejects malformed, unknown and duplicate combat entries', () => {
  expect(() => parseUnitCombat({ text: 'Combat:\n  Soft: 1 / wrong\n' })).toThrow(/invalid combat/i);
  expect(() => parseUnitCombat({ text: 'Combat:\n  Unknown: 1 / 2\n' })).toThrow(/invalid combat/i);
  expect(() => parseUnitCombat({ text: 'Combat:\n  Soft: 1 / 2\n  Soft: 3 / 4\n' })).toThrow(/duplicate/i);
  expect(() => parseUnitCombat({ text: 'Role:\n  Anything\n' })).toThrow(/missing combat/i);
});

test('accepts combat sections in every inventoried unit', () => {
  expect(blocks).toHaveLength(43);
  for (const block of blocks) expect(() => parseUnitCombat(block)).not.toThrow();
});
