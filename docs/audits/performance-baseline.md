# Performance and scalability baseline

- **Measured:** 2026-12-31 UTC
- **Code baseline:** refreshed `origin/dev` at `e273f808cff9b75ecb6c382238b3f97653895aab`
- **Scope:** Independent read-only audit. No production or gameplay code was changed.

## Executive summary

The unchanged-state poll path remains cheap: a matching game revision returns an empty `204` before snapshot construction. A refreshed one-player run measured a 0.68 ms median for that path. The most significant update since the first audit is the province geometry asset: it has grown from 65.09 MB to 223.16 MB on disk (3.43×); gzip delivery is now 73.35 MB (2.63× the earlier compressed payload). A cold loopback request took 2.19 s and raised process RSS by about 328 MiB in a separate probe. Full snapshot generation, POST rollback clones and synchronous persistence remain scale-sensitive paths.

The refreshed test world had 4,697 provinces, 1,413 cities, one player, and revision 3. Twenty full gzip reads at concurrency 5 completed in 0.384 s, with median latency 95.47 ms and p95 117.77 ms; process CPU was 0.63 s (163.91% of one core). Measurements are local WSL loopback results, not production capacity limits.

## Measurement method and limits

- Started isolated servers from the refreshed worktree on dynamically selected loopback ports, with `ENABLE_GAME_LOOP=true` and disposable saves under `/opt/data/cache/scratch/`. No live save or other agent's server was used.
- Used `scripts/benchmarks/performance-baseline.js` for read-only GET measurements and Linux `/proc` CPU/RSS samples. The `--include-map-asset` option is opt-in because it triggers compression of the full 223 MB asset.
- Prepared a one-player disposable state with one `POST /api/join`, then confirmed its save hash was unchanged across the GET-only harness run. A separate two-request probe measured the cold and warm geometry calls individually; all test servers and temporary saves were removed after use.
- Environment: Linux x86_64 (WSL), Node `v26.12.1`, 24 logical CPUs, approximately 16.7 GB reported memory.
- API samples were small (10 sequential samples; three `/api/map` samples); their empirical p95 is therefore not a stable service-level percentile. The 20-request burst is a stress point, not a saturation curve. All HTTP timing was loopback timing.

## Measured baseline

| Path / scenario | Observed result |
|---|---|
| Refreshed state | 4,697 provinces, 1,413 cities, one player, revision 3. |
| Idle process, 60 s after geometry load | CPU increased 0.01 s; RSS was 547,972 → 548,004 KB. A later burst sample read 548,004 → 289,364 KB, so RSS was not monotonic; exact heap/native allocation attribution remains unmeasured. |
| `GET /api/game`, identity | 1,749,039 response bytes; median 16.64 ms, p95 23.21 ms (10 samples). |
| `GET /api/game`, gzip | 233,719 response bytes; median 19.85 ms, p95 30.69 ms (10 samples). Gzip reduced this response by 86.64%. |
| Unchanged conditional `GET /api/game` | `204`, zero body bytes; median 0.68 ms, p95 1.05 ms (10 samples). |
| `GET /api/map` | 1,155,497 identity bytes; median 7.09 ms, p95 7.35 ms (three samples). |
| 20 full gzip game reads, concurrency 5 | 233,719 bytes each; median 95.47 ms, p95 117.77 ms, max 117.97 ms; 0.384 s wall time; 0.63 process CPU-seconds (163.91% of one core). |
| Current province geometry asset | 223,163,362 source bytes; 73,354,796 gzip bytes. One cold request took 2,189.27 ms and about 2.45 process CPU-seconds, with RSS 163,028 → 499,064 KB (+328.16 MiB). A warm request took 113.69 ms and about 0.05 CPU-seconds; RSS was 499,064 → 499,100 KB. One request per condition; not a percentile estimate. |
| One successful join on a disposable save | 59.75 ms end-to-end (one sample); serialized save grew from 2,537,068 to 2,541,544 bytes (+4,476). This does **not** isolate serialization, write, or fsync time. |
| Current geometry conditional GET | After the gzip response established an ETag, `If-None-Match` returned `304` with zero body bytes. |

