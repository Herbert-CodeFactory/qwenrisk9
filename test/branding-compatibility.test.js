const fs = require('fs');
const path = require('path');
const vm = require('vm');

const unitSystemSource = fs.readFileSync(path.join(__dirname, '../src/unit-system.js'), 'utf8');

function loadUnitSystem(window) {
  const module = { exports: {} };
  vm.runInNewContext(unitSystemSource, { window, module, exports: module.exports });
  return window;
}

test('FossRisk namespace initializes for browser use', () => {
  const window = loadUnitSystem({});

  expect(window.FossRisk.Units).toBeDefined();
});

test('existing FossRisk namespace properties are preserved', () => {
  const window = loadUnitSystem({ FossRisk: { marker: 'preserved' } });

  expect(window.FossRisk.marker).toBe('preserved');
  expect(window.FossRisk.Units).toBeDefined();
});
