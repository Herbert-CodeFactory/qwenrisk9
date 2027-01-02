#!/usr/bin/env node
'use strict';

// Browser load benchmark with local Chromium's CDP. No Playwright dependency.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PROFILES = {
  fast: { latencyMs: 0, downloadBytesPerSecond: -1, uploadBytesPerSecond: -1, connectionType: 'wifi' },
  typical: { latencyMs: 150, downloadBytesPerSecond: 200_000, uploadBytesPerSecond: 93_750, connectionType: 'cellular3g' },
  slow: { latencyMs: 400, downloadBytesPerSecond: 50_000, uploadBytesPerSecond: 25_000, connectionType: 'cellular3g' }
};
const READY_EXPR = `Boolean(typeof previewFit !== 'undefined' && previewFit && typeof gameState !== 'undefined' && gameState && document.querySelector('#gameCanvas')?.width > 0)`;
const LONG_TASK_INIT = `(() => {
  window.__initialLoadLongTasks = [];
  performance.setResourceTimingBufferSize(5000);
  try { new PerformanceObserver(list => window.__initialLoadLongTasks.push(...list.getEntries().map(e => ({startTime:e.startTime,duration:e.duration}))))
    .observe({type:'longtask', buffered:true}); } catch (_) {}
})()`;

function args(argv) {
  const out = { runs: 5, settleMs: 2500, profiles: Object.keys(PROFILES), output: path.join(ROOT, 'docs/initial-load-performance-results.json'), fromJson: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--runs') out.runs = Number(argv[++i]);
    else if (argv[i] === '--settle-ms') out.settleMs = Number(argv[++i]);
    else if (argv[i] === '--profiles') out.profiles = argv[++i].split(',').map(x => x.trim());
    else if (argv[i] === '--output') out.output = path.resolve(argv[++i]);
    else if (argv[i] === '--from-json') out.fromJson = path.resolve(argv[++i]);
    else if (argv[i] === '--help') {
      console.log('Usage: node scripts/initial-load-metrics.js [--runs N] [--profiles fast,typical,slow] [--settle-ms MS] [--output FILE]\n       node scripts/initial-load-metrics.js --from-json FILE');
      process.exit(0);
    } else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  assert.ok(out.profiles.length > 0 && out.profiles.every(name => Object.hasOwn(PROFILES, name)), '--profiles must select one or more of fast,typical,slow');
  assert.ok(Number.isInteger(out.runs) && out.runs >= 3 && out.runs <= 30, '--runs must be an integer from 3 to 30');
  assert.ok(Number.isInteger(out.settleMs) && out.settleMs >= 0 && out.settleMs <= 30000, '--settle-ms must be 0..30000');
  return out;
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.ceil(p * sorted.length) - 1); // nearest-rank percentile
  return Number(sorted[index].toFixed(2));
}

function summary(values) {
  return { median: percentile(values, 0.5), p75: percentile(values, 0.75), n: values.length };
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

function request(url) {
  return new Promise((resolve, reject) => {
    const started = process.hrtime.bigint();
    let ttfbMs;
    let bytes = 0;
    const req = http.get(url, res => {
      ttfbMs = Number(process.hrtime.bigint() - started) / 1e6;
      res.on('data', chunk => { bytes += chunk.length; });
      res.on('end', () => resolve({ status: res.statusCode, ttfbMs, totalMs: Number(process.hrtime.bigint() - started) / 1e6, bytes }));
    });
    req.setTimeout(30000, () => req.destroy(new Error(`Timed out requesting ${url}`)));
    req.on('error', reject);
  });
}

async function startServer() {
  const scratch = process.env.TMPDIR || '/opt/data/cache/scratch';
  fs.mkdirSync(scratch, { recursive: true });
  const stateDir = fs.mkdtempSync(path.join(scratch, 'fossrisk-load-metrics-'));
  let port;
  do { port = await freePort(); } while (port === 3000);
  const logPath = path.join(stateDir, 'server.log');
  const logStream = fs.createWriteStream(logPath, { flags: 'a' });
  const server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GAME_STATE_FILE: path.join(stateDir, 'state.json') },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout.pipe(logStream);
  server.stderr.pipe(logStream);
  const baseUrl = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) break;
    try {
      const response = await request(`${baseUrl}/`);
      if (response.status === 200) { ready = true; break; }
    } catch (_) {}
    await sleep(100);
  }
  if (!ready) {
    const log = fs.readFileSync(logPath, 'utf8');
    server.kill('SIGTERM');
    throw new Error(`Isolated server did not start: ${log}`);
  }
  return { server, stateDir, baseUrl, logStream };
}

function cdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let nextId = 0;
  let currentRun = null;
  const ready = new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  ws.on('message', raw => {
    const message = JSON.parse(raw.toString());
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(`${message.error.message} (${message.error.code})`));
      else resolve(message.result || {});
      return;
    }
    if (!currentRun || !message.method) return;
    if (message.method === 'Network.requestWillBeSent') {
      const p = message.params;
      currentRun.resources.set(p.requestId, { requestId: p.requestId, url: p.request.url, method: p.request.method,
        type: p.type, startTimestamp: p.timestamp, requestTimestamp: p.timestamp, status: null, transferBytes: null,
        encodedBodyBytes: null, failed: null, fromDiskCache: false, fromServiceWorker: false });
    } else if (message.method === 'Network.responseReceived') {
      const r = currentRun.resources.get(message.params.requestId);
      if (r) {
        const x = message.params.response;
        Object.assign(r, { status: x.status, mimeType: x.mimeType, responseUrl: x.url,
          responseStartTimestamp: message.params.timestamp, protocol: x.protocol, fromDiskCache: Boolean(x.fromDiskCache),
          fromServiceWorker: Boolean(x.fromServiceWorker), headers: x.headers, timing: x.timing || null });
      }
    } else if (message.method === 'Network.dataReceived') {
      const r = currentRun.resources.get(message.params.requestId);
      if (r) {
        r.receivedBodyBytes = (r.receivedBodyBytes || 0) + message.params.dataLength;
        r.receivedEncodedBytes = (r.receivedEncodedBytes || 0) + message.params.encodedDataLength;
      }
    } else if (message.method === 'Network.loadingFinished') {
      const r = currentRun.resources.get(message.params.requestId);
      if (r) Object.assign(r, { finishedTimestamp: message.params.timestamp, transferBytes: message.params.encodedDataLength });
    } else if (message.method === 'Network.loadingFailed') {
      const r = currentRun.resources.get(message.params.requestId);
      if (r) r.failed = message.params.errorText;
    }
  });
  return {
    async send(method, params = {}) {
      await ready;
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    setRun(run) { currentRun = run; },
    close() { ws.close(); }
  };
}

async function launchBrowser() {
  const candidates = [process.env.CHROMIUM_PATH, '/opt/hermes/tools/chromium-1248/chrome-linux64/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].filter(Boolean);
  const executable = candidates.find(file => fs.existsSync(file));
  if (!executable) throw new Error('Chromium not found; set CHROMIUM_PATH to an installed Chromium executable');
  const profileDir = fs.mkdtempSync(path.join(process.env.TMPDIR || '/opt/data/cache/scratch', 'fossrisk-chromium-'));
  const proc = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-8000); });
  const activePortFile = path.join(profileDir, 'DevToolsActivePort');
  let port;
  for (let i = 0; i < 150; i++) {
    if (proc.exitCode !== null) throw new Error(`Chromium exited: ${stderr}`);
    try { port = Number(fs.readFileSync(activePortFile, 'utf8').split(/\s+/)[0]); if (port) break; } catch (_) {}
    await sleep(100);
  }
  if (!port) { proc.kill('SIGTERM'); throw new Error(`Chromium remote debugging did not start: ${stderr}`); }
  const targetResponse = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  if (!targetResponse.ok) throw new Error(`Could not create Chromium target: ${targetResponse.status}`);
  const target = await targetResponse.json();
  const cdp = cdpClient(target.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 780, height: 380, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Network.enable', { maxTotalBufferSize: 100_000_000, maxResourceBufferSize: 20_000_000 });
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: LONG_TASK_INIT });
  return { proc, profileDir, cdp, executable, viewport: { width: 780, height: 380, deviceScaleFactor: 1 } };
}

async function measureServer(baseUrl, repeats = 5) {
  const result = {};
  for (const route of ['/', '/api/game']) {
    const samples = [];
    for (let i = 0; i < repeats; i++) samples.push(await request(`${baseUrl}${route}`));
    result[route] = {
      statusCodes: [...new Set(samples.map(x => x.status))],
      responseBytes: summary(samples.map(x => x.bytes)),
      ttfbMs: summary(samples.map(x => x.ttfbMs)),
      completeResponseMs: summary(samples.map(x => x.totalMs)),
      samples
    };
  }
  return result;
}

