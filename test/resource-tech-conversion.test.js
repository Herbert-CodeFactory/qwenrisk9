'use strict';

const { RESEARCH } = require('../src/unit-system');

test('converts the documented resource IDs at their existing rates', () => {
  expect(RESEARCH.calculateResourceToTechConversion({ minerals: 10, fuel: 10, rare_metals: 10, tech: 10 })).toBe(25);
  expect(RESEARCH.calculateResourceToTechConversion({ minerals: 10 })).toBe(5);
  expect(RESEARCH.calculateResourceToTechConversion({ fuel: 10 })).toBe(3);
  expect(RESEARCH.calculateResourceToTechConversion({ rare_metals: 10 })).toBe(7);
  expect(RESEARCH.calculateResourceToTechConversion({ tech: 10 })).toBe(10);
  expect(RESEARCH.calculateResourceToTechConversion({ minerals: 1, fuel: 1, rare_metals: 1, tech: 1 })).toBe(2);
  expect(RESEARCH.calculateResourceToTechConversion({ unknown: 100 })).toBe(0);
});
