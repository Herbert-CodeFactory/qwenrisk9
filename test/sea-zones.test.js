'use strict';
const { geometryContains } = require('../public/js/map-geometry');
const districts = require('../assets/city-districts.json');
test('sea zones have unique offshore anchors, ten Baltic sectors and reciprocal borders outside the infantry graph', () => {
  const zones = require('../assets/sea-zones.json');
  const land = require('../assets/provinces-8857.json').features;
  const baltic = zones.filter(z => z.region === 'Baltic');
  expect(baltic).toHaveLength(10);
  expect(zones).toHaveLength(438);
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
    expect(half.neighbors).toContain('baltic-8');
    expect(half.neighbors).toContain('baltic-9');
    expect(ids.get('baltic-8').neighbors).toContain(half.id);
    expect(ids.get('baltic-9').neighbors).toContain(half.id);
  }
  // Only the western half keeps the Skagerrak / open-sea (T18) edges.
  expect(west.neighbors).toContain('skagerrak');
  expect(east.neighbors).not.toContain('skagerrak');
});
