const fs = require('fs');
const path = require('path');
const vm = require('vm');

const unitSystemSource = fs.readFileSync(path.join(__dirname, '../src/unit-system.js'), 'utf8');

function loadUnitSystem(window) {
  const module = { exports: {} };
  vm.runInNewContext(unitSystemSource, { window, module, exports: module.exports });
  return window;
}

test('legacy QwenRisk9 namespace is preserved as the FossRisk alias', () => {
  const legacyNamespace = { legacyMarker: 'preserved' };
  const window = loadUnitSystem({ QwenRisk9: legacyNamespace });

  expect(window.QwenRisk9).toBe(window.FossRisk);
  expect(window.FossRisk.legacyMarker).toBe('preserved');
  expect(window.FossRisk.Units).toBeDefined();
});

test('FossRisk namespace initializes and remains available through the legacy name', () => {
  const window = loadUnitSystem({});

  expect(window.FossRisk.Units).toBeDefined();
  expect(window.QwenRisk9).toBe(window.FossRisk);
});
