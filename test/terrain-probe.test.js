'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadWindow, indexAt, probe } = require('../scripts/probe-terrain-route');

test('loads a little-endian diagnostic window and measures a route', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'terrain-probe-'));
  try {
    fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify({ width: 2, height: 1, bounds: [0, 0, 2, 1], elevationEncoding: 'float32-le', landEncoding: 'uint8', nodata: -9999 }));
    const values = Buffer.alloc(8); values.writeFloatLE(0, 0); values.writeFloatLE(100, 4);
    fs.writeFileSync(path.join(dir, 'elevation.f32'), values);
    fs.writeFileSync(path.join(dir, 'land.u8'), Buffer.from([1, 1]));
    const grid = loadWindow(dir);
    expect(indexAt(grid, 0.5, 0.5)).toBe(0);
    expect(indexAt(grid, 1.5, 0.5)).toBe(1);
    const flat = probe(grid, 0, 1, 0), weighted = probe(grid, 0, 1, 5);
    expect(weighted.weightedCostKm).toBeGreaterThan(flat.weightedCostKm);
    expect(weighted.ascentM).toBe(100);
    expect(() => indexAt(grid, 2, 0.5)).toThrow('Endpoint outside window');
    fs.writeFileSync(path.join(dir, 'land.u8'), Buffer.from([1]));
    expect(() => loadWindow(dir)).toThrow('Incomplete terrain window');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
