'use strict';
const { geometryContains } = require('../public/js/map-geometry');
const districts = require('../assets/city-districts.json');
const canonicalZones = require('../assets/sea-zones-canonical.json');

test('subdivision preserves every canonical non-target zone geometry and unrelated metadata', () => {
  const zones = require('../assets/sea-zones.json');
  const byId = new Map(zones.map(zone => [zone.id, zone]));
  const targets = new Set(['baltic-9', 'north-sea', 'sea-18-17', 'sea-15-18']);
  expect(canonicalZones).toHaveLength(443);
  expect(zones).toHaveLength(458);
  for (const source of canonicalZones) {
    if (targets.has(source.id)) continue;
    const output = byId.get(source.id);
    expect(output).toBeDefined();
    const { neighbors: sourceNeighbors, ...sourceMetadata } = source;
    const { neighbors: outputNeighbors, ...outputMetadata } = output;
    expect(outputMetadata).toEqual(sourceMetadata);
    const affected = sourceNeighbors.some(neighbor => targets.has(neighbor));
    if (!affected) {
      expect(outputNeighbors).toEqual(sourceNeighbors);
    } else {
      const preservedNeighbors = sourceNeighbors.filter(neighbor => !targets.has(neighbor)).sort();
      const outputUnchanged = outputNeighbors.filter(neighbor => !targets.has(neighbor) &&
        !['baltic-9-west', 'north-sea-1', 'north-sea-2', 'north-sea-3', 'north-sea-4', 'north-sea-5', 'north-sea-6',
          'sea-18-17-1', 'sea-18-17-2', 'sea-18-17-3', 'sea-15-18-ligurian', 'sea-15-18-tyrrhenian',
          'sea-15-18-adriatic', 'sea-15-18-aegean', 'sea-15-18-east-basin'].includes(neighbor)).sort();
      expect(outputUnchanged).toEqual(preservedNeighbors);
    }
  }
});

test('Åland passages use distinct west/east zones and blockades stay passage-local', () => {
  const zones = require('../assets/sea-zones.json');
  const byId = new Map(zones.map(zone => [zone.id, zone]));
  const { passages, isBlocked } = require('../public/js/sea-passages');
  expect(passages.alandWest.seaZoneId).toBe('baltic-9-west');
  expect(passages.alandEast.seaZoneId).toBe('baltic-9');
  for (const passage of [passages.alandWest, passages.alandEast]) {
    expect(geometryContains(byId.get(passage.seaZoneId).geometry, ...passage.projected)).toBe(true);
  }
  expect(byId.get('baltic-9-west').neighbors).toContain('baltic-9');
  expect(byId.get('baltic-9').neighbors).toContain('baltic-9-west');
  const ship = { typeId: 'destroyer', ownerId: 'navy', hp: 5, status: 'idle',
    seaZoneId: 'baltic-9-west', blockadePassageId: passages.alandWest.id };
  const state = { units: [ship] };
  expect(isBlocked(state, passages.alandWest, 'other')).toBe(true);
  expect(isBlocked(state, passages.alandEast, 'other')).toBe(false);
  ship.blockadePassageId = passages.alandEast.id;
  expect(isBlocked(state, passages.alandWest, 'other')).toBe(false);
  expect(isBlocked(state, passages.alandEast, 'other')).toBe(false);
  ship.seaZoneId = 'baltic-9';
  expect(isBlocked(state, passages.alandWest, 'other')).toBe(false);
  expect(isBlocked(state, passages.alandEast, 'other')).toBe(true);
});

test('sea zones have unique offshore anchors, eleven Baltic sectors and reciprocal borders outside the infantry graph', () => {
  const zones = require('../assets/sea-zones.json');
  const land = require('../assets/provinces-8857.json').features;
  const baltic = zones.filter(z => z.region === 'Baltic');
  expect(baltic).toHaveLength(11);
  expect(zones).toHaveLength(458);
  expect(zones.map(z => z.id)).toEqual(expect.arrayContaining(['skagerrak-north', 'skagerrak-north-1', 'skagerrak-north-2', 'skagerrak-north-3']));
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
  expect(west.neighbors).toContain('baltic-9-west');
  expect(ids.get('baltic-9-west').neighbors).toContain(west.id);
  expect(east.neighbors).toEqual(expect.arrayContaining(['baltic-9-west', 'baltic-9']));
  expect(ids.get('baltic-9-west').neighbors).toContain(east.id);
  expect(ids.get('baltic-9').neighbors).toContain(east.id);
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
  expect(ids.get('norwegian-sea').neighbors).toEqual(['baltic-8', 'skagerrak-north', 'skagerrak-north-3', 'sea-19-17']);
  expect(west.neighbors).toEqual(['baltic-7-east', 'baltic-9-west']);
  // Skagerrak is split horizontally by the east-west line through its
  // anchor (58.0°N): Southern (57.0°N) and Northern (64.0°N) at the same
  // longitude. The northern half is further split into coastal bands
  // along Norway's west coast at 60/64/66°N: -1 (58-60) reaches
  // Kattegat/North Sea, -2 (60-64) reaches North Sea/sea-18-17,
  // skagerrak-north (64-66) reaches the Norwegian Sea, and -3 (66+)
  // reaches the Norwegian Sea/sea-19-17; the bands chain in that order.
  const south = ids.get('skagerrak'), north = ids.get('skagerrak-north');
  expect(south.name).toBe('Southern Skagerrak');
  expect(north.name).toBe('Northern Skagerrak');
  expect(Math.abs(south.anchor[0] - north.anchor[0])).toBeLessThan(60000); // same longitude, projected x varies with latitude
  expect(south.anchor[1]).toBeLessThan(north.anchor[1]);
  expect(south.geometry.type).toBe('Polygon');
  expect(south.neighbors).toContain('skagerrak-north-1');
  expect(south.neighbors).toContain('kattegat');
  expect(south.neighbors).toContain('north-sea');
  expect(south.neighbors).toContain('oresund');
  expect(south.neighbors).not.toContain('sea-18-17');
  const bands = ['skagerrak-north-1', 'skagerrak-north-2', 'skagerrak-north', 'skagerrak-north-3'];
  for (const id of bands) expect(['Polygon', 'MultiPolygon']).toContain(ids.get(id).geometry.type);
  expect(ids.get('skagerrak-north-1').neighbors).toEqual(['kattegat', 'skagerrak', 'skagerrak-north-2', 'north-sea-5', 'north-sea-6']);
  expect(ids.get('skagerrak-north-2').neighbors).toEqual(['skagerrak-north-1', 'skagerrak-north', 'north-sea-6', 'sea-18-17-3']);
  expect(north.neighbors).toEqual(['norwegian-sea', 'skagerrak-north-2', 'skagerrak-north-3']);
  expect(ids.get('skagerrak-north-3').neighbors).toEqual(['norwegian-sea', 'skagerrak-north', 'sea-19-17']);
});