async function browserRun(cdp, baseUrl, profileName, runNumber, settleMs) {
  const run = { resources: new Map() };
  cdp.setRun(run);
  const p = PROFILES[profileName];
  await cdp.send('Network.clearBrowserCache');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: p.latencyMs,
    downloadThroughput: p.downloadBytesPerSecond, uploadThroughput: p.uploadBytesPerSecond,
    connectionType: p.connectionType });
  await cdp.send('Page.navigate', { url: `${baseUrl}/?initialLoadMetrics=${profileName}-${runNumber}` });
  const started = Date.now();
  const readyDeadlineMs = 60_000;
  let canSpectate = false;
  let isReady = false;
  let readyProxyMs = null;
  while (Date.now() - started < readyDeadlineMs) {
    const state = await cdp.send('Runtime.evaluate', { expression: `Boolean(document.querySelector('#spectateBtn:not([disabled])'))`, returnByValue: true });
    if (state.result?.value === true) { canSpectate = true; break; }
    await sleep(100);
  }
  if (canSpectate) {
    await cdp.send('Runtime.evaluate', { expression: `document.querySelector('#spectateBtn').click()` });
    while (Date.now() - started < readyDeadlineMs) {
      const state = await cdp.send('Runtime.evaluate', { expression: `({ready:${READY_EXPR}, at:performance.now()})`, returnByValue: true });
      if (state.result?.value?.ready === true) { isReady = true; readyProxyMs = state.result.value.at; break; }
      await sleep(100);
    }
  }
  await sleep(settleMs);
  await cdp.send('Page.stopLoading');
  await sleep(100); // flush CDP terminal events at the measurement cutoff
  const value = await cdp.send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: `(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paints = performance.getEntriesByType('paint');
    const fcp = paints.find(e => e.name === 'first-contentful-paint')?.startTime ?? null;
    const observationEnd = ${readyProxyMs ?? readyDeadlineMs};
    const sampleAt = performance.now();
    const tasks = window.__initialLoadLongTasks || [];
    const tbtProxy = fcp === null ? null : tasks.reduce((sum, task) =>
      task.startTime >= fcp && task.startTime < observationEnd ? sum + Math.max(0, task.duration - 50) : sum, 0);
    const resources = performance.getEntriesByType('resource').map(e => ({
      url:e.name, path:(()=>{try{return new URL(e.name).pathname}catch{return e.name}})(), initiatorType:e.initiatorType,
      startTime:e.startTime, duration:e.duration, requestStart:e.requestStart, responseStart:e.responseStart,
      responseEnd:e.responseEnd, transferSize:e.transferSize, encodedBodySize:e.encodedBodySize,
      decodedBodySize:e.decodedBodySize, deliveryType:e.deliveryType || null
    })).filter(e => e.responseEnd > 0);
    return { title:document.title, fcpMs:fcp, domContentLoadedMs:nav?.domContentLoadedEventEnd ?? null,
      loadEventMs:nav?.loadEventEnd > 0 ? nav.loadEventEnd : null, documentResponseStartMs:nav?.responseStart ?? null,
      documentTransferBytes:nav?.transferSize ?? null, documentEncodedBodyBytes:nav?.encodedBodySize ?? null,
      readyProxyMs:${readyProxyMs ?? 'null'}, readyProxyStatus:${isReady ? `'ready'` : `'not-ready-by-${readyDeadlineMs}ms-deadline'`},
      intervalEndMs:observationEnd, captureSampleAtMs:sampleAt, intervalTbtProxyMs:tbtProxy, longTasks:tasks, resources };
  })()` });
  const metrics = value.result.value;
  assert.ok(metrics.fcpMs !== null, `${profileName} run ${runNumber}: browser did not record FCP`);
  metrics.cdpResources = [...run.resources.values()].map(({ requestId, ...x }) => x);
  metrics.resourceCutoff = 'capture runs through map-ready or its 60s timeout, then configured settle delay plus 100ms CDP terminal-event flush; completed Resource Timing plus CDP request/body-progress records are retained';
  return metrics;
}

