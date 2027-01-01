'use strict';

// Standalone real-browser smoke test. Never connects to an existing game server.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function main() {
  const tempRoot = path.join(root, 'node_modules', '.cache');
  fs.mkdirSync(tempRoot, { recursive: true });
  const stateDir = fs.mkdtempSync(path.join(tempRoot, 'browser-map-'));
  let port;
  do { port = await freePort(); } while (port === 3000);
  const url = `http://127.0.0.1:${port}`;
  let log = '';
  const server = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: path.join(stateDir, 'state.json') },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout.on('data', data => { log += data; });
  server.stderr.on('data', data => { log += data; });
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw new Error(`Server exited: ${log}`);
      if (log.includes(`FossRisk HTTP server running at http://localhost:${port}`)) { ready = true; break; }
      await pause(100);
    }
    assert.ok(ready, `Server did not start: ${log}`);
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#spectateBtn:not([disabled])').waitFor({ timeout: 60000 });
    await page.locator('#spectateBtn').click();
    await page.waitForFunction(() => previewFit && gameState && canvas.width > 0);

    async function checkLayout(width, height) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => canvas.width === Math.round(canvas.clientWidth * devicePixelRatio) && canvas.height === Math.round(canvas.clientHeight * devicePixelRatio));
      const box = await page.locator('#gameCanvas').boundingBox();
      assert.ok(box && box.width > 0 && box.height > 0, 'canvas is visible');
      assert.ok(box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `canvas must fit ${width}x${height}: ${JSON.stringify(box)}`);
      assert.ok(Math.abs(box.width / box.height - 16 / 9) < 0.02, 'canvas retains 16:9 aspect');
      for (const id of ['zoomInBtn', 'zoomOutBtn', 'resetMapBtn']) assert.ok(await page.locator(`#${id}`).isVisible(), `${id} visible`);
      console.log(`PASS layout ${width}x${height}: ${box.width.toFixed(1)}x${box.height.toFixed(1)}`);
    }

    async function selectNigeria() {
      // 8°E, 8°N in EPSG:8857: inland Nigeria, away from coastlines.
      const point = await page.evaluate(() => {
        const projected = MapGeometry.projectedToScreen(previewFit, 762864.1087563803, 1026227.6559790383);
        const r = canvas.getBoundingClientRect();
        return { x: r.left + (viewport.x + projected.x * viewport.scale) * r.width / MAP_WIDTH,
          y: r.top + (viewport.y + projected.y * viewport.scale) * r.height / MAP_HEIGHT };
      });
      assert.equal(await page.evaluate(({x, y}) => document.elementFromPoint(x, y)?.id, point), 'gameCanvas', `map point unobstructed: ${JSON.stringify(point)}`);
      await page.mouse.click(point.x, point.y);
      await page.waitForFunction(() => inspectedProvinceId !== null, null, { timeout: 10000 });
      const result = await page.evaluate(() => ({ id: inspectedProvinceId, country: gameState.provinces[inspectedProvinceId]?.countryId, panel: !document.getElementById('territoryPanel').hidden }));
      assert.equal(result.id, 'NGAz', `expected Nigerian district NGAz, got ${JSON.stringify(result)}`);
      assert.equal(result.country, 'NGA');
      assert.equal(result.panel, true, 'selection opens inspector');
      console.log(`PASS real pointer selection ${result.id}`);
      await page.locator('#closeTerritory').click();
    }

    assert.equal(await page.evaluate(() => viewport.scale), 2.2);
    await checkLayout(1440, 900);
    await selectNigeria();
    await checkLayout(780, 380);
    await selectNigeria();
    await page.locator('#zoomOutBtn').click();
    assert.ok(await page.evaluate(() => viewport.scale < 2.2), 'zoom out changes scale');
    await page.locator('#resetMapBtn').click();
    assert.equal(await page.evaluate(() => viewport.scale), 2.2, 'reset restores startup zoom');
    await selectNigeria();
    await checkLayout(1440, 900);
    await selectNigeria();
    assert.deepEqual(errors, [], `browser page errors: ${errors.join('; ')}`);
    console.log('PASS zoom/reset and no browser page errors');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    if (server.exitCode === null) await new Promise(resolve => server.once('exit', resolve));
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
