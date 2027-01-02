# Initial-load performance baseline (2027-01-02)

## Scope and method

This replaces the exploratory single-run memo with repeatable measurements of the page actually served by the candidate built from the requested `origin/dev` base `c181c166925461a6f5d937e49870b8097be2aa99`. The measurement branch already contained the memo-only commit `fafe40e0ae5eceb7b2efb14994bfc59c526f041a` when this harness run was made; no production files were changed. The isolated candidate used an ephemeral loopback port and disposable `GAME_STATE_FILE`; the supervised port 3000 and its state were not touched. The harness cleans up the server, browser profile and state after each run.

The committed harness uses Node's built-ins and the installed `ws` dependency to speak Chrome DevTools Protocol to the installed Chromium binary; it does not require Playwright. Three cache-disabled fresh navigations were measured per network profile, with a 1,000 ms post-ready-or-timeout settle interval and a 100 ms CDP terminal-event flush. Browser viewport was 780x380 at device scale factor 1 (the same Chromium executable reports 780x380 in headless mode). The runs measured the served spectator page and clicked the enabled spectator entry before testing the app-ready proxy.

- Fast: 0 ms emulated latency, unlimited down/up.
- Typical: 150 ms latency, 200,000 B/s down (1.6 Mbps), 93,750 B/s up (750 kbps).
- Slow: 400 ms latency, 50,000 B/s down (0.4 Mbps), 25,000 B/s up (0.2 Mbps).

FCP comes from Paint Timing. `readyProxyMs` is navigation-relative time until the existing `previewFit`, game state, and nonzero canvas are present; it is an application-ready proxy, not TTI. The TBT proxy sums `max(longTask.duration - 50 ms, 0)` for long tasks beginning from FCP up to the app-ready timestamp or the 60,000 ms cutoff. It is not Lighthouse TBT. Resource Timing is collected after the proxy/deadline plus settle; raw CDP records retain response status, timing, received bytes, terminal events and requests still in progress. This includes resources loaded after `load` and partial transfers at cutoff.

## Observed results

These are per-profile median / nearest-rank p75 over three independent navigations (`n=3`); with only three samples, p75 equals the largest sample and is an exploratory reference, not a statistically stable target.

| Profile | FCP ms | DCL ms | load event ms | Map-ready proxy ms | Interval TBT proxy ms | Ready runs |
|---|---:|---:|---:|---:|---:|---:|
| Fast | 96 / 3,356 | 110.6 / 3,383.7 | 112.4 / 3,385.1 | 14,292.1 / 17,934.7 | 13,132 / 13,362 | 3/3 |
| Typical | 784 / 796 | 2,121.5 / 2,137 | 14,679.7 / 14,683 | right-censored at 60,000 in 3/3 | 12 / 18 | 0/3 |
| Slow | 2,716 / 2,732 | 8,537.5 / 8,604 | 58,708.8 / 58,716.2 | right-censored at 60,000 in 3/3 | 0 / 0 | 0/3 |

Fast FCP varied widely (56, 3,356, 96 ms), so its p75 is the slowest run. Do not interpret that one short sample set as a stable performance budget. Typical and slow map-ready measurements are right-censored, not passes or measured 60-second readiness values. Their TBT numbers use a 60-second interval and are not directly comparable to the fast app-ready interval.

The largest fast-profile Resource Timing transfer was `/assets/provinces-8857.json`: 73,354,861 transferred bytes (73,354,561 encoded body bytes) in each of the three runs; median recorded duration was 1,166.9 ms. It dominates the 81,096,462 B p75 sum of Resource Timing `transferSize` fields. On the typical profile, CDP recorded about 21.95 MB of body bytes / 7.67 MB encoded bytes for this asset before the deadline; on slow it recorded about 2.81 MB / 0.98 MB. These partial responses correlate with the 0/3 ready outcomes, but this is an observation, not proof of a safe optimization. No production tuning was attempted.

The page polls `/api/game` every second using `X-Game-Version`; the server intentionally returns bodyless HTTP 204 when the version is unchanged. For these responses Chromium Resource Timing records `responseEnd`, while CDP reports `net::ERR_ABORTED` without `loadingFinished`. The report retains these events in raw JSON, calls them out separately, and does not mislabel them as application errors. Resource Timing entries can have partial transfer sizes; consult the CDP received-byte records in the JSON for requests still active at the capture cutoff.

Separate, unshaped loopback HTTP samples (15 each per route/profile, five before each of three browser runs) measured:

| Profile | `/` TTFB median/p75 ms | `/` complete median/p75 ms | `/api/game` TTFB median/p75 ms | `/api/game` complete median/p75 ms | `/api/game` bytes median/p75 |
|---|---:|---:|---:|---:|---:|
| Fast | 1.30 / 1.97 | 1.56 / 2.16 | 32.77 / 35.96 | 33.92 / 38.78 | 1,784,527 / 1,784,527 |
| Typical | 1.01 / 1.42 | 1.09 / 1.51 | 26.50 / 32.40 | 28.04 / 35.81 | 1,784,527 / 1,784,527 |
| Slow | 1.40 / 2.19 | 1.54 / 2.34 | 28.84 / 35.13 | 29.72 / 35.83 | 1,784,527 / 1,784,527 |

These server samples are not subject to the browser's CDP network emulation. The full route samples and per-run details are in `initial-load-performance-results.json`; the derived tables are in `initial-load-performance-results.md`.

## Baseline references and limitations

Guardrails are explicitly provisional p75 references derived from these observations, not guessed targets and not pass/fail thresholds. FCP, DCL and document-transfer references are reported for each profile. Map-ready, interval TBT proxy and Resource Timing transferSize-sum references are only emitted for fast, because all three fast runs reached the app-ready proxy; typical/slow have no ready/resource/TBT guardrail. Even for fast, n=3 is too small to establish a durable service-level target.

True TTI and standards-defined Lighthouse TBT were unavailable in this installed environment; the app-ready and long-task interval proxies are reported instead. CDP emulation is not a real carrier network. No production optimization was implemented because the measurements alone do not prove a safe isolated change. The 73 MB province JSON and the page's large `/api/game` response are concrete follow-up candidates for a separate, controlled optimization experiment.

## Reproduction and verification

Run from the repository root with Node and an installed Chromium. `ws` is already declared and installed; Playwright is declared in `package.json` but was not resolvable in this worktree, so this harness avoids it. Chromium selection checks `CHROMIUM_PATH`, then `/opt/hermes/tools/chromium-1248/chrome-linux64/chrome`, then common system paths.

```sh
node --check scripts/initial-load-metrics.js
node scripts/initial-load-metrics.js --runs 3 --settle-ms 1000 \
  --output docs/initial-load-performance-results.json
node scripts/initial-load-metrics.js --from-json docs/initial-load-performance-results.json
```

The run starts the candidate only on a fresh loopback port (never 3000), uses an isolated state file under `${TMPDIR:-/opt/data/cache/scratch}`, measures three profiles, then terminates and removes its disposable state. For a shorter focused run use `--profiles fast --runs 3`. The report is for the exact Chromium and host build recorded in its JSON; use identical host/browser conditions for comparisons.

The harness and baseline are measurement/reporting only. No `server.js`, renderer, HTML, package manifest or browser regression harness files were modified.