function aggregateRuns(runs) {
  const keys = ['fcpMs', 'domContentLoadedMs', 'loadEventMs', 'documentResponseStartMs', 'documentTransferBytes', 'readyProxyMs', 'intervalTbtProxyMs'];
  const metrics = {};
  for (const key of keys) metrics[key] = summary(runs.map(r => r[key]).filter(Number.isFinite));
  const grouped = new Map();
  for (const r of runs) for (const resource of r.resources) {
    const group = grouped.get(resource.path) || { path: resource.path, samples: 0, transferBytes: [], encodedBodyBytes: [], durationsMs: [] };
    group.samples++;
    if (Number.isFinite(resource.transferSize)) group.transferBytes.push(resource.transferSize);
    if (Number.isFinite(resource.encodedBodySize)) group.encodedBodyBytes.push(resource.encodedBodySize);
    if (Number.isFinite(resource.duration)) group.durationsMs.push(resource.duration);
    grouped.set(resource.path, group);
  }
  const resourceBreakdown = [...grouped.values()].sort((a, b) => percentile(b.transferBytes, 0.5) - percentile(a.transferBytes, 0.5)).map(g => ({
    path:g.path, requestCount:g.samples, transferBytesMedian:percentile(g.transferBytes, 0.5),
    encodedBodyBytesMedian:percentile(g.encodedBodyBytes, 0.5), durationMsMedian:percentile(g.durationsMs, 0.5)
  }));
  return { metrics, readyProxyReadyRuns: runs.filter(r => r.readyProxyStatus === 'ready').length,
    readyProxyCensoredRuns: runs.filter(r => r.readyProxyStatus !== 'ready').length, resourceBreakdown };
}

function baselineBudgetReference(runs, aggregate) {
  const resourceTimingTotals = runs.map(run => run.resources.reduce((sum, resource) => sum + (Number.isFinite(resource.transferSize) ? resource.transferSize : 0), 0));
  const mapReadyAllRuns = aggregate.metrics.readyProxyMs.n === runs.length;
  return { derivedFrom: 'this profile\'s observed nearest-rank p75; provisional reference only, not a pass/fail target',
    fcpMs: aggregate.metrics.fcpMs.p75, domContentLoadedMs: aggregate.metrics.domContentLoadedMs.p75,
    mapReadyProxyMs: mapReadyAllRuns ? aggregate.metrics.readyProxyMs.p75 : null,
    intervalTbtProxyMs: mapReadyAllRuns ? aggregate.metrics.intervalTbtProxyMs.p75 : null, documentTransferBytes: aggregate.metrics.documentTransferBytes.p75,
    resourceTimingTransferBytes: mapReadyAllRuns ? percentile(resourceTimingTotals, 0.75) : null };
}

