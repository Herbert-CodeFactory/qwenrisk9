'use strict';

const UnitCapabilities = require('../public/js/unit-capabilities');

test('legacy infantry IDs resolve to the documented Motorized Infantry capability', () => {
  expect(UnitCapabilities.displayName('infantry')).toBe('Motorized Infantry');
  expect(UnitCapabilities.displayName('motorized-infantry')).toBe('Motorized Infantry');
  expect(UnitCapabilities.canCapture('infantry')).toBe(true);
  expect(UnitCapabilities.canCapture('motorized-infantry')).toBe(true);
  expect(UnitCapabilities.isRecruitable('infantry')).toBe(true);
});

test('documented capture roles stay distinct without exposing unfinished recruitment', () => {
  expect(UnitCapabilities.canCapture('airmobile-infantry')).toBe(true);
  expect(UnitCapabilities.canCapture('national-guard')).toBe(true);
  expect(UnitCapabilities.canCapture('special-forces')).toBe(false);
  expect(UnitCapabilities.canCapture('armor')).toBe(false);
  expect(UnitCapabilities.isRecruitable('airmobile-infantry')).toBe(false);
  expect(UnitCapabilities.isRecruitable('national-guard')).toBe(false);
});