test('North Sea and S18 sectors are valid, anchored, reciprocal chains', () => {
  const zones = require('../assets/sea-zones.json');
  const byId = new Map(zones.map(zone => [zone.id, zone]));
  const families = [
    ['north-sea-1', 'north-sea-2', 'north-sea-3', 'north-sea-4', 'north-sea', 'north-sea-5', 'north-sea-6'],
    ['sea-18-17-1', 'sea-18-17-2', 'sea-18-17', 'sea-18-17-3']
  ];
  expect(families[0].map(id => byId.get(id).name)).toEqual([
    'Southern North Sea', 'Southern-Central North Sea', 'South-Central North Sea',
    'Central North Sea South', 'North Sea Central-West', 'North-Central North Sea', 'Northern North Sea'
  ]);
  expect(families[1].map(id => byId.get(id).name)).toEqual([
    'Greenland Sea', 'Iceland Sea', 'Norwegian Sea', 'Eastern Norwegian Sea'
  ]);
  for (const chain of families) for (let i = 0; i < chain.length; i++) {
    const zone = byId.get(chain[i]);
    expect(['Polygon', 'MultiPolygon']).toContain(zone.geometry.type);
    expect(geometryContains(zone.geometry, ...zone.anchor)).toBe(true);
    if (i > 0) expect(zone.neighbors).toContain(chain[i - 1]);
    if (i + 1 < chain.length) expect(zone.neighbors).toContain(chain[i + 1]);
  }
  const northAnchors = families[0].map(id => byId.get(id).anchor[1]);
  const s18Anchors = families[1].map(id => byId.get(id).anchor[0]);
  expect(northAnchors.every((value, i) => i === 0 || northAnchors[i - 1] < value)).toBe(true);
  expect(s18Anchors.every((value, i) => i === 0 || s18Anchors[i - 1] < value)).toBe(true);
});

test('P19 keeps Messina in the stable Ionian id and its six sectors form the expected connected graph', () => {
  const zones = require('../assets/sea-zones.json');
  const byId = new Map(zones.map(zone => [zone.id, zone]));
  const ids = ['sea-15-18-ligurian', 'sea-15-18-tyrrhenian', 'sea-15-18',
    'sea-15-18-adriatic', 'sea-15-18-aegean', 'sea-15-18-east-basin'];
  const passage = require('../public/js/sea-passages').passages.messina;
  expect(passage.seaZoneId).toBe('sea-15-18');
  expect(byId.get('sea-15-18').name).toBe('Ionian Sea');
  expect(geometryContains(byId.get(passage.seaZoneId).geometry, ...passage.projected)).toBe(true);
  for (const id of ids) {
    expect(byId.has(id)).toBe(true);
    expect(geometryContains(byId.get(id).geometry, ...byId.get(id).anchor)).toBe(true);
  }
  expect(ids.map(id => byId.get(id).name)).toEqual([
    'Ligurian Sea', 'Tyrrhenian Sea', 'Ionian Sea', 'Adriatic Sea', 'Aegean Sea',
    'Mediterranean Sea Eastern Basin'
  ]);
  expect(ids.map(id => byId.get(id).neighbors)).toEqual([
    ['sea-15-17', 'sea-15-18-tyrrhenian', 'sea-15-18', 'sea-15-18-adriatic'],
    ['sea-15-17', 'sea-15-18-ligurian', 'sea-15-18'],
    ['sea-15-18-ligurian', 'sea-15-18-tyrrhenian', 'sea-15-18-adriatic',
      'sea-15-18-aegean', 'sea-15-18-east-basin'],
    ['sea-15-18-ligurian', 'sea-15-18'],
    ['sea-16-20', 'sea-15-18', 'sea-15-18-east-basin'],
    ['sea-14-20', 'sea-15-18', 'sea-15-18-aegean']
  ]);
  for (const [a, b] of [['sea-15-18-ligurian', 'sea-15-18-tyrrhenian'],
    ['sea-15-18-ligurian', 'sea-15-18-adriatic'], ['sea-15-18-tyrrhenian', 'sea-15-18'],
    ['sea-15-18', 'sea-15-18-adriatic'], ['sea-15-18', 'sea-15-18-aegean'],
    ['sea-15-18', 'sea-15-18-east-basin'], ['sea-15-18-aegean', 'sea-15-18-east-basin']]) {
    expect(byId.get(a).neighbors).toContain(b);
    expect(byId.get(b).neighbors).toContain(a);
  }
});