The per-client browser interval is 1 s (`index.html:2050–2110`): 3,600 poll attempts per connected client per hour. This is a source-derived rate, not a load-test extrapolation. Most unchanged polls are efficient `204`s, but each changed-state response still carries the full snapshot.

## Findings ranked by severity

### 1. Critical for map-first startup and per-process memory: large map asset cold compression and retained cache

`assets/provinces-8857.json` is now 223.16 MB, up from 65.09 MB at the first audit baseline. The route at `server.js:199–215` reads and gzips the full file at level 1 on first access to a version, then retains the compressed buffer in the process-local `mapTransfers` map. The current gzip response is 73.35 MB, up 2.63× from 27.86 MB. A separate cold request took 2.19 s and 2.45 process CPU-seconds; process RSS rose by 328.16 MiB (163,028 → 499,064 KB). A warm request took 114 ms. In a separate full-harness run RSS stayed near 548 MB through a 60 s idle sample, then fell after a request burst; this is a measured RSS pattern, not proof that all of the increase is live cached memory. The browser preloads this asset (`index.html:4`) and fetches it for map drawing (`index.html:646–648`). Current ETag validation returned `304` with no body, avoiding repeat transfer for a client with a matching validator; it does not reduce first-download cost.

**Recommendation:** Pre-generate immutable compressed assets during build/deploy, use a content-versioned immutable cache policy, and evaluate simplified/progressive geometry or regional/LOD delivery. Avoid recompressing and retaining a full asset separately in every game process.

**Complexity:** Low–medium for build-time precompression and cache headers; medium–high for geometry LOD/progressive delivery.

**Expected benefit:** Remove about 2.45 CPU-seconds of cold compression per asset-version/process and reduce first-view latency. Pre-compressed streaming or external static delivery could avoid materializing the full 223 MB source in each game process. Profile heap/native allocations before claiming a specific RSS reduction.

### 2. High under concurrent full-state polling: snapshot construction and gzip per response

`server.js:592–626` reconstructs public players, walks provinces and cities, calculates economy bonuses/forecasts, assembles a snapshot, stringifies it, and gzips each full response. `CityEconomy.forecast` walks provinces (`src/city-economy.js:38–50`). The current one-player response is 1.75 MB uncompressed and 233.7 KB gzip. Twenty full gzip reads measured 0.63 CPU-seconds in 0.384 s with p95 117.77 ms. The one-second poll is in `index.html:2050–2110`; the version check at `server.js:601–602` is an effective fast path for unchanged state. The burst forced full responses and is not a multi-client changed-state simulation.

**Recommendation:** Preserve the `204` fast path. Profile and consider caching the serialized/compressed snapshot by a complete state-version key, calculating derived values once per relevant revision, and/or sending a bounded delta/event stream. Add jitter/backoff for clients and guard against overlapping requests if a response exceeds the poll period.

**Complexity:** Medium for revision-keyed snapshot caching; medium–high for a correct delta/event protocol.

**Expected benefit:** Lower repeated CPU and tail latency when many clients observe the same change; fewer duplicate bytes if deltas are substantially smaller. Benefit depends on change rate and must be measured with multiple clients.

### 3. High for mutation bursts: whole-world rollback copies plus synchronous save path

Every POST enters the `/api` middleware and creates structured clones of the full game state and session/player maps (`server.js:227–247`), even before the handler determines whether it will save. `saveGameState` normalizes every province, pretty-serializes the complete state, writes an atomic snapshot, and captures another rollback copy after commit (`server.js:330–355`). `src/atomic-save.js:24–109` uses synchronous file operations, file `fsync`, atomic rename, and directory `fsync`. The refreshed successful join probe took 59.75 ms end-to-end and grew a 2.54 MB save by 4,476 bytes; this single measurement cannot attribute time to disk versus cloning, normalization, or serialization.

**Recommendation:** Instrument each phase first. Then consider a serialized writer queue/coalescing policy and a mutation-specific rollback or draft strategy, while preserving atomic durability and request ordering. Do not remove fsync guarantees without a separate durability decision.

**Complexity:** Medium–high.

