'use strict';

const fs = require('fs');
const path = require('path');
const { extractUnitBlocks, parseUnitCapabilities } = require('../src/unit-database-validator');
const source = fs.readFileSync(path.join(__dirname, '..', 'references', 'military-unit-database.txt'), 'utf8');
const blocks = extractUnitBlocks(source);
const find = name => blocks.find(block => block.name === name);

test('preserves the full ordered source capability text without inferring rules', () => {
  expect(parseUnitCapabilities(find('MOTORIZED INFANTRY'))).toEqual([
    'Capture territory',
    'Low radar signature',
    'Strategic airlift through research',
    'Ranged mortar attack through research',
    'Maximum upgraded mortar range: 24'
  ]);
  expect(parseUnitCapabilities(find('SPECIAL FORCES'))).toContain('Cannot capture territory');
});

test('the six source units with the capture capability match the specification', () => {
  const captureNames = blocks.filter(block => parseUnitCapabilities(block).includes('Capture territory')).map(block => block.name);
  expect(captureNames).toEqual([
    'MOTORIZED INFANTRY', 'MECHANIZED INFANTRY', 'NAVAL INFANTRY',
    'AIRMOBILE INFANTRY', 'NATIONAL GUARD', 'MOUNTAIN INFANTRY'
  ]);
});

test('rejects missing, duplicate, empty and unindented capability sections', () => {
  expect(() => parseUnitCapabilities({ text: 'Role:\n  Anything\n' })).toThrow(/missing capabilities/i);
  expect(() => parseUnitCapabilities({ text: 'Capabilities:\nRole:\n' })).toThrow(/empty capabilities/i);
  expect(() => parseUnitCapabilities({ text: 'Capabilities:\n  A\nCapabilities:\n  B\n' })).toThrow(/duplicate capabilities/i);
  expect(() => parseUnitCapabilities({ text: 'Capabilities:\nno indentation\n' })).toThrow(/invalid capability/i);
});

test('extracts nonempty capabilities for all 43 source units', () => {
  expect(blocks).toHaveLength(43);
  for (const block of blocks) expect(parseUnitCapabilities(block).length).toBeGreaterThan(0);
});
