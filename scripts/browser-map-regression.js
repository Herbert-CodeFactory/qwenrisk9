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
    page.on('pageerror', error => errors.push(`page: ${error.message}`));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#spectateBtn:not([disabled])').waitFor({ timeout: 60000 });
    await page.locator('#spectateBtn').click();
    await page.waitForFunction(() => previewFit && gameState && canvas.width > 0);

    async function territoryLabelCalls(id, scale) {
      return page.evaluate(({ id, scale }) => {
        const anchor = unitAnchor(id);
        if (!anchor) throw new Error(`Missing map anchor: ${id}`);
        viewport.scale = scale;
        viewport.x = MAP_WIDTH / 2 - anchor.x * scale;
        viewport.y = MAP_HEIGHT / 2 - anchor.y * scale;
        const calls = [];
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...args) {
          calls.push({ text: String(text), x, y });
          return original.call(this, text, x, y, ...args);
        };
        try { drawMap(); } finally { CanvasRenderingContext2D.prototype.fillText = original; }
        return calls;
      }, { id, scale });
    }

    const oldCenterLocation = await page.evaluate(() => {
      const center = previewGeometry.RUS_kaliningradg.center;
      return {
        inFjl: MapGeometry.geometryContains(previewGeometry.RUS_kaliningradg.geometry, center[0], center[1]),
        inKaliningrad: MapGeometry.geometryContains(previewGeometry.RUS_kaliningrad.geometry, center[0], center[1])
      };
    });
    assert.deepEqual(oldCenterLocation, { inFjl: false, inKaliningrad: true }, 'the old stored center is the off-geometry regression case');
    const normalFjlLabels = await territoryLabelCalls('RUS_kaliningradg', 7.5);
    assert.equal(normalFjlLabels.some(call => call.text === 'FRANZ JOSEF LAND'), false, 'Franz Josef Land must not appear over Kaliningrad at normal zoom');
    const closeFjlLabels = await territoryLabelCalls('RUS_kaliningradg', 16);
    const closeFjlLabel = closeFjlLabels.find(call => call.text === 'FRANZ JOSEF LAND');
    assert.ok(closeFjlLabel, 'the remote province label remains available at close zoom');
    const renderedFjlLocation = await page.evaluate(({ x, y }) => {
      const anchor = unitAnchor('RUS_kaliningradg');
      const point = MapGeometry.screenToProjected(previewFit, x, y);
      return {
        anchor,
        point,
        inFjl: MapGeometry.geometryContains(previewGeometry.RUS_kaliningradg.geometry, point.x, point.y),
        inKaliningrad: MapGeometry.geometryContains(previewGeometry.RUS_kaliningrad.geometry, point.x, point.y)
      };
    }, { x: closeFjlLabel.x, y: closeFjlLabel.y });
    const positionTolerance = 0.01;
    assert.ok(Math.hypot(closeFjlLabel.x - renderedFjlLocation.anchor.x,
      closeFjlLabel.y - renderedFjlLocation.anchor.y) <= positionTolerance,
    `rendered label must match its province anchor within ${positionTolerance} map units`);
    assert.equal(renderedFjlLocation.inFjl, true, 'rendered label position must inverse-project inside RUS_kaliningradg');
    assert.equal(renderedFjlLocation.inKaliningrad, false, 'rendered label position must inverse-project outside Kaliningrad');
    const normalKaliningradLabels = await territoryLabelCalls('RUS_kaliningrad', 7.5);
    assert.equal(normalKaliningradLabels.some(call => call.text === 'KALININGRAD'), false, 'province names stay hidden at normal zoom');
    const closeKaliningradLabels = await territoryLabelCalls('RUS_kaliningrad', 16);
    assert.equal(closeKaliningradLabels.some(call => call.text === 'KALININGRAD'), true, 'province names remain available at close zoom');
    console.log(`PASS province labels: hidden at normal zoom; close-zoom FJL fillText (${closeFjlLabel.x.toFixed(2)}, ${closeFjlLabel.y.toFixed(2)}) matches anchor within ${positionTolerance} map units, inverse-projects inside RUS_kaliningradg and outside Kaliningrad`);
    await page.locator('#resetMapBtn').click();
    await page.waitForFunction(() => viewport.scale === 2.2);

    async function checkLayout(width, height) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => canvas.width === Math.round(canvas.clientWidth * devicePixelRatio) && canvas.height === Math.round(canvas.clientHeight * devicePixelRatio));
      const bounds = await page.evaluate(() => {
        const canvasRect = canvas.getBoundingClientRect();
        const paneRect = document.getElementById('mapPane').getBoundingClientRect();
        return {
          canvas: { left: canvasRect.left, top: canvasRect.top, right: canvasRect.right, bottom: canvasRect.bottom, width: canvasRect.width, height: canvasRect.height },
          pane: { left: paneRect.left, top: paneRect.top, right: paneRect.right, bottom: paneRect.bottom },
          document: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }
        };
      });
      assert.ok(bounds.canvas.left <= 1 && bounds.canvas.top <= 1 && bounds.canvas.right >= width - 1 && bounds.canvas.bottom >= height - 1,
        `canvas must cover ${width}x${height}: ${JSON.stringify(bounds.canvas)}`);
      assert.ok(Math.abs(bounds.canvas.width / bounds.canvas.height - 16 / 9) < 0.02, 'canvas retains 16:9 aspect while covering viewport');
      assert.deepEqual(bounds.pane, { left: 0, top: 0, right: width, bottom: height }, 'map pane matches viewport');
      assert.deepEqual(bounds.document, { width, height }, 'cover crop does not create page overflow');
      for (const id of ['zoomInBtn', 'zoomOutBtn', 'resetMapBtn']) assert.ok(await page.locator(`#${id}`).isVisible(), `${id} visible`);
      console.log(`PASS layout ${width}x${height}: covering canvas ${bounds.canvas.width.toFixed(1)}x${bounds.canvas.height.toFixed(1)}`);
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

    async function checkMapDisplayOptions() {
      await page.locator('.map-display-menu summary').click();
      await page.locator('#mapNames').uncheck();
      await page.waitForFunction(() => mapDisplay.names === false && cityLabelBoxes.length === 0);
      await page.locator('#mapNames').check();
      await page.waitForFunction(() => mapDisplay.names === true);
      await page.locator('#mapBorders').uncheck();
      await page.waitForFunction(() => mapDisplay.borders === false);
      await page.locator('#mapBorders').check();
      await page.waitForFunction(() => mapDisplay.borders === true);
      await page.locator('.map-display-menu summary').click();
      await page.waitForFunction(() => !document.querySelector('.map-display-menu').open);
      console.log('PASS map names and borders toggles');
    }

    async function selectCity() {
      await page.evaluate(() => {
        const anchor = unitAnchor('NGA_3');
        if (!anchor) throw new Error('Port Harcourt map anchor is unavailable');
        viewport.scale = 20;
        viewport.x = MAP_WIDTH / 2 - anchor.x * viewport.scale;
        viewport.y = MAP_HEIGHT / 2 - anchor.y * viewport.scale;
        drawMap();
      });
      await page.waitForFunction(() => cityLabelBoxes.some(box => box.id === 'NGA_3'), null, { timeout: 10000 });
      const point = await page.evaluate(() => {
        const box = cityLabelBoxes.find(item => item.id === 'NGA_3');
        const rect = canvas.getBoundingClientRect();
        return { x: rect.left + (box.left + box.right) / 2 * rect.width / MAP_WIDTH,
          y: rect.top + (box.top + box.bottom) / 2 * rect.height / MAP_HEIGHT };
      });
      assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, point), 'gameCanvas');
      await page.mouse.click(point.x, point.y);
      await page.waitForFunction(() => selectedCityId !== null, null, { timeout: 10000 });
      const result = await page.evaluate(() => ({
        provinceId: gameState.cities[selectedCityId]?.provinceId,
        name: gameState.cities[selectedCityId]?.name,
        title: document.getElementById('territoryTitle').textContent,
        panel: !document.getElementById('territoryPanel').hidden
      }));
      assert.deepEqual(result, { provinceId: 'NGA_3', name: 'Port Harcourt', title: 'Port Harcourt', panel: true });
      console.log('PASS real pointer selection city Port Harcourt');
      await page.locator('#closeTerritory').click();
      await page.locator('#resetMapBtn').click();
      await page.waitForFunction(() => viewport.scale === 2.2);
    }

    async function panMap() {
      const before = await page.evaluate(() => ({ x: viewport.x, y: viewport.y }));
      await page.keyboard.down('Alt');
      try {
        await page.mouse.move(720, 450);
        await page.mouse.down();
        await page.mouse.move(820, 500, { steps: 3 });
        await page.mouse.up();
      } finally {
        await page.keyboard.up('Alt');
      }
      await page.waitForFunction(({ x, y }) => Math.hypot(viewport.x - x, viewport.y - y) > 1, before, { timeout: 10000 });
      console.log('PASS real pointer pan changes the camera');
    }

    assert.equal(await page.evaluate(() => viewport.scale), 2.2);
    await checkLayout(2560, 1440);
    await checkLayout(2560, 1360);
    await selectNigeria();
    await checkMapDisplayOptions();
    await selectCity();
    await checkLayout(1440, 900);
    await selectNigeria();
    await panMap();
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
    assert.deepEqual(errors, [], `browser errors: ${errors.join('; ')}`);
    console.log('PASS zoom/reset and no browser page/console errors');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    if (server.exitCode === null) await new Promise(resolve => server.once('exit', resolve));
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
