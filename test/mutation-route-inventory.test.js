'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

test('mutation inventory documents every literal server POST registration, including duplicates', () => {
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const inventoryPath = path.join(root, 'references', 'API_MUTATION_INVENTORY.md');
  expect(fs.existsSync(inventoryPath)).toBe(true);
  const inventory = fs.readFileSync(inventoryPath, 'utf8');
  const routes = [...server.matchAll(/app\.post\(\s*['"]([^'"]+)['"]/g)].map(match => match[1]);
  expect(routes.length).toBeGreaterThan(0);
  for (const route of new Set(routes)) {
    const documented = inventory.split(`\`POST ${route}\``).length - 1;
    expect(documented).toBeGreaterThanOrEqual(routes.filter(value => value === route).length);
  }
});
