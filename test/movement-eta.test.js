'use strict';

const ETA = require('../public/js/movement-eta');

test('calculates next waypoint and final ETA from authoritative per-leg timings', () => {
  expect(ETA.routeTimes({ status: 'moving', movement: { to: 'NOR', arrivesAt: 100000, durationMs: 20000, remaining: ['FIN', 'SWE'], remainingDurationsMs: [30000, 40000] } })).toEqual({ nextId: 'NOR', nextAt: 100000, finalId: 'SWE', finalAt: 170000 });
});

test('supports legacy routes and refuses incomplete or invalid timings', () => {
  expect(ETA.routeTimes({ status: 'moving', movement: { to: 'NOR', arrivesAt: 100000, durationMs: 20000, remaining: ['FIN'] } }).finalAt).toBe(120000);
  expect(ETA.routeTimes({ status: 'moving', movement: { to: 'NOR', arrivesAt: 100000, remaining: ['FIN'], remainingDurationsMs: [] } }).finalAt).toBeNull();
  expect(ETA.routeTimes({ status: 'idle' })).toBeNull();
});

test('formats clock times in local time and adds a date for later days', () => {
  const now = new Date(2026, 0, 1, 10, 0).getTime();
  expect(ETA.formatTime(new Date(2026, 0, 1, 14, 44).getTime(), now)).toBe('14:44');
  expect(ETA.formatTime(new Date(2026, 0, 2, 14, 44).getTime(), now)).toMatch(/Jan 2.*14:44/);
  expect(ETA.formatTime(null, now)).toBe('Unknown');
});
