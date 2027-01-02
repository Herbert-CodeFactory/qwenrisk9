# Initial-load performance baseline (2027-01-02)

## Scope and method

Measured the served `/` page from commit `c181c166925461a6f5d937e49870b8097be2aa99` on an isolated candidate server at `127.0.0.1:31743`. The server used `GAME_STATE_FILE=/opt/data/cache/scratch/fossrisk-metrics-20270102.json`; port 3000 and its state were not accessed. Browser cache was disabled for the three reported navigations. Browser Network emulation settings were: fast (0 ms / unlimited), typical (150 ms latency, 1.6 Mbps down, 750 kbps up), slow (400 ms latency, 400 kbps down, 200 kbps up). These are single exploratory runs, not statistically stable benchmarks.

Data came from Chromium Navigation/Resource Timing and Paint Timing after each page's `load` event (slow load had not completed at sampling). Times below are milliseconds from navigation start, except response sizes. `DOMContentLoaded` is provided only as a ready-state proxy; it is **not TTI**. No Total Blocking Time was captured. The external browser session does not provide a repo-runnable automation harness, and the repository's declared Playwright package could not be resolved from the worktree, so these measurements cannot honestly be presented as a repeatable committed browser test.

## Observed browser results

| Profile | FCP | DOMContentLoaded proxy | `load` event | document responseStart | Document transfer |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fast | 252 | 257 | 258 | 4.2 | 119,202 B |
| Typical | 816 | 2,161 | 14,667 | 3.3 | 119,202 B |
| Slow | 2,628 | 8,453 | not complete at sample | 4.1 | 119,202 B |

Fast-profile resource timing captured 27 resources totaling **1,242,080 transferred bytes**. Largest entries were `assets/terrain/natural-earth-4096.jpg` (845,714 B), `/api/game` (233,570 B), and `assets/natural-earth-50m-countries.geojson` (3,083,790 B). The geojson request was initiated after the `load` event and therefore is not included in that 27-resource figure; its size is a separate observed resource transfer and must not be added to that total without double-checking the browser's complete lifetime resource list. `night-atlas.js` was 35,595 B and the two CSS files were 30,364 B combined.

The initial unshaped cold navigation before cache disabling separately recorded FCP 144 ms, DCL 146 ms, `load` 149 ms, and a 119,202 B document. The cache-disabled fast repeat (252 ms FCP) differed materially, so the 144 ms observation is retained as variance evidence, not mixed into the profile table. Browser process warm-up and sampling/coldness are uncontrolled.

## Budgets and interpretation

These are **provisional baseline guardrails, not targets or passes**: per-profile FCP caps of 252/816/2,628 ms and DCL-proxy caps of 257/2,161/8,453 ms (fast/typical/slow), plus 1,242,080 B as a fast-profile observed transfer reference. They are anchored to the largest reported single run in each measured profile and have no statistical margin. A future regression harness should collect repeated cold and warm runs, report median and p75, wait for an explicit app-ready marker, include the complete post-load resource set, and only then establish meaningful budgets. No metric is declared passing here.

Notable follow-up: FCP remains relatively early while the page continues loading substantially longer on constrained profiles; the image and country geometry are large, and the game API response is also sizable. These are candidates for investigation, not proof that changing or deferring them is safe. No production code was changed.

## Reproduction limitations and commands

The candidate was started with:

```sh
PORT=31743 HOST=127.0.0.1 GAME_STATE_FILE=/opt/data/cache/scratch/fossrisk-metrics-20270102.json node server.js
```

The app served successfully from the alternate port and Chromium loaded it. `npm test -- --runInBand` completed with 106 suites passed and 1 suite failed: `tests/ci.test.js` requires an isolated `TEST_PORT` and test log/state environment, which this browser-only benchmark server was not configured to provide. `npm run lint` exited 0 with its existing warning that `src/map/country-world.js` is ignored by ESLint. `npm run build:map-assets` exited 0. Playwright itself could not be resolved from this worktree, so no automated browser regression test was run.
