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

    async function checkSuezCorridorVisibility() {
      await page.setViewportSize({ width: 1440, height: 900 });
      const evidence = await page.evaluate(async () => {
        const response = await fetch('/assets/sea-zones.json');
        if (!response.ok) throw new Error(`sea zones returned ${response.status}`);
        const zones = await response.json();
        const tiles = zones.filter(zone => /^suez-canal-[1-6]$/.test(zone.id)).sort((a, b) => a.id.localeCompare(b.id));
        if (tiles.length !== 6 || tiles.some(tile => !Array.isArray(tile.renderCenterline) || tile.renderCenterline.length < 2)) {
          return { error: 'six render centerlines are required', tileCount: tiles.length,
            centerlineCounts: tiles.map(tile => tile.renderCenterline?.length || 0) };
        }
        const centers = tiles.map(tile => tile.anchor);
        const projectedCenters = centers.map(([x, y]) => MapGeometry.projectedToScreen(previewFit, x, y));
        const center = projectedCenters.reduce((sum, point) => ({ x: sum.x + point.x / 6, y: sum.y + point.y / 6 }), { x: 0, y: 0 });
        const originalViewport = { ...viewport };
        viewport.scale = 20;
        viewport.x = MAP_WIDTH / 2 - center.x * viewport.scale;
        viewport.y = MAP_HEIGHT / 2 - center.y * viewport.scale;
        drawMap();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const toCanvas = ([x, y]) => {
          const point = MapGeometry.projectedToScreen(previewFit, x, y);
          return { x: (viewport.x + point.x * viewport.scale) * canvas.width / MAP_WIDTH,
            y: (viewport.y + point.y * viewport.scale) * canvas.height / MAP_HEIGHT };
        };
        const hasColorNear = (point, target, radius) => {
          const x0 = Math.max(0, Math.floor(point.x - radius)), y0 = Math.max(0, Math.floor(point.y - radius));
          const x1 = Math.min(canvas.width - 1, Math.ceil(point.x + radius)), y1 = Math.min(canvas.height - 1, Math.ceil(point.y + radius));
          const pixels = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1).data;
          for (let y = 0; y <= y1 - y0; y++) for (let x = 0; x <= x1 - x0; x++) {
            const offset = (y * (x1 - x0 + 1) + x) * 4;
            if (Math.abs(pixels[offset] - target[0]) <= 14 && Math.abs(pixels[offset + 1] - target[1]) <= 14 &&
                Math.abs(pixels[offset + 2] - target[2]) <= 14 && pixels[offset + 3] > 240) return true;
          }
          return false;
        };
        const palette = [[31, 120, 151], [55, 162, 185]];
        const tileHits = tiles.map((tile, index) => hasColorNear(toCanvas(tile.anchor), palette[index % 2], 8));
        const separatorEvidence = tiles.slice(0, -1).map((tile, index) => {
          const end = tile.renderCenterline.at(-1);
          const nextStart = tiles[index + 1].renderCenterline[0];
          const midpoint = [(end[0] + nextStart[0]) / 2, (end[1] + nextStart[1]) / 2];
          const before = toCanvas(tile.renderCenterline.at(-2));
          const after = toCanvas(tiles[index + 1].renderCenterline[1]);
          const point = toCanvas(midpoint);
          const length = Math.hypot(after.x - before.x, after.y - before.y);
          if (!length) return { hit: false, point, sides: [] };
          const nx = -(after.y - before.y) / length;
          const ny = (after.x - before.x) / length;
          // Sample both ribbon edges; the ordinary longitudinal route line
          // cannot satisfy this check by merely crossing the seam center.
          const sides = [-3.1, 3.1].map(offset => hasColorNear(
            { x: point.x + nx * offset, y: point.y + ny * offset }, [246, 223, 148], 1.5));
          return { hit: sides.every(Boolean), point, sides };
        });
        const separatorHits = separatorEvidence.map(item => item.hit);
        const rect = canvas.getBoundingClientRect();
        return { width: Math.round(window.innerWidth), height: Math.round(window.innerHeight),
          canvasWidth: Math.round(rect.width), canvasHeight: Math.round(rect.height), zoom: viewport.scale,
          tileHits, separatorHits, separatorEvidence, originalViewport,
          centerlineCounts: tiles.map(tile => tile.renderCenterline.length) };
      });
      if (process.env.FOSSRISK_BROWSER_SCREENSHOT) {
        await page.screenshot({ path: process.env.FOSSRISK_BROWSER_SCREENSHOT });
      }
      await page.evaluate(previous => { Object.assign(viewport, previous); drawMap(); }, evidence.originalViewport);
      assert.deepEqual(evidence.error, undefined, `Suez render data: ${JSON.stringify(evidence)}`);
      assert.deepEqual(evidence.tileHits, [true, true, true, true, true, true],
        `six distinct screen-space Suez tiles at ${evidence.width}x${evidence.height}, zoom ${evidence.zoom}: ${JSON.stringify(evidence)}`);
      assert.deepEqual(evidence.separatorHits, [true, true, true, true, true],
        `five visible Suez tile separators at ${evidence.width}x${evidence.height}, zoom ${evidence.zoom}: ${JSON.stringify(evidence)}`);
      console.log(`PASS Suez rendered corridor ${evidence.width}x${evidence.height} zoom=${evidence.zoom}; ` +
        `tile pixels=${evidence.tileHits.length}/6 separators=${evidence.separatorHits.length}/5`);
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

    await checkSuezCorridorVisibility();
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
