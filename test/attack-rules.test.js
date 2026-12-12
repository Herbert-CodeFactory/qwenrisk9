const { getAttackTargets, validateAttack, validCombatModifier } = require('../src/attack-rules');

test('combat modifier validation keeps existing defaults and rejects unsafe values', () => {
  for (const value of [undefined, null, 0, 0.8, Number.MAX_SAFE_INTEGER]) expect(validCombatModifier(value)).toBe(true);
  for (const value of ['0.8', -1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) expect(validCombatModifier(value)).toBe(false);
});

const provinces = {
  a: { ownerId: 'player1|infantry:2', troops: 2, neighbors: ['b', 'c', 'missing'] },
  b: { ownerId: 'player1|infantry:5', troops: 5, neighbors: ['a'] },
  c: { ownerId: 'player2|', troops: 1, neighbors: ['a'] },
  d: { ownerId: 'player3', troops: 1, neighbors: [] },
  empty: { ownerId: null, troops: 1, neighbors: ['a'] }
};

test('attack discovery excludes friendly and missing neighbors', () => {
  expect(getAttackTargets(provinces, 'a')).toEqual(['c']);
});

test('attack discovery excludes invalid combat troop counts but accepts fractional attackers and empty defenders', () => {
  const map = {
    a: { ownerId: 'one', troops: 2.5, neighbors: ['empty', 'bad'] },
    empty: { ownerId: 'two', troops: 0 },
    bad: { ownerId: 'three', troops: '3' }
  };
  expect(getAttackTargets(map, 'a')).toEqual(['empty']);
  for (const troops of [0, -1, '2', NaN, Infinity, undefined, Number.MAX_SAFE_INTEGER + 1]) {
    map.a.troops = troops;
    expect(getAttackTargets(map, 'a')).toEqual([]);
  }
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
