const { getAttackTargets, validateAttack } = require('../src/attack-rules');

const provinces = {
  a: { ownerId: 'player1|infantry:2', neighbors: ['b', 'c', 'missing'] },
  b: { ownerId: 'player1|infantry:5', neighbors: ['a'] },
  c: { ownerId: 'player2|', neighbors: ['a'] },
  d: { ownerId: 'player3', neighbors: [] },
  empty: { ownerId: null, neighbors: ['a'] }
};

test('attack discovery excludes friendly and missing neighbors', () => {
  expect(getAttackTargets(provinces, 'a')).toEqual(['c']);
});

test('attack validation rejects non-neighbors and the same owner regardless of unit encoding', () => {
  expect(validateAttack(provinces, 'a', 'd')).toMatchObject({ valid: false });
  expect(validateAttack(provinces, 'a', 'b')).toMatchObject({ valid: false });
  expect(validateAttack(provinces, 'a', 'a')).toMatchObject({ valid: false });
  expect(validateAttack(provinces, 'empty', 'a')).toMatchObject({ valid: false });
  expect(getAttackTargets(provinces, 'empty')).toEqual([]);
  expect(validateAttack(provinces, 'a', 'c')).toEqual({ valid: true });
});

test('attack validation rejects unknown or malformed territory identifiers', () => {
  for (const id of ['constructor', '__proto__', null, [], {}, 'missing']) {
    expect(validateAttack(provinces, 'a', id)).toMatchObject({ valid: false });
  }
});
