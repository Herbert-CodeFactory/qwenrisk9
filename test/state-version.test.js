'use strict';

const fs = require('fs');
const path = require('path');
let StateVersion;
beforeAll(() => {
  const modulePath = path.join(__dirname, '../public/js/state-version.js');
  expect(fs.existsSync(modulePath)).toBe(true);
  StateVersion = require(modulePath);
});

test('rejects an older revision for the same game', () => {
  expect(StateVersion.isStale({ id: 'game', revision: 5 }, { id: 'game', revision: 4 })).toBe(true);
  expect(StateVersion.isStale({ id: 'game', revision: 5 }, { id: 'game', revision: 5 })).toBe(false);
  expect(StateVersion.isStale({ id: 'game', revision: 5 }, { id: 'game', revision: 6 })).toBe(false);
});

test('preserves compatibility with different games and legacy missing revisions', () => {
  expect(StateVersion.isStale({ id: 'old', revision: 5 }, { id: 'new', revision: 1 })).toBe(false);
  expect(StateVersion.isStale({ id: 'game' }, { id: 'game', revision: 1 })).toBe(false);
  expect(StateVersion.isStale({ id: 'game', revision: 5 }, { id: 'game' })).toBe(false);
});
