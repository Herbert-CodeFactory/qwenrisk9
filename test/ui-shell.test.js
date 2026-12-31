const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('provides a separate country selection screen and full-screen command controls', () => {
  expect(html).toContain('id="startScreen"');
  expect(html).toContain('id="countrySelect"');
  expect(html).toContain('id="countryTechGroup"');
  expect(html).toContain('id="commandCountry"');
  expect(html).toContain('id="commandUser"');
  expect(html).toContain('id="economyBtn"');
  expect(html).toContain('id="buildQueueBtn"');
  expect(html).not.toContain('id="attackBtn"');
  expect(html).not.toContain('id="endTurnBtn"');
  expect(html).not.toContain('/api/actions/attack');
  expect(html).not.toContain('/api/actions/end-turn');
  expect(html).not.toMatch(/gameState\.(?:turn|day|gameState)\b/);
  expect(html).not.toContain('gamePhase');
  expect(html).not.toContain('for backward compatibility with old saves');
});
