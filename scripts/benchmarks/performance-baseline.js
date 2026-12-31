#!/usr/bin/env node
'use strict';

// Read-only local API benchmark. It never starts a server or sends mutations.
// Example: node scripts/benchmarks/performance-baseline.js --url http://127.0.0.1:31741 --pid 47880
// The large geometry fetch is opt-in because it can trigger server-side compression.
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const { URL } = require('node:url');

function argumentsMap(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!key.startsWith('--')) throw new Error(`Unexpected argument: ${key}`);
    if (key === '--help') return { help: true };
    if (key === '--include-map-asset') {
      options['include-map-asset'] = true;
      continue;
    }
    if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`Missing value for ${key}`);
    options[key.slice(2)] = argv[++i];
  }
  return options;
}

function percentile(values, fraction) {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.max(0, Math.ceil(ordered.length * fraction) - 1)];
}

function median(values) {
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

function summary(label, results) {
  const latencies = results.map(result => result.latencyMs);
  const sizes = results.map(result => result.bytes);
  return {
    label,
    samples: results.length,
    statuses: [...new Set(results.map(result => result.status))].sort(),
    contentEncoding: results[0]?.contentEncoding || 'identity',
    bytes: { min: Math.min(...sizes), median: median(sizes), max: Math.max(...sizes) },
    latencyMs: {
      median: Math.round(median(latencies) * 100) / 100,
      p95: Math.round(percentile(latencies, 0.95) * 100) / 100,
      max: Math.round(Math.max(...latencies) * 100) / 100
    }
  };
}

function readProcess(pid) {
  if (!pid || process.platform !== 'linux') return null;
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    const rssKb = Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1]);
    return { cpuTicks: Number(fields[11]) + Number(fields[12]), rssKb };
  } catch (error) {
    return { unavailable: error.code || error.message };
  }
}

function cpuDelta(before, after, wallSeconds) {
  if (!before || !after || before.unavailable || after.unavailable || wallSeconds <= 0) return null;
  const ticksPerSecond = Number(process.env.PERF_CLK_TCK || 100);
  const cpuSeconds = (after.cpuTicks - before.cpuTicks) / ticksPerSecond;
  return {
    cpuSeconds: Math.round(cpuSeconds * 1000) / 1000,
    percentOneCore: Math.round(cpuSeconds / wallSeconds * 10000) / 100
  };
}

