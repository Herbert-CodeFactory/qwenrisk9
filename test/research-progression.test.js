'use strict';

const { RESEARCH } = require('../src/unit-system');

test('progression uses the same existing availability thresholds as the upgrade list', () => {
  expect(RESEARCH.getAvailableUpgrades(1)).toEqual(['infantry', 'cavalry']);
  expect(RESEARCH.getTechProgression('artillery', 1)).toEqual({
    available: false, currentLevel: 1, maxLevel: 3, nextCost: RESEARCH.getCost(2)
  });
  expect(RESEARCH.getTechProgression('artillery', 4)).toEqual({
    available: true, currentLevel: 2, maxLevel: 3, nextCost: RESEARCH.getCost(3)
  });
  expect(RESEARCH.getTechProgression('unknown', 1)).toEqual({
    available: false, currentLevel: 1, maxLevel: 3, nextCost: RESEARCH.getCost(2)
  });
});
