'use strict';

const fs = require('fs');
const path = require('path');
const { buildUnitCandidates } = require('../src/unit-database-validator');
const source = fs.readFileSync(path.join(__dirname, '..', 'references', 'military-unit-database.txt'), 'utf8');

test('assembles all 43 source candidates without writing or filling unspecified values', () => {
  const candidates = buildUnitCandidates(source);
  expect(candidates).toHaveLength(43);
  expect(new Set(candidates.map(unit => unit.name)).size).toBe(43);
  const motorized = candidates.find(unit => unit.name === 'MOTORIZED INFANTRY');
  expect(motorized.attributes).toEqual({ class: 'Soft', hp: 30, speed: 1.2, sight: 48 });
  expect(motorized.combat.Hard).toEqual({ atk: 4.6, def: 5.8 });
  expect(motorized.combat).not.toHaveProperty('Sub');
  expect(motorized.terrain).toEqual([
    { terrain: 'Urban', percent: 35, stat: 'DEF' },
    { terrain: 'Mountain', percent: -25, stat: 'ATK' }
  ]);
  expect(motorized.capabilities).toContain('Capture territory');
  expect(motorized.sourceText).toContain('General-purpose infantry, occupation and urban defence.');
  const air = candidates.find(unit => unit.name === 'AIRMOBILE INFANTRY');
  expect(air.attributes.groundSpeed).toBe(0.12);
  expect(air.attributes).not.toHaveProperty('speed');
});

test('rejects incomplete or damaged source before producing candidate definitions', () => {
  expect(() => buildUnitCandidates('')).toThrow(/43 source units/i);
  expect(() => buildUnitCandidates(source.replace('HP: 30', 'HP: invalid'))).toThrow(/invalid numeric field: HP/i);
  expect(() => buildUnitCandidates(source.replace('HP: 30', ''))).toThrow(/missing or invalid base attributes/i);
  expect(() => buildUnitCandidates(source.replace('Capabilities:', 'Unavailable:'))).toThrow(/missing capabilities/i);
});

test('rejects unknown unit classes and negative sight, range or radius', () => {
  expect(() => buildUnitCandidates(source.replace('Class: Soft', 'Class: Imaginary'))).toThrow(/invalid base attributes/i);
  expect(() => buildUnitCandidates(source.replace('Sight: 48', 'Sight: -48'))).toThrow(/invalid base attributes/i);
  expect(() => buildUnitCandidates(source.replace('Sight: 48', 'Sight: 48\nRange: -1'))).toThrow(/invalid base attributes/i);
  expect(() => buildUnitCandidates(source.replace('Sight: 48', 'Sight: 48\nRadius: -1'))).toThrow(/invalid base attributes/i);
});