**Expected benefit:** Lower mutation latency and event-loop stalls, less clone/GC pressure, and fewer repeated full-state writes when safe to coalesce.

### 4. High if multiple simultaneous games are required: one-world process model

`server.js:224` stores one module-level `gameState`; startup loads one `STATE_FILE` (`server.js:251–321`), and the session store and game-loop references are process-global (`server.js:113–119`, `server.js:1466–1535`). `PORT` and `GAME_STATE_FILE` are configurable (`server.js:140–143`), so separate processes with separate ports/files are a possible manual isolation strategy. There is no in-process game registry, per-game context/router, or shared multi-instance persistence layer. The process-local geometry cache also makes per-process memory grow with each worker.

**Recommendation:** If multi-room hosting becomes a requirement, prototype explicit `GameContext` ownership (state, sessions, loop, persistence) and instance routing, or deliberately adopt process-per-game isolation behind a dispatcher. Benchmark both before choosing.

**Complexity:** High.

**Expected benefit:** Independent games without state/session collisions and controllable resource isolation; process-per-game is simpler but duplicates process and asset-cache memory.

### 5. Medium, growth-dependent: retained player records, unit/order growth, and repeated scans

`PlayerSessionStore.register` adds records to both `players` and `sessions`; periodic expiry cleanup removes expired sessions but never deletes corresponding player records (`server.js:32–35, 48–67, 94–110, 117–119`). These retained records are also included in the full rollback clone on every POST (`server.js:227–231`). Recruitment appends orders and sorts the entire queue (`src/world-operations.js:142–162`). World advancement repeatedly filters and sorts moving units to select the next arrival (`src/world-operations.js:64–66`). Attacks mark lethal targets as `destroyed` but the unit remains in `state.units` (`src/world-operations.js:285–308`); no production cleanup/removal path was found. Consequently destroyed units remain in saved state and full API snapshots, and movement/combat/economy scans get more expensive as the list grows. The client also filters the full recruit queue each second (`index.html:2043–2048`). No large-queue or long-soak growth test was run.

**Recommendation:** Define retention/capacity policies for session-player records and game orders; delete orphan player records only when no active session or game-state reference depends on them; compact archived/destroyed units when safe; use a deque or priority queue for due work instead of full-array sorting; index common owner/province lookups if profiling shows they dominate.

**Complexity:** Medium.

**Expected benefit:** Bound process-memory and save/payload growth; reduce rollback-clone cost and per-order/per-arrival work as game history grows.

### 6. Medium for future event-heavy simulation: tick queue scan and active-order retention

`GameLoopManager` ticks every second (`src/game-loop.js:20–25, 98–130`) and scans the full event queue, partitions due/pending entries, then sorts due events (`src/game-loop.js:136–144`). `queueEvent` appends to the queue and, when `app.processId` exists, also inserts into `activeOrders` (`src/game-loop.js:227–242`). The active-order map has no corresponding deletion in the inspected lifecycle. No production runtime `queueEvent` caller was found, so this is a future-path risk, not a measured current workload. The enabled loop's idle process CPU was negligible in the short samples.

**Recommendation:** Before increasing event volume, benchmark at representative queue sizes; prefer a due-time heap/timer wheel and remove terminal orders from active tracking. Avoid waking a full scan every second when there is no due event.

**Complexity:** Medium.

**Expected benefit:** Lower per-tick CPU and bounded event bookkeeping as the real-time feature set grows.

## Delegable follow-up tasks

The prioritized backlog, with independent scopes, complexity estimates, dependencies and expected benefits, is in [`docs/audits/performance-baseline-backlog.md`](performance-baseline-backlog.md). Priorities are P0 map asset delivery, P1 snapshot fan-out/polling, P2 persistence and rollback profiling, P3 bounded state retention, P4 multi-instance hosting model, and P5 future simulation scheduling.

## Map asset delivery follow-up

