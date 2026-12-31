'use strict';

const MapGeometry = require('../public/js/map-geometry');
const SeaPassages = require('../public/js/sea-passages');
const provinces = require('../assets/provinces-8857.json').features;
const seaZones = require('../assets/sea-zones.json');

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
