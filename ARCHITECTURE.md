# Technical architecture

Status as of December 11, 2026. See [README](README.md) for verified scope and [Roadmap](ROADMAP.md) for priorities. The game is not verified playable or production-ready.

## Current execution path

```text
Browser: root index.html (Canvas 2D) + public/js/map-viewport.js
                    ↕ HTTP /api/*
server.js (Express routes, state loading/saving)
                    ↕
src/game-engine.js and related gameplay modules
                    ↕
country-game-state.json (default mutable state)
```

`GAME_STATE_FILE` overrides the save path for isolated testing. The old `game-state.json` is not migrated or overwritten. `public/index.html` and `public/js/app.js` are separate historical frontend paths; the root page is the active entry point. A valid HTTP response does not verify map rendering or gameplay.

`assets/natural-earth-50m-countries.geojson` supplies country identities; `assets/world-basemap-8857.json` supplies corresponding projected geometry. `src/map/country-world.js` creates one territory per feature and classifies NPC-only countries. `src/attack-rules.js` checks land adjacency and ownership relationships for attack discovery and submission. The root page has one country map. Sea routes and autonomous NPC behavior remain unfinished. Provenance and limitations are in [Geography](assets/GEOGRAPHY.md).

The Express process is the current standalone game server. The Python geography scripts are offline asset builders and tests, not game-loop processes; they remain necessary to reproduce and verify map data. The server does not yet authenticate players, so callers can impersonate another player's actions. Other action routes also lack equivalent authorization and validation. Do not treat the current server as cheat-resistant or expose it as a trusted multiplayer service.

## Goals and verification

The current user-approved milestone has one territory per country, with larger countries player-selectable and selected small countries and city states NPC-only. Later design targets include many provinces per country, 3D units, movement, cities and economic buildings; see [Game design](GAME_DESIGN.md). Historical province-count goals are superseded by this explicit direction.

Run targeted regression and broader tests in isolated environments. Tests that post game actions need a disposable state file and separate server; use `bash scripts/run-isolated-tests.sh`. Check the actual served UI in a browser, including map interaction and persistence. Some historical tests have weak assertions; `npm run lint` covers only the country-world module. Do not infer end-to-end success from a passing suite.

## Regression prevention policy

1. **Fix before replacing:** Repair existing implementations before considering replacements or rewrites.
2. **Never reduce functionality silently:** Geographic coverage, province count and gameplay depth must not decrease without explicit user approval.
3. **Acceptance criteria are immutable:** Do not relax requirements to accommodate implementation difficulties.
4. **Review diffs for unintended deletions:** Before committing, verify no critical assets, state files, API endpoints or other functionality were removed accidentally.
5. **Selective experimentation:** Revert unsuccessful experiments promptly; do not accumulate broken or partial implementations.
6. **Distinguish implementation, tests and manual verification:** Code existence, automated test results and human visual verification are separate claims.
7. **Preserve the last known working implementation:** Record the exact recovery commit and its evidence. Preserve unrelated uncommitted work and saved state separately; `HEAD` or a clean server log is not automatically known-good.
8. **A regression is a regression:** Simpler implementations that remove capabilities are regressions, not improvements.

## Delivery workflow

Develop in a task-specific branch and separate worktree → test locally → review diffs → integrate with the current target branch → test the integrated result → commit, merge and push → verify the remote and inspect every relevant GitHub Actions run for the exact integrated commit. Follow the [concurrent Git workflow](AGENTS.md). Read failed logs; fix and retest. If an introduced regression cannot be safely repaired, selectively revert only the offending change when authorized, then test and inspect CI for the recovery commit. Do not force-push, rewrite shared history, weaken acceptance criteria or discard unrelated work. Pending, skipped, missing or inaccessible CI checks are not a pass; merging does not authorize deployment.

## Deployment and storage

Local development uses Node.js and Express; see [README](README.md). Database and container files exist as designs or implementations to investigate, but backend switching, migrations, production deployment and concurrency are not verified; see [Database and deployment notes](references/database-support.md). Treat credentials and persistent game state as user data.
