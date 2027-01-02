'use strict';

const MapGeometry = require('../public/js/map-geometry');
const SeaPassages = require('../public/js/sea-passages');
const UnitRouting = require('../public/js/unit-routing');
const provinces = require('../assets/provinces-8857.json').features;
const seaZones = require('../assets/sea-zones.json');
const districts = require('../assets/city-districts.json');

const featureById = new Map(provinces.map(feature => [feature.code, feature]));

test('Saint-Augustin passage endpoints stay in their districts and its waypoint stays in sea-16-13', () => {
  const passage = SeaPassages.passages.saintAugustin;
  expect(passage).toBeDefined();
  if (!passage) return;

  const saintAugustin = featureById.get('CAN_r36cf');
  const stJohns = featureById.get('CAN_5');
  const seaZone = seaZones.find(zone => zone.id === 'sea-16-13');
  expect(saintAugustin?.country).toBe('CAN');
  expect(stJohns?.country).toBe('CAN');
  expect(seaZone).toBeDefined();
  expect(MapGeometry.geometryContains(saintAugustin.geometry, ...passage.displayEndpoints[0])).toBe(true);
  expect(MapGeometry.geometryContains(stJohns.geometry, ...passage.displayEndpoints[1])).toBe(true);
  expect(MapGeometry.geometryContains(seaZone.geometry, ...passage.projected)).toBe(true);
  expect(provinces.some(feature => MapGeometry.geometryContains(feature.geometry, ...passage.projected))).toBe(false);
});

test('Great Lakes freshwater navigation is not inferred from city land adjacency or ocean zones', () => {
  const toronto = districts.CAN_3;
  const chicago = districts.USA_4;
  expect(toronto.city).toBe('Toronto');
  expect(chicago.city).toBe('Chicago');
  expect(Object.values(districts).some(district => district.city === 'Montreal')).toBe(false);

  const state = { provinces: {
    CAN_3: { countryId: 'CAN', neighbors: [...toronto.neighbors] },
    USA_4: { countryId: 'USA', neighbors: [...chicago.neighbors] }
  }, units: [] };
  const landNeighborsBefore = Object.fromEntries(Object.entries(state.provinces).map(([id, province]) => [id, [...province.neighbors]]));
  const seaZonesBefore = structuredClone(seaZones);

  expect(UnitRouting.canTraverse(state, 'player', 'CAN_3', 'USA_4')).toBe(false);
  expect(UnitRouting.canTraverse(state, 'player', 'USA_4', 'CAN_3')).toBe(false);
  expect(Object.fromEntries(Object.entries(state.provinces).map(([id, province]) => [id, province.neighbors]))).toEqual(landNeighborsBefore);
  expect(seaZones).toEqual(seaZonesBefore);
});
