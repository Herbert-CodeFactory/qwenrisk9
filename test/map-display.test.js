'use strict';

const MapDisplay = require('../public/js/map-display');
const SeaPassages = require('../public/js/sea-passages');
const MapGeometry = require('../public/js/map-geometry');

test('land tints balance dark and light flags without flattening hue differences', () => {
  const sweden = MapDisplay.landTint('#005293');
  const finland = MapDisplay.landTint('#79a8c9');
  expect(sweden).not.toEqual(finland);
  expect(Number(sweden.match(/\d+/g)[2]) - Number(finland.match(/\d+/g)[2])).toBeGreaterThan(60);
  for (const tint of [sweden,finland]) {
    const [r,g,b] = tint.match(/\d+/g).map(Number);
    expect(b).toBeGreaterThan(r);
    expect(Math.abs(.3*r + .59*g + .11*b - 104)).toBeLessThan(1);
  }
});

test('land palette keeps blue ownership distinct from green forest and tempers saturated red', () => {
  const rgb = hex => MapDisplay.landTint(hex).match(/\d+/g).map(Number);
  const [r,g,b] = rgb('#005293');
  expect(b-g).toBeGreaterThan(115);
  expect(g-r).toBeLessThan(30);
  const [red,green,blue] = rgb('#c8102e');
  expect(red-green).toBeLessThan(125);
  expect(red-blue).toBeGreaterThan(50);
  expect(rgb('#777777')).toEqual([104,104,104]);
});

test('terrain, country and basic diplomatic styles use existing game data', () => {
  const catalog = { SWE: { color: '#789abc' }, DNK: { color: '#abcdef' } };
  const territory = { countryId: 'SWE', terrain: 'plains', ownerId: 'other' };
  expect(MapDisplay.baseColor('plains')).toBe(MapDisplay.baseColor('unknown'));
  expect(MapDisplay.baseColor('mountains')).not.toBe(MapDisplay.baseColor('plains'));
  const owners = new Map([['other', 'DNK']]);
  expect(MapDisplay.overlayColor('terrain', territory, catalog, owners)).toBeNull();
  expect(MapDisplay.overlayColor('country', territory, catalog, owners)).toBe('#005293');
  expect(MapDisplay.overlayColor('diplomatic', territory, catalog, owners)).toBe('#c8102e');
  expect(MapDisplay.overlayColor('diplomatic', { ...territory, ownerId: null }, catalog, owners)).toBe('#005293');
});

test('political paint follows control and leaves unpainted terrain alone', () => {
  const p = {countryId:'SWE',ownerId:'n'};
  const owners = new Map([['n','NOR']]);
  const catalog = {SWE:{color:'#005293'}, NOR:{color:'#ba0c2f'}};
  const ink = mode => MapDisplay.politicalInk(mode,p,catalog,owners);
  expect(ink('terrain')).toBeNull();
  expect(ink('diplomatic')).not.toBe(ink('country'));
  expect(ink('diplomatic')).toBe(MapDisplay.politicalInk('country',{countryId:'NOR'},catalog,owners));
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

test('Suez passage display includes the canal corridor waypoint chain', () => {
  const passage = SeaPassages.passages.suezCanal;
  const ctx = { beginPath: jest.fn(), moveTo: jest.fn(), lineTo: jest.fn(), stroke: jest.fn(), setLineDash: jest.fn(), save: jest.fn(), restore: jest.fn() };
  MapDisplay.drawPassage(ctx, passage, { x: 0, y: 0, scale: 1 }, 1);
  expect(passage.displayWaypoints.length).toBeGreaterThan(6);
  expect(ctx.lineTo).toHaveBeenCalledTimes(passage.displayWaypoints.length + 1);
  for (const [x, y] of passage.displayWaypoints) expect(ctx.lineTo).toHaveBeenCalledWith(x, -y);
});

test('passage endpoints are geographic markers, not provisional city objects', () => {
  for (const passage of Object.values(SeaPassages.passages)) {
    expect(passage.displayPlaceNames).toBeUndefined();
    expect(passage.displayEndpoints).toHaveLength(2);
  }
});

test('crossing endpoints meet their mapped country polygons', () => {
  const world = require('../assets/world-basemap-8857.json');
  for (const passage of Object.values(SeaPassages.passages)) {
    passage.countries.forEach((country, index) => {
      const feature = world.features.find(item => item.code === country);
      expect(MapGeometry.geometryContains(feature.geometry, ...passage.displayEndpoints[index])).toBe(true);
    });
  }
});

test('only round vertices between two sea edges, with bounded displacement', () => {
  const ring = [[0,0],[10000,0],[10000,20000],[0,20000],[0,0]];
  const sea = new WeakSet([ring[3],ring[0]]);
  expect(MapDisplay.coastCut(ring,1,sea)).toBe(0);
  expect(MapDisplay.coastCut(ring,3,sea)).toBe(0);
  expect(MapDisplay.coastCut(ring,0,sea)).toBe(2400);
  expect(MapDisplay.coastCut([[0,0],[10,0],[0,10],[0,0]],0,{has:()=>true})).toBeLessThan(4);
});

test('shared borders have a separate inner side per entity and disappear when ownership matches', () => {
  const geometries = {
    A: { geometry: { type: 'Polygon', coordinates: [[[0,0],[1,0],[1,1],[0,1],[0,0]]] } },
    B: { geometry: { type: 'Polygon', coordinates: [[[1,0],[2,0],[2,1],[1,1],[1,0]]] } }
  };
  const borders = MapDisplay.buildBorderGroups(geometries);
  const shared = borders.filter(edge => edge.neighbor);
  expect(shared.map(edge => [edge.id, edge.neighbor, edge.segments.length])).toEqual([['A','B',1], ['B','A',1]]);
  const state = { A: { ownerId: 'playerA' }, B: { ownerId: 'playerB' } };
  expect(shared.every(edge => MapDisplay.isOuterBorder(state, edge.id, edge.neighbor))).toBe(true);
  state.B.ownerId = 'playerA|infantry:2';
  expect(shared.some(edge => MapDisplay.isOuterBorder(state, edge.id, edge.neighbor))).toBe(false);
  state.B.ownerId = null;
  expect(shared.every(edge => MapDisplay.isOuterBorder(state, edge.id, edge.neighbor))).toBe(true);
});
