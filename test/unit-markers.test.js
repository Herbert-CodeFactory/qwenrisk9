'use strict';

const { layoutMarkers, hitMarker, markersInRect, movementPath, drawBanner } = require('../public/js/unit-markers');

const anchor = id => ({ SWE: { x: 100, y: 80 }, NOR: { x: 200, y: 80 } }[id] || null);
const view = { x: 0, y: 0, scale: 1 };

test('groups friendly units in a territory and exposes each distinct unit ID', () => {
  const units = [
    { id: 'b', ownerId: 'player', provinceId: 'SWE', status: 'idle' },
    { id: 'a', ownerId: 'player', provinceId: 'SWE', status: 'idle' }
  ];
  const markers = layoutMarkers(units, anchor, view, 0, 1);
  expect(markers).toHaveLength(1);
  expect(markers[0].unitIds).toEqual(['a', 'b']);
  expect(hitMarker(markers, markers[0].x, markers[0].y - 5).unitIds).toEqual(['a', 'b']);
  expect(hitMarker(markers, 300, 300)).toBeNull();
});

test('keeps independently moving units targetable along their interpolated path', () => {
  const units = [
    { id: 'a', ownerId: 'player', provinceId: 'SWE', status: 'idle' },
    { id: 'b', ownerId: 'player', provinceId: 'SWE', status: 'moving', movement: { to: 'NOR', startedAt: 0, arrivesAt: 1000 } }
  ];
  const markers = layoutMarkers(units, anchor, { x: 20, y: 10, scale: 2 }, 500, 1);
  expect(markers).toHaveLength(2);
  expect(markers.find(m => m.unitIds.includes('b'))).toMatchObject({ x: 320, y: 170, unitIds: ['b'] });
  expect(hitMarker(markers, 320, 165).unitIds).toEqual(['b']);
});

test('separates opposing stacks in the same territory and scales hitboxes for small canvases', () => {
  const units = [
    { id: 'a', ownerId: 'A', provinceId: 'SWE', status: 'idle' },
    { id: 'b', ownerId: 'B', provinceId: 'SWE', status: 'idle' }
  ];
  const markers = layoutMarkers(units, anchor, view, 0, 2);
  expect(markers).toHaveLength(2);
  expect(markers[0].x).not.toBe(markers[1].x);
  for (const marker of markers) expect(hitMarker(markers, marker.x, marker.y - 5).unitIds).toEqual(marker.unitIds);
});

test('drag selection includes every marker whose visible hitbox intersects the rectangle', () => {
  const units = [
    { id: 'a', ownerId: 'player', provinceId: 'SWE', status: 'idle' },
    { id: 'b', ownerId: 'player', provinceId: 'SWE', status: 'idle' },
    { id: 'c', ownerId: 'player', provinceId: 'NOR', status: 'idle' }
  ];
  const markers = layoutMarkers(units, anchor, view, 0, 1);
  expect(markersInRect(markers, { x: 110, y: 82 }, { x: 90, y: 65 }).map(m => m.unitIds)).toEqual([['a', 'b']]);
  expect(markersInRect(markers, { x: 0, y: 0 }, { x: 300, y: 100 }).flatMap(m => m.unitIds)).toEqual(['a', 'b', 'c']);
  expect(markersInRect(markers, { x: 300, y: 300 }, { x: 310, y: 310 })).toEqual([]);
});

test('moving-unit path starts at its interpolated marker and includes remaining steps', () => {
  const unit = { id: 'a', ownerId: 'player', provinceId: 'SWE', status: 'moving', movement: { to: 'NOR', remaining: ['SWE'], startedAt: 0, arrivesAt: 1000 } };
  const marker = layoutMarkers([unit], anchor, view, 500, 1)[0];
  expect(movementPath(marker, unit, anchor, view)).toEqual([{ x: 150, y: 80 }, { x: 200, y: 80 }, { x: 100, y: 80 }]);
  expect(movementPath(marker, { ...unit, status: 'idle' }, anchor, view)).toEqual([]);
});

test('follows authoritative timed waypoints and draws only the remaining route', () => {
  const unit = { id: 'a', ownerId: 'player', provinceId: 'SWE', status: 'moving', movement: {
    to: 'NOR', remaining: [], startedAt: 0, arrivesAt: 1000,
    waypoints: [{ x: 100, y: 80, at: 0 }, { x: 120, y: 120, at: 800 }, { x: 200, y: 80, at: 1000 }]
  } };
  const mapPoint = p => ({ x: p.x, y: p.y });
  const marker = layoutMarkers([unit], anchor, view, 400, 1, mapPoint)[0];
  expect(marker).toMatchObject({ x: 110, y: 100 });
  expect(movementPath(marker, unit, anchor, view, 400, mapPoint)).toEqual([
    { x: 110, y: 100 }, { x: 120, y: 120 }, { x: 200, y: 80 }
  ]);
  unit.movement.remaining = ['SWE'];
  unit.movement.remainingWaypoints = [[{ x: 200, y: 80, at: 1000 }, { x: 150, y: 130, at: 1500 }, { x: 100, y: 80, at: 2000 }]];
  expect(movementPath(marker, unit, anchor, view, 400, mapPoint)).toEqual([
    { x: 110, y: 100 }, { x: 120, y: 120 }, { x: 200, y: 80 }, { x: 150, y: 130 }, { x: 100, y: 80 }
  ]);
});

test('does not draw a fabricated direct route for malformed authoritative waypoints', () => {
  const unit = { id: 'a', ownerId: 'player', provinceId: 'SWE', status: 'moving', movement: {
    to: 'NOR', startedAt: 0, arrivesAt: 1000,
    waypoints: [{ x: 100, y: 80, at: 0 }, { x: 150, y: 120, at: 1000 }, { x: 200, y: 80, at: 1000 }]
  } };
  const project = p => ({ x: p.x, y: p.y });
  const marker = layoutMarkers([unit], anchor, view, 500, 1, project)[0];
  expect(marker).toMatchObject({ x: 100, y: 80 });
  expect(movementPath(marker, unit, anchor, view, 500, project)).toEqual([]);
});

test('unit banners identify infantry, show stack size and are selectable', () => {
  const units = [
    { id: 'a', ownerId: 'player', provinceId: 'SWE', typeId: 'infantry', status: 'idle' },
    { id: 'b', ownerId: 'player', provinceId: 'SWE', typeId: 'infantry', status: 'idle' }
  ];
  const marker = layoutMarkers(units, anchor, view, 0, 1)[0];
  expect(marker.typeIds).toEqual(['infantry']);
  expect(hitMarker([marker], marker.x, marker.y - 28)).toBe(marker);
  const calls = [];
  const ctx = new Proxy({}, { get: (obj, key) => obj[key] || ((...args) => calls.push([key, ...args])), set: (obj, key, value) => (obj[key] = value, true) });
  drawBanner(ctx, marker, 1, true);
  expect(calls.some(call => call[0] === 'fillText' && call[1] === '2')).toBe(true);
  expect(calls.filter(call => call[0] === 'lineTo').length).toBeGreaterThanOrEqual(2);
});
