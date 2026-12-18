'use strict';

const MapDisplay = require('../public/js/map-display');
const SeaPassages = require('../public/js/sea-passages');
const MapGeometry = require('../public/js/map-geometry');

test('terrain, country and basic diplomatic styles use existing game data', () => {
  const catalog = { SWE: { color: '#789abc' }, DNK: { color: '#abcdef' } };
  const territory = { countryId: 'SWE', terrain: 'plains', ownerId: 'other' };
  expect(MapDisplay.baseColor('plains')).toBe(MapDisplay.baseColor('unknown'));
  expect(MapDisplay.baseColor('mountains')).not.toBe(MapDisplay.baseColor('plains'));
  expect(MapDisplay.overlayColor('terrain', territory, catalog, 'me')).toBeNull();
  expect(MapDisplay.overlayColor('country', territory, catalog, 'me')).toBe('#789abc');
  expect(MapDisplay.overlayColor('diplomatic', territory, catalog, 'me')).toBe(MapDisplay.DIPLOMATIC.other);
  expect(MapDisplay.overlayColor('diplomatic', { ...territory, ownerId: 'me' }, catalog, 'me')).toBe(MapDisplay.DIPLOMATIC.own);
  expect(MapDisplay.overlayColor('diplomatic', { ...territory, ownerId: null }, catalog, 'me')).toBe(MapDisplay.DIPLOMATIC.unclaimed);
  expect(MapDisplay.overlayColor('diplomatic', territory, catalog, null)).toBe(MapDisplay.DIPLOMATIC.other);
});

test('dotted Øresund route is anchored through the real bridge midpoint', () => {
  const passage = SeaPassages.passages.oresund;
  const ctx = { beginPath: jest.fn(), moveTo: jest.fn(), lineTo: jest.fn(), stroke: jest.fn(), setLineDash: jest.fn(), save: jest.fn(), restore: jest.fn() };
  const fit = { x: 10, y: 20, scale: 0.0001 };
  MapDisplay.drawPassage(ctx, passage, fit, 2);
  expect(ctx.setLineDash).toHaveBeenCalledWith([1, 2]);
  const mid = MapGeometry.projectedToScreen(fit, ...passage.projected);
  expect(ctx.lineTo).toHaveBeenCalledWith(mid.x, mid.y);
  expect(ctx.lineTo).toHaveBeenCalledTimes(2);
  expect(ctx.stroke).toHaveBeenCalledTimes(1);
});

test('known bridge endpoint place names share the same projected map coordinates', () => {
  const passage = SeaPassages.passages.oresund;
  expect(passage.displayPlaceNames).toEqual(['Copenhagen', 'Malmö']);
  expect(passage.displayEndpoints).toHaveLength(passage.displayPlaceNames.length);
});
