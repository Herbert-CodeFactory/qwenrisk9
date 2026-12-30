# Performance and scalability baseline

- **Measured:** 2026-12-30 UTC
- **Code baseline:** `origin/dev` at `310f03ff9657a2b9134c3ba32951d9ccaf18d4ec`
- **Scope:** Independent read-only audit. No production or gameplay code was changed.

## Executive summary

The single-process server is quiet at idle, and the unchanged-state poll path is cheap: a matching game revision returns an empty `204` before snapshot construction. The scale-sensitive paths are different: each changed-state `GET /api/game` rebuilds and gzips a full world snapshot; every POST takes full-state rollback clones and synchronous persistence work; and the first request for the large province geometry asset performs expensive compression and retains a large per-process cache.

The tested world had 4,697 provinces, 1,413 cities, one player, and revision 3. A 20-request gzip burst (five concurrent workers) measured 0.85 process CPU-seconds in 0.554 wall-seconds, with median response latency 121 ms and p95 222 ms. The geometry asset was 65.09 MB on disk and 27.86 MB over gzip; its cold request took 1.03 s and raised RSS from 61.8 MB to 179.5 MB. These are local WSL measurements, not production capacity limits.

## Measurement method and limits

- Started an isolated server from this worktree on `127.0.0.1:31741`, with `ENABLE_GAME_LOOP=true` and a disposable save under `/opt/data/cache/scratch/`. No live save or other agent's server was used.
- Used `scripts/benchmarks/performance-baseline.js` for read-only GET measurements and Linux `/proc` CPU/RSS samples. Its optional map-asset probe can trigger cold compression; use it deliberately.
- Measured the join/write path once against a second short-lived server and a disposable copy of the save. That process was stopped and its temporary directory removed. The saved-state hash for the read-only benchmark server was identical before and after the benchmark.
- Environment: Linux x86_64 (WSL), Node `v26.12.1`, 24 logical CPUs, approximately 16.7 GB reported memory.
- API samples were small (10 sequential samples; three `/api/map` samples); their empirical p95 is therefore not a stable service-level percentile. The 20-request burst is a stress point, not a saturation curve. All HTTP timing was loopback timing.

## Measured baseline

| Path / scenario | Observed result |
|---|---|
| Idle process, 60 s after geometry cache was warm | CPU increased about 0.02 s; RSS stayed near 179.5–179.9 MB. A separate 10 s idle sample recorded zero CPU ticks. |
| `GET /api/game`, identity | 1,727,235 response bytes; median 16.70 ms, p95 42.57 ms (10 samples). |
| `GET /api/game`, gzip | 232,024 response bytes; median 22.72 ms, p95 54.95 ms (10 samples). Gzip reduced the response by 86.57%. |
| Unchanged conditional `GET /api/game` | `204`, zero body bytes; median 0.77 ms, p95 1.54 ms (10 samples). A separate 50-sample run measured a 0.52 ms median. |
| `GET /api/map` | 1,119,493 identity bytes; median 11.28 ms, p95 13.97 ms (three samples). |
| 20 gzip game reads, concurrency 5 | 232,024 bytes each; median 121.49 ms, p95 221.73 ms; 0.554 s wall time; 0.85 process CPU-seconds (153.45% of one core); RSS 173,404 → 216,996 KB. |
| Cold `GET /assets/provinces-8857.json` | 65,087,724 source bytes; 27,859,174 gzip bytes; 1,033.7 ms. RSS 61,756 → 179,476 KB and process CPU time 4.32 → 5.64 s. |
| Warm geometry request | 27,859,174 bytes in 33.05 ms. RSS remained about 179.5 MB; after another 60 s idle it was about 179.9 MB. |
| One successful join on a disposable save | 61.98 ms end-to-end (one sample); serialized save grew from 2,543,713 to 2,545,389 bytes (+1,676). Process CPU advanced five 10 ms ticks. This does **not** isolate serialization, write, or fsync time. |

The per-client browser interval is 1 s (`index.html:2050–2110`): 3,600 poll attempts per connected client per hour. This is a source-derived rate, not a load-test extrapolation. Most unchanged polls are efficient `204`s, but each changed-state response still carries the full snapshot.

## Findings ranked by severity

### 1. High for cold starts and each server process: large map asset cold compression and retained cache

`assets/provinces-8857.json` is 65.09 MB. The route at `server.js:199–215` reads and gzips the full file at level 1 on first access to a version, then retains the compressed buffer in the process-local `mapTransfers` map. The cold request took 1.03 s, consumed about 1.32 process CPU-seconds, and coincided with an RSS rise of about 115 MiB; RSS remained near 180 MB after a minute. The browser preloads this asset (`index.html:4`) and fetches it for map drawing (`index.html:646–648`). Conditional ETag requests were also verified to return `304`, so repeat transfer can be avoided after a client has the asset; this does not remove the first-download cost.