function markdown(report) {
  const lines = ['# Initial-load performance measurement', '',
    `Generated: ${report.generatedAt}`, `Candidate: ${report.baseUrl}`, `Runs/profile: ${report.runCount}`, `Browser viewport: ${report.browser.viewport.width}x${report.browser.viewport.height} @ ${report.browser.viewport.deviceScaleFactor}x`, `Post-ready-or-timeout settle window: ${report.settleMs} ms`, '',
    'FCP is browser Paint Timing. `readyProxyMs` is navigation-relative time until the existing map fit, game state and canvas are all available; it is an app-ready proxy, not standards-defined TTI. `intervalTbtProxyMs` sums long-task blocking portions (duration - 50 ms) with task starts from FCP through map-ready or the 60-second observation cutoff when not ready; it is not Lighthouse TBT.', '',
    'Percentiles use nearest-rank; runs are independent navigations with browser cache disabled.', ''];
  for (const [name, profile] of Object.entries(report.profiles)) {
    lines.push(`## ${name} (${profile.network.latencyMs} ms RTT emulation, ${profile.network.downloadBytesPerSecond < 0 ? 'unlimited' : `${profile.network.downloadBytesPerSecond * 8 / 1e6} Mbps`} down)`, '',
      `Map-ready proxy reached in ${profile.summary.readyProxyReadyRuns}/${report.runCount} runs; remaining runs are right-censored at the 60,000 ms deadline.`, '',
      '| Metric | Median | p75 | n |', '|---|---:|---:|---:|');
    for (const [metric, values] of Object.entries(profile.summary.metrics)) lines.push(`| ${metric} | ${values.median ?? 'n/a'} | ${values.p75 ?? 'n/a'} | ${values.n} |`);
    const budget = profile.baselineBudgetReference;
    const readyBudget = budget.mapReadyProxyMs === null ? 'not established' : `${budget.mapReadyProxyMs} ms`;
    lines.push('', `Provisional baseline guardrail (measured p75 reference; not a pass/fail target): FCP ${budget.fcpMs ?? 'n/a'} ms; DCL ${budget.domContentLoadedMs ?? 'n/a'} ms; map-ready ${readyBudget}; interval TBT proxy ${budget.intervalTbtProxyMs ?? 'n/a'} ms; document ${budget.documentTransferBytes ?? 'n/a'} B; Resource Timing transferSize sum ${budget.resourceTimingTransferBytes ?? 'n/a'} B.`, '');
    lines.push('### Direct loopback server samples (unshaped Node HTTP; separate from browser network emulation)', '',
      '| Route | TTFB median/p75 (ms) | Complete median/p75 (ms) | Bytes median/p75 |', '|---|---:|---:|---:|');
    for (const [route, s] of Object.entries(profile.serverResponse)) lines.push(`| ${route} | ${s.ttfbMs.median}/${s.ttfbMs.p75} | ${s.completeResponseMs.median}/${s.completeResponseMs.p75} | ${s.responseBytes.median}/${s.responseBytes.p75} |`);
    lines.push('', '### Resource Timing transfer breakdown (median transferSize for observed entry; see CDP cutoff records below)', '', '| Resource | Entries | Transferred bytes | Encoded body bytes | Duration ms |', '|---|---:|---:|---:|---:|');
    for (const r of profile.summary.resourceBreakdown) lines.push(`| \`${r.path}\` | ${r.requestCount} | ${r.transferBytesMedian ?? 'n/a'} | ${r.encodedBodyBytesMedian ?? 'n/a'} | ${r.durationMsMedian ?? 'n/a'} |`);
    const incomplete = new Map();
    let normalConditionalPolls = 0;
    for (const run of profile.runs) for (const resource of run.cdpResources) {
      if (resource.status === 204 && resource.failed === 'net::ERR_ABORTED') { normalConditionalPolls++; continue; }
      if (Number.isFinite(resource.finishedTimestamp)) continue;
      let resourcePath;
      try { resourcePath = new URL(resource.url).pathname; } catch (_) { resourcePath = resource.url || '(unknown)'; }
      let item = incomplete.get(resourcePath);
      if (!item) { item = { path: resourcePath, count: 0, bodyBytes: [], encodedBytes: [], failed: 0 }; incomplete.set(resourcePath, item); }
      item.count++;
      if (Number.isFinite(resource.receivedBodyBytes)) item.bodyBytes.push(resource.receivedBodyBytes);
      if (Number.isFinite(resource.receivedEncodedBytes)) item.encodedBytes.push(resource.receivedEncodedBytes);
      if (resource.failed) item.failed++;
    }
    if (incomplete.size) {
      lines.push('', '### Requests in flight or interrupted at cutoff (CDP received bytes)', '', '| Resource | Requests | Body bytes received median/p75 | Encoded bytes received median/p75 | CDP failures |', '|---|---:|---:|---:|---:|');
      for (const item of incomplete.values()) lines.push(`| \`${item.path}\` | ${item.count} | ${percentile(item.bodyBytes, 0.5) ?? 0}/${percentile(item.bodyBytes, 0.75) ?? 0} | ${percentile(item.encodedBytes, 0.5) ?? 0}/${percentile(item.encodedBytes, 0.75) ?? 0} | ${item.failed} |`);
    }
    if (normalConditionalPolls) lines.push('', `The client\'s normal unchanged-state poll returned HTTP 204 ${normalConditionalPolls} times. The source route deliberately returns 204 with no body for an unchanged version; these entries have Resource Timing responseEnd but Chromium CDP reports net::ERR_ABORTED without loadingFinished. They are retained in raw JSON but excluded from the interrupted-resource table and are not treated as application errors.`);
    lines.push('');
  }
  lines.push('## Interpretation and limitations', '',
    '- The raw JSON artifact retains each run\'s observed post-load Resource Timing entries and CDP request/response/data/finish/failure records, including in-flight request progress at the cutoff. Resource Timing transferSize can reflect a truncated response; consult CDP received-byte progress for in-flight assets.',
    '- Ongoing polling means there is no natural network-idle point. Capture ends after map-ready or the 60-second readiness deadline, followed by the configured settle delay and a 100 ms CDP terminal-event flush. Resource Timing entries can be partial; the raw CDP records retain request completion/failure evidence.',
    '- Browser profile throttling is CDP network emulation, not real mobile carrier routing. Server-response samples are deliberately unshaped local HTTP measurements.',
    '- TBT/TTI are unavailable as standards-defined values. The reported long-task sum is an explicit app-ready interval proxy; no metric is called a pass.',
    '- Do not tune production from one benchmark run; use repeated comparisons with the same browser build and host conditions.');
  return `${lines.join('\n')}\n`;
}

