'use strict';

// Independent, line-oriented source oracle for the in-memory candidates.
// This does not read candidate.sourceText or call any production parsing helper.
const fs = require('fs');
const path = require('path');
const { buildUnitCandidates } = require('../src/unit-database-validator');
const source = fs.readFileSync(path.join(__dirname, '..', 'references', 'military-unit-database.txt'), 'utf8');

function sourceOracle(text) {
  const lines = text.split(/\r?\n/);
  const units = [];
  const scalarKeys = {
    Class: 'class', HP: 'hp', Speed: 'speed', 'Ground speed': 'groundSpeed',
    Sight: 'sight', Range: 'range', Radius: 'radius'
  };
  for (let i = 3; i < lines.length; i++) {
    if (!lines[i].startsWith('Class: ') || !/^-+$/.test(lines[i - 1])) continue;
    const unit = { name: lines[i - 2], attributes: {}, combat: {}, terrain: [], capabilities: [] };
    let section = '';
    while (i < lines.length && !/^[-=]{10,}$/.test(lines[i])) {
      const line = lines[i++];
      if (!line.trim()) continue;
      if (!/^\s/.test(line)) {
        const colon = line.indexOf(':');
        if (colon < 0) continue;
        const label = line.slice(0, colon);
        const value = line.slice(colon + 1).trim();
        if (Object.hasOwn(scalarKeys, label)) {
          unit.attributes[scalarKeys[label]] = label === 'Class' ? value : Number(value);
        } else {
          section = label;
        }
      } else if (section === 'Combat') {
        const entry = line.trim();
        if (entry === 'No direct combat damage.') continue;
        const colon = entry.indexOf(':');
        const numbers = entry.slice(colon + 1).split('/').map(value => Number(value.trim()));
        expect(colon).toBeGreaterThan(0);
        expect(numbers).toHaveLength(2);
        expect(numbers.every(Number.isFinite)).toBe(true);
        unit.combat[entry.slice(0, colon)] = { atk: numbers[0], def: numbers[1] };
      } else if (section === 'Terrain') {
        const entry = line.trim();
        if (entry === 'Neutral') continue;
        const colon = entry.indexOf(':');
        const percentSign = entry.indexOf('%', colon);
        expect(colon).toBeGreaterThan(0);
        expect(percentSign).toBeGreaterThan(colon);
        const percent = Number(entry.slice(colon + 1, percentSign).trim());
        expect(Number.isFinite(percent)).toBe(true);
        unit.terrain.push({ terrain: entry.slice(0, colon), percent, stat: entry.slice(percentSign + 1).trim() });
      } else if (section === 'Capabilities') {
        unit.capabilities.push(line.trim());
      }
    }
    units.push(unit);
  }
  return units;
}

test('all candidate identities and explicit scalar, combat, terrain and capability values match source', () => {
  const expected = sourceOracle(source);
  expect(expected).toHaveLength(43);
  expect(new Set(expected.map(unit => unit.name)).size).toBe(43);
  const actual = buildUnitCandidates(source).map(({ sourceText, ...unit }) => unit);
  expect(actual).toEqual(expected);
});

test('the comparison catches a modified combat value', () => {
  const expected = sourceOracle(source);
  const actual = buildUnitCandidates(source).map(({ sourceText, ...unit }) => unit);
  actual[0].combat.Soft.atk += 1;
  expect(actual).not.toEqual(expected);
});
