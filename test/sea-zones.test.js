'use strict';
const { geometryContains } = require('../public/js/map-geometry');
const districts = require('../assets/city-districts.json');
test('sea zones have unique offshore anchors, ten Baltic sectors and reciprocal borders outside the infantry graph', () => {
  const zones = require('../assets/sea-zones.json');
  const land = require('../assets/provinces-8857.json').features;
  const baltic = zones.filter(z => z.region === 'Baltic');
  expect(baltic).toHaveLength(10);
  expect(zones).toHaveLength(440);
  expect(zones.length).toBeGreaterThan(100);
  const ids = new Map(zones.map(z => [z.id,z]));
  expect(ids.size).toBe(zones.length);
  for (const zone of zones) {
    expect(districts[zone.id]).toBeUndefined();
    const [x,y] = zone.anchor;
    expect(geometryContains(zone.geometry,x,y)).toBe(true);
    expect(zone.neighbors.length).toBeGreaterThan(0);
    for (const n of zone.neighbors) expect(ids.get(n).neighbors).toContain(zone.id);
  }
  for (const {anchor: [x,y]} of baltic) expect(land.some(p => geometryContains(p.geometry,x,y))).toBe(false);
  for (const id of ['oresund','gibraltar']) expect(ids.has(id)).toBe(true);
  // The Bothnian Sea ("Gulf of Bothnia" on the atlas) is split vertically:
  // two halves at the same latitude, west and east of the former seed, sharing
  // a north-south border, and each still reaching Bothnian Bay and the Åland Sea.
  const west = ids.get('baltic-7'), east = ids.get('baltic-7-east');
  expect(west.name).toBe('Western Bothnian Sea');
  expect(east.name).toBe('Eastern Bothnian Sea');
  expect(west.anchor[1]).toBe(east.anchor[1]);
  expect(west.anchor[0]).toBeLessThan(east.anchor[0]);
  expect(west.neighbors).toContain('baltic-7-east');
  expect(east.neighbors).toContain('baltic-7');
  for (const half of [west, east]) {
    expect(half.neighbors).toContain('baltic-9');
    expect(ids.get('baltic-9').neighbors).toContain(half.id);
  }
  expect(east.neighbors).toContain('baltic-8');
  expect(ids.get('baltic-8').neighbors).toContain(east.id);
  expect(west.neighbors).not.toContain('baltic-8');
  expect(east.neighbors).not.toContain('skagerrak');
  // The western half's disconnected component west/north of Norway (lon
  // 11.3-15.8, lat 65.1-68.7) is now its own province, not Bothnian Sea.
  // The kept Western Bothnian Sea is a single polygon inside the Gulf.
  expect(west.geometry.type).toBe('Polygon');
  const norwegian = ids.get('norwegian-sea');
  expect(norwegian.name).toBe('Norwegian Sea');
  expect(norwegian.region).toBe('Ocean');
  expect(norwegian.geometry.type).toBe('Polygon');
  expect(norwegian.anchor[0]).toBeLessThan(west.anchor[0]);
  expect(norwegian.anchor[1]).toBeGreaterThan(west.anchor[1]);
  expect(norwegian.neighbors).toEqual(['baltic-8', 'skagerrak-north', 'sea-19-17']);
  expect(west.neighbors).toEqual(['baltic-7-east', 'baltic-9']);
  // Skagerrak is split horizontally by the east-west line through its
  // anchor (58.0°N): Southern (57.0°N) and Northern (64.0°N) at the same
  // longitude, sharing a border, both still reaching Kattegat/North Sea.
  const south = ids.get('skagerrak'), north = ids.get('skagerrak-north');
  expect(south.name).toBe('Southern Skagerrak');
  expect(north.name).toBe('Northern Skagerrak');
  expect(Math.abs(south.anchor[0] - north.anchor[0])).toBeLessThan(60000); // same longitude, projected x varies with latitude
  expect(south.anchor[1]).toBeLessThan(north.anchor[1]);
  expect(south.geometry.type).toBe('Polygon');
  expect(south.neighbors).toContain('skagerrak-north');
  expect(north.neighbors).toContain('skagerrak');
  for (const half of [south, north]) {
    expect(half.neighbors).toContain('kattegat');
    expect(half.neighbors).toContain('north-sea');
  }
  expect(south.neighbors).toContain('oresund');
  expect(south.neighbors).not.toContain('sea-18-17');
  expect(north.neighbors).toContain('sea-18-17');
  expect(north.neighbors).toContain('norwegian-sea');
});