- **Measured:** 2027-01-01 UTC
- **Baseline:** `dbbc7712816e259ef1fcf73ab7be64e9448383ea` (runtime gzip on first request, then cached compressed bytes)
- **Candidate:** same application revision plus build-time gzip sidecars and a shared in-memory compressed-sidecar cache.
- **Asset identity:** 223,161,706 source bytes, SHA-256 `79adee25a4e710dff565a4ff602fc3740bdd6503662b065231e015c82ecb73fb`; the sidecar is 73,354,561 bytes. Decompressing the served representation matched every source byte.

Two isolated loopback servers were compared on the same host, each with a fresh disposable save and the same asset. Each cold and warm sample was a burst of 20 concurrent full gzip GETs. Results are local stress-point measurements, not production capacity limits:

| Metric | Runtime compression baseline | Precompressed sidecar candidate |
|---|---:|---:|
| Cold burst p95 | 4,024.02 ms | 1,169.23 ms (-70.94%) |
| Warm burst p95 | 1,430.58 ms | 1,139.40 ms (-20.35%) |
| Server CPU during cold burst | 344 ticks / 3.44 s | 47 ticks / 0.47 s (-86.34%) |
| RSS increase during cold burst | 349,636 KB / 341.44 MiB | 64,908 KB / 63.39 MiB (-81.44%) |

Both implementations returned `304` with an empty body for a matching ETag. The candidate caches one loaded sidecar buffer per asset/version; it therefore still retains roughly 73 MB for the province asset, but avoids reading and gzipping the 223 MB source in the serving process. Build-time `.gz.meta` manifests bind sidecars to the source file version and compressed SHA-256; the response ETag is content-derived. Runtime gzip remains available when a sidecar or manifest is absent or mismatched. These results cover HTTP map-asset delivery only, not browser frame time, pan/zoom latency, or the full application startup path.

### Manifest validation optimization

The first manifest-backed candidate (v2) still streamed and SHA-256 hashed the full source asset and re-hashed the compressed sidecar on the first request after process start. Manifest v3 records source and sidecar file identities at build time; serving validates those metadata fields, reads the compressed sidecar once into the existing cache, and uses its build-time SHA-256 as the ETag. This removes request-time hashing while retaining fallback compression when the manifest or file identities do not match.

Three fresh Node processes per version served the same 223,161,706-byte source and 73,354,561-byte sidecar. Each first GET returned the full gzip body, which was byte-compared with the built sidecar. Each process then handled a 20-request conditional burst at concurrency 5; every request returned `304` with an empty body. The operating-system file cache was warm from asset generation. First-request CPU is combined server and local benchmark-client CPU, not server-only; RSS is omitted because the same process hosted the server and collected response buffers. These are matched local measurements, not browser or production-capacity claims.

| Metric | Manifest v2 | Manifest v3 | Change |
|---|---:|---:|---:|
| First full GET latency, median (range) | 1,254.15 ms (815.97–1,308.39) | 382.55 ms (374.70–485.83) | -69.5% |
| First-request combined CPU, median (range) | 1.628 s (1.151–1.685) | 0.520 s (0.514–0.655) | -68.1% |
| Conditional burst p95, median (range) | 28.71 ms (20.62–31.08) | 14.63 ms (13.40–36.99) | -49.0% |

## Validation performed

- `node --check scripts/benchmarks/performance-baseline.js` and `node scripts/benchmarks/performance-baseline.js --help` passed.
- `npm run lint` passed.
- `npm run test -- --runInBand --silent` passed: 105 suites, 654 tests. Because the isolated worktree had no local dependency install, the run used a temporary symlink to the existing `dev` worktree's `node_modules`; it was removed afterward. The test server and save were disposable and isolated.
- `git diff --check` and `git diff --cached --check` passed after staging the intended audit files.

## Reproduction

Run the read-only harness against an already-running isolated server:

```sh
PERF_CLK_TCK="$(getconf CLK_TCK)" node scripts/benchmarks/performance-baseline.js \
  --url http://127.0.0.1:PORT --requests 10 --concurrency 5 --pid PID
```

Set `PERF_CLK_TCK` from `getconf` when measuring process CPU on Linux; the harness has a default of 100 ticks/second. Add `--include-map-asset` to fetch the large geometry asset; this can exercise cold compression and should not be pointed at a shared/live server. The harness sends GET requests only. It does not start a server or mutate game state.