async function main() {
  const options = argumentsMap(process.argv.slice(2));
  if (options.help) {
    console.log('Usage: node scripts/benchmarks/performance-baseline.js --url http://127.0.0.1:PORT [--requests 12] [--concurrency 5] [--pid PID] [--idle-seconds 0] [--include-map-asset]');
    return;
  }
  if (!options.url) throw new Error('--url is required; choose an explicitly isolated server');
  const baseUrl = new URL(options.url);
  if (!['http:', 'https:'].includes(baseUrl.protocol)) throw new Error('--url must use HTTP or HTTPS');
  const requests = Number(options.requests || 12);
  const concurrency = Number(options.concurrency || 5);
  const idleSeconds = Number(options['idle-seconds'] || 0);
  const pid = Number(options.pid || 0);
  if (!Number.isInteger(requests) || requests < 1 || requests > 200 ||
      !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32 ||
      !Number.isFinite(idleSeconds) || idleSeconds < 0 || idleSeconds > 120 ||
      (options.pid && (!Number.isInteger(pid) || pid <= 0))) throw new Error('Invalid numeric option');

  const client = baseUrl.protocol === 'https:' ? https : http;
  const agent = new client.Agent({ keepAlive: true, maxSockets: concurrency });
  const request = (pathname, headers = {}, captureBody = false) => new Promise((resolve, reject) => {
    const started = process.hrtime.bigint();
    const req = client.request(new URL(pathname, baseUrl), {
      method: 'GET', headers, agent, timeout: 60000
    }, response => {
      let bytes = 0;
      const chunks = [];
      response.on('data', chunk => {
        bytes += chunk.length;
        if (captureBody) chunks.push(chunk);
      });
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: captureBody ? Buffer.concat(chunks) : null,
        bytes,
        contentEncoding: response.headers['content-encoding'] || 'identity',
        latencyMs: Number(process.hrtime.bigint() - started) / 1e6
      }));
    });
    req.on('timeout', () => req.destroy(new Error('Request timed out')));
    req.on('error', reject);
    req.end();
  });

  const output = { capturedAt: new Date().toISOString(), baseUrl: baseUrl.origin };
  const first = await request('/api/game', { 'Accept-Encoding': 'identity' }, true);
  if (first.status !== 200) throw new Error(`Initial /api/game returned ${first.status}`);
  const state = JSON.parse(first.body.toString('utf8'));
  const version = `${state.id}:${state.revision}:${state.economy?.dayLengthMs}`;
  output.state = {
    provinces: Object.keys(state.provinces || {}).length,
    cities: Object.keys(state.cities || {}).length,
    players: Array.isArray(state.players) ? state.players.length : null,
    revision: state.revision,
    identityBytes: first.bytes,
    firstRequestMs: Math.round(first.latencyMs * 100) / 100
  };

  const identity = [];
  const gzip = [];
  const map = [];
  const unchanged = [];
  for (let i = 0; i < requests; i += 1) {
    identity.push(await request('/api/game', { 'Accept-Encoding': 'identity' }));
    gzip.push(await request('/api/game', { 'Accept-Encoding': 'gzip' }));
    if (i < Math.max(2, Math.ceil(requests / 4))) map.push(await request('/api/map'));
    unchanged.push(await request('/api/game', { 'X-Game-Version': version }));
  }
  output.sequential = [
    summary('GET /api/game identity', identity),
    summary('GET /api/game gzip', gzip),
    summary('GET /api/map', map),
    summary('GET /api/game unchanged (conditional)', unchanged)
  ];

  if (options['include-map-asset']) {
    const sourcePath = require('node:path').join(__dirname, '../../assets/provinces-8857.json');
    const assetBefore = readProcess(pid);
    const assetStart = process.hrtime.bigint();
    const assetResults = [];
    for (let i = 0; i < 2; i += 1) {
      assetResults.push(await request('/assets/provinces-8857.json', { 'Accept-Encoding': 'gzip' }));
    }
    const assetWallSeconds = Number(process.hrtime.bigint() - assetStart) / 1e9;
    const assetAfter = readProcess(pid);
    output.staticMapAsset = {
      sourceBytes: fs.statSync(sourcePath).size,
      responses: summary('GET /assets/provinces-8857.json gzip (opt-in)', assetResults),
      wallSeconds: Math.round(assetWallSeconds * 1000) / 1000,
      serverCpu: cpuDelta(assetBefore, assetAfter, assetWallSeconds),
      serverRssKbBefore: assetBefore?.rssKb ?? null,
      serverRssKbAfter: assetAfter?.rssKb ?? null
    };
  }

  let idleCpu = null;
  if (pid && idleSeconds > 0) {
    const before = readProcess(pid);
    const start = process.hrtime.bigint();
    await new Promise(resolve => setTimeout(resolve, idleSeconds * 1000));
    const after = readProcess(pid);
    const wallSeconds = Number(process.hrtime.bigint() - start) / 1e9;
    idleCpu = {
      wallSeconds: Math.round(wallSeconds * 1000) / 1000,
      cpu: cpuDelta(before, after, wallSeconds),
      rssKbBefore: before?.rssKb ?? null,
      rssKbAfter: after?.rssKb ?? null
    };
  }
  if (idleCpu) output.idleProcessSample = idleCpu;

  const burstCount = requests * 2;
  const processBefore = readProcess(pid);
  const burstStart = process.hrtime.bigint();
  let next = 0;
  const burstResults = await Promise.all(Array.from({ length: Math.min(concurrency, burstCount) }, async () => {
    const local = [];
    while (next < burstCount) {
      const index = next++;
      local[index] = await request('/api/game', { 'Accept-Encoding': 'gzip' });
    }
    return local;
  }));
  const burstWallSeconds = Number(process.hrtime.bigint() - burstStart) / 1e9;
  const processAfter = readProcess(pid);
  const flattened = burstResults.flat().filter(Boolean);
  output.concurrentGzipBurst = {
    ...summary(`GET /api/game gzip (${burstCount} requests, concurrency ${concurrency})`, flattened),
    wallSeconds: Math.round(burstWallSeconds * 1000) / 1000,
    serverCpu: cpuDelta(processBefore, processAfter, burstWallSeconds),
    serverRssKbBefore: processBefore?.rssKb ?? null,
    serverRssKbAfter: processAfter?.rssKb ?? null
  };

  if (pid) output.processSample = readProcess(pid);
  agent.destroy();
  console.log(JSON.stringify(output, null, 2));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