**Recommendation:** Pre-generate immutable compressed assets during build/deploy, use a content-versioned immutable cache policy, and evaluate simplified/progressive geometry or regional/LOD delivery. Avoid recompressing and retaining a full asset separately in every game process.

**Complexity:** Low–medium for build-time precompression and cache headers; medium–high for geometry LOD/progressive delivery.

**Expected benefit:** Remove first-view compression CPU and reduce first-download latency. Build-time delivery can also avoid the runtime cache; the observed post-cold RSS increase was about 115 MiB, but heap/native allocation profiling is needed to determine how much is reclaimable.

### 2. High under concurrent changed-state polling: full snapshot construction and gzip per response

`server.js:592–626` reconstructs public players, walks provinces and cities, calculates economy bonuses/forecasts, assembles a snapshot, stringifies it, and gzips each non-conditional response. `CityEconomy.forecast` walks provinces (`src/city-economy.js:38–50`). The 1.73 MB uncompressed snapshot becomes 232 KB, but the measured 20-request burst took 0.85 CPU-seconds and produced p95 latency of 222 ms. The one-second poll is in `index.html:2050–2110`; the version check at `server.js:601–602` is an effective fast path for unchanged state.

**Recommendation:** Preserve the `204` fast path. Profile and consider caching the serialized/compressed snapshot by a complete state-version key, calculating derived values once per relevant revision, and/or sending a bounded delta/event stream. Add jitter/backoff for clients and guard against overlapping requests if a response exceeds the poll period.

**Complexity:** Medium for revision-keyed snapshot caching; medium–high for a correct delta/event protocol.

**Expected benefit:** Lower repeated CPU and tail latency when many clients observe the same change; fewer duplicate bytes if deltas are substantially smaller. Benefit depends on change rate and must be measured with multiple clients.

### 3. High for mutation bursts: whole-world rollback copies plus synchronous save path

Every POST enters the `/api` middleware and creates structured clones of the full game state and session/player maps (`server.js:227–247`), even before the handler determines whether it will save. `saveGameState` normalizes every province, pretty-serializes the complete state, writes an atomic snapshot, and captures another rollback copy after commit (`server.js:330–355`). `src/atomic-save.js:24–109` uses synchronous file operations, file `fsync`, atomic rename, and directory `fsync`. The one successful join probe took 61.98 ms end-to-end for a 2.54 MB save; this measurement cannot attribute time to disk versus cloning, normalization, or serialization.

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

1. **Map delivery:** Compare build-time gzip/Brotli and at least two geometry LODs; report cold/warm latency, bytes, CPU, and RSS for one and several server processes.
2. **Snapshot fan-out:** Build a reproducible 1/5/20/50/100-client changed/unchanged polling test; compare current full snapshots with revision-keyed cached gzip and a delta prototype.
3. **Persistence profile:** Add disposable-state instrumentation for clone, normalize, stringify, write, file fsync, rename, and directory fsync. Propose a serialized writer design without changing durability semantics.
4. **Multi-instance spike:** Prototype per-game contexts or a process-per-game dispatcher using two disposable games; verify isolation of game state, player sessions, timers, save files, and asset memory.
5. **State growth:** Stress joins/session expiry and recruit/attack/movement; quantify retained player records, `units`, `recruitQueue`, save size, rollback-clone cost, and response size over long runs. Recommend safe retention/index structures.
6. **Simulation scheduling:** Benchmark `GameLoopManager` and `advanceWorld` with increasing event, moving-unit, and due-order counts; compare the current array scans/sorts with an indexed due-event structure.

## Validation performed

- `node --check scripts/benchmarks/performance-baseline.js` and `node scripts/benchmarks/performance-baseline.js --help` passed.
- `npm run lint` passed.
- `npm run test -- --runInBand --silent` passed: 105 suites, 654 tests. Because the isolated worktree had no local dependency install, the run used a temporary symlink to the existing `dev` worktree's `node_modules`; it was removed afterward. The test server and save were disposable and isolated.
- `git diff --cached --check` passed after removing Markdown trailing whitespace.

## Reproduction

Run the read-only harness against an already-running isolated server:

```text
node scripts/benchmarks/performance-baseline.js --url http://127.0.0.1:PORT --requests 10 --concurrency 5 --pid PID
```

Add `--include-map-asset` to fetch the large geometry asset; this can exercise cold compression and should not be pointed at a shared/live server. The harness sends GET requests only. It does not start a server or mutate game state.
