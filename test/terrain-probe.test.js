'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadWindow, indexAt, probe } = require('../scripts/probe-terrain-route');

test('loads a little-endian diagnostic window and measures a route', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'terrain-probe-'));
  try {
    fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify({ width: 2, height: 1, bounds: [0, 0, 2, 1], elevationEncoding: 'float32-le', landEncoding: 'uint8', edgeEncoding: 'uint8-east-south', territoryEncoding: 'uint16-le-one-based', territories: ['SWE', 'NOR'], anchorProjection: 'EPSG:8857', anchorConnectors: { SWE: { index: 0, geographic: [0.5, 0.5], projected: [10, 20] } }, nodata: -9999 }));
    const values = Buffer.alloc(8); values.writeFloatLE(0, 0); values.writeFloatLE(100, 4);
    fs.writeFileSync(path.join(dir, 'elevation.f32'), values);
    fs.writeFileSync(path.join(dir, 'land.u8'), Buffer.from([1, 1]));
    fs.writeFileSync(path.join(dir, 'east.u8'), Buffer.from([0, 0]));
    fs.writeFileSync(path.join(dir, 'south.u8'), Buffer.from([0, 0]));
    fs.writeFileSync(path.join(dir, 'territory.u16'), Buffer.from([1, 0, 2, 0]));
    const grid = loadWindow(dir);
    expect(grid.territories).toEqual(['SWE', 'NOR']);
    expect(grid.anchors).toEqual({ SWE: { index: 0, geographic: [0.5, 0.5], projected: [10, 20] } });
    expect(probe(grid, 0, 1, 5)).toBeNull();
    fs.writeFileSync(path.join(dir, 'east.u8'), Buffer.from([1, 0]));
    const connectedGrid = loadWindow(dir);
    expect(indexAt(connectedGrid, 0.5, 0.5)).toBe(0);
    expect(indexAt(connectedGrid, 1.5, 0.5)).toBe(1);
    const flat = probe(connectedGrid, 0, 1, 0), weighted = probe(connectedGrid, 0, 1, 5);
    expect(weighted.weightedCostKm).toBeGreaterThan(flat.weightedCostKm);
    expect(weighted.ascentM).toBe(100);
    expect(probe(connectedGrid, 1, 0, 0).cells).toBe(2);
    fs.writeFileSync(path.join(dir, 'east.u8'), Buffer.from([2, 0]));
    expect(() => loadWindow(dir)).toThrow('Invalid terrain edges');
    fs.writeFileSync(path.join(dir, 'east.u8'), Buffer.from([1]));
    expect(() => loadWindow(dir)).toThrow('Invalid terrain edges');
    fs.writeFileSync(path.join(dir, 'east.u8'), Buffer.from([1, 0]));
    fs.writeFileSync(path.join(dir, 'territory.u16'), Buffer.from([1, 0, 3, 0]));
    expect(() => loadWindow(dir)).toThrow('Invalid terrain territories');
    fs.writeFileSync(path.join(dir, 'territory.u16'), Buffer.from([1, 0]));
    expect(() => loadWindow(dir)).toThrow('Invalid terrain territories');
    fs.writeFileSync(path.join(dir, 'territory.u16'), Buffer.from([1, 0, 2, 0]));
    const metadataPath = path.join(dir, 'metadata.json');
    const metadata = JSON.parse(fs.readFileSync(metadataPath));
    metadata.anchorConnectors.SWE.index = 1;
    fs.writeFileSync(metadataPath, JSON.stringify(metadata));
    expect(() => loadWindow(dir)).toThrow('Invalid terrain anchors');
    metadata.anchorConnectors.SWE.index = 0;
    metadata.anchorConnectors.SWE.geographic = [1.5, 0.5];
    fs.writeFileSync(metadataPath, JSON.stringify(metadata));
    expect(() => loadWindow(dir)).toThrow('Invalid terrain anchors');
    expect(() => indexAt(grid, 2, 0.5)).toThrow('Endpoint outside window');
    fs.writeFileSync(path.join(dir, 'land.u8'), Buffer.from([1]));
    expect(() => loadWindow(dir)).toThrow('Incomplete terrain window');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