async function main() {
  const options = args(process.argv.slice(2));
  if (options.fromJson) {
    const report = JSON.parse(fs.readFileSync(options.fromJson, 'utf8'));
    for (const profile of Object.values(report.profiles)) {
      for (const run of profile.runs) {
        if (run.loadEventMs === 0) run.loadEventMs = null;
        run.resourceCutoff = 'capture runs through map-ready or its 60s timeout, then configured settle delay plus 100ms CDP terminal-event flush; Resource Timing plus CDP request/body-progress records are retained';
      }
      profile.summary = aggregateRuns(profile.runs);
      profile.baselineBudgetReference = baselineBudgetReference(profile.runs, profile.summary);
    }
    report.browser.viewport = { width: 780, height: 380, deviceScaleFactor: 1 };
    report.definitions.intervalTbtProxy = 'sum(max(longTask.duration - 50ms, 0)) where longTask.startTime is >= FCP and < map-ready proxy timestamp or 60s readiness cutoff';
    fs.writeFileSync(options.fromJson, `${JSON.stringify(report, null, 2)}\n`);
    const mdPath = options.fromJson.replace(/\.json$/i, '.md');
    fs.writeFileSync(mdPath, markdown(report));
    console.log(`Wrote ${mdPath} from ${options.fromJson}`);
    return;
  }
  const server = await startServer();
  let browser;
  try {
    browser = await launchBrowser();
    const profiles = {};
    for (const name of options.profiles) {
      const runs = [];
      for (let i = 1; i <= options.runs; i++) {
        const serverResponse = await measureServer(server.baseUrl);
        const metrics = await browserRun(browser.cdp, server.baseUrl, name, i, options.settleMs);
        runs.push({ run: i, ...metrics, serverResponse });
        console.log(`${name} ${i}/${options.runs}: FCP ${metrics.fcpMs.toFixed(1)} ms, ready proxy ${metrics.readyProxyMs === null ? metrics.readyProxyStatus : `${metrics.readyProxyMs.toFixed(1)} ms`}, interval TBT proxy ${metrics.intervalTbtProxyMs?.toFixed(1) ?? 'n/a'} ms, ${metrics.resources.length} Resource Timing entries`);
      }
      const aggregate = aggregateRuns(runs);
      profiles[name] = { network: PROFILES[name], runs, serverResponse: Object.fromEntries(['/', '/api/game'].map(route => {
        const samples = runs.flatMap(r => r.serverResponse[route].samples);
        return [route, { ttfbMs: summary(samples.map(x => x.ttfbMs)), completeResponseMs: summary(samples.map(x => x.totalMs)), responseBytes: summary(samples.map(x => x.bytes)) }];
      })), baselineBudgetReference: baselineBudgetReference(runs, aggregate), summary: aggregate };
    }
    const browserVersion = await browser.cdp.send('Runtime.evaluate', { returnByValue: true, expression: 'navigator.userAgent' });
    const report = { schemaVersion: 1, generatedAt: new Date().toISOString(), baseCommit: require('node:child_process').execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(), baseUrl: server.baseUrl,
      runCount: options.runs, profilesRun: options.profiles, settleMs: options.settleMs, browser: { executable: browser.executable, userAgent: browserVersion.result.value, viewport: browser.viewport },
      definitions: { readyProxy: READY_EXPR, intervalTbtProxy: 'sum(max(longTask.duration - 50ms, 0)) where longTask.startTime is >= FCP and < map-ready proxy timestamp or 60s readiness cutoff', percentile: 'nearest-rank' }, profiles };
    fs.mkdirSync(path.dirname(options.output), { recursive: true });
    fs.writeFileSync(options.output, `${JSON.stringify(report, null, 2)}\n`);
    const mdPath = options.output.replace(/\.json$/i, '.md');
    fs.writeFileSync(mdPath, markdown(report));
    console.log(`Wrote ${options.output}`);
    console.log(`Wrote ${mdPath}`);
  } finally {
    if (browser) {
      browser.cdp.close();
      browser.proc.kill('SIGTERM');
      if (browser.proc.exitCode === null) await new Promise(resolve => browser.proc.once('exit', resolve));
      fs.rmSync(browser.profileDir, { recursive: true, force: true });
    }
    server.server.kill('SIGTERM');
    if (server.server.exitCode === null) await new Promise(resolve => server.server.once('exit', resolve));
    server.logStream.end();
    fs.rmSync(server.stateDir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
