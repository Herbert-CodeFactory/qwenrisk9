'use strict';

const { validateUnits } = require('../src/unit-database-validator');

test('validation rejects absent or non-finite HP instead of accepting an incomplete unit', () => {
  for (const hp of [undefined, NaN, Infinity, 0, -1]) {
    expect(validateUnits({ Example: { class: 'Soft', hp, speed: 1 } }).valid).toBe(false);
  }
});

test('validation rejects invalid movement speed', () => {
  for (const speed of [undefined, NaN, Infinity, 0, -1, '1']) {
    expect(validateUnits({ Example: { class: 'Soft', hp: 30, speed } }).valid).toBe(false);
  }
});

test('validation rejects target classes not in the military unit source', () => {
  expect(validateUnits({ Example: { class: 'Imaginary', hp: 30, speed: 1 } }).valid).toBe(false);
  expect(validateUnits({ Example: { class: 'Soft', hp: 30, speed: 1 } }).valid).toBe(true);
});
