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

test('discards an old in-flight response after switching games', () => {
  expect(typeof StateVersion.isObsolete).toBe('function');
  const gameA = { id: 'A', revision: 10 };
  const gameB = { id: 'B', revision: 1 };
  expect(StateVersion.isObsolete(gameA, gameB, 'A')).toBe(false);
  expect(StateVersion.isObsolete(gameB, gameA, 'A')).toBe(true);
  expect(StateVersion.isObsolete(gameB, { id: 'B', revision: 2 }, 'A')).toBe(false);
  expect(StateVersion.isObsolete(gameB, { id: 'B', revision: 0 }, 'B')).toBe(true);
});
