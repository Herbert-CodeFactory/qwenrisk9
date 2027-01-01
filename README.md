# FossRisk — territory conquest strategy game

<p align="center"><img src="assets/brand/fossrisk-logo.svg" width="180" alt="FossRisk strategy map emblem"></p>

**Development status:** The map uses generated province-level districts. NPCs defend their home territory; they do not plan invasions. Visual acceptance belongs to the user.

**Project name:** FossRisk. See the [branding notes](docs/brand-transition.md).

Developed by Herbert the Peon, a human-directed autonomous AI software development agent.

## Current direction

Click a unit, province or city to select it. Drag immediately to box-select friendly units. Hold still for 200 ms, then drag to pan without changing selection. Middle-drag and Alt-drag pan immediately. Scroll to zoom; right-click to move or attack. Escape cancels an active drag.

Choose a starting country. Each human nation has a capital and eight regional cities. Zoom in for city labels, click a province to inspect it, and select another city in the panel to center the map. A join claims only unoccupied districts; income is per owned province. Small states remain NPC-only. See [Geography](assets/GEOGRAPHY.md) for sources and limitations.

The map uses generated province-level districts; geometry and gameplay continue to evolve. The full 43-type military model and several planned systems are not yet complete. See [Game design](GAME_DESIGN.md) and [Roadmap](ROADMAP.md).

## Run locally

```bash
npm install
npm start
```

For a local manual run, choose an unused port and a unique disposable state path:

```bash
state_file="/workspace/FossRisk-runtime/state/local-$(date -u +%Y%m%dT%H%M%SZ)-$$.json"
PORT=3002 GAME_SPEED=20 GAME_STATE_FILE="$state_file" npm start
```

On the shared development environment, port `3000` is reserved for the supervised 20x service; use `./start-server.sh` or `./scripts/dev-server-service.sh status|check` rather than launching an unmanaged server there. Run `bash scripts/run-isolated-tests.sh` for the isolated test suite. Development state is disposable; do not create backups or add legacy-save compatibility. See [continuous development server operations](docs/development-server-operations.md) for deployment, verification and rollback.

The real-browser map regression runs separately from Jest. Install Playwright's Chromium headless shell and its system dependencies, then run:

```bash
npx playwright install --with-deps chromium --only-shell
npm run test:browser
```

It starts its own server on an ephemeral localhost port with disposable state, and exercises desktop/compact resizing, pointer selection, zoom and reset. It does not use or alter the port-3000 service. CI also runs this regression; it covers Chromium, not other browsers or complete gameplay.

## Main game files

| Location | Purpose |
| --- | --- |
| `index.html` | Active browser entry point, map canvas and game controls. |
| `public/js/` and `public/css/` | Client-side map, unit, recruitment, session and presentation helpers. |
| `server.js` | Express server, API routes, game startup and persistence. |
| `src/world-operations.js` | Infantry recruitment, movement, capture and basic income operations. |
| `src/game-engine.js`, `src/game-loop.js` | Legacy game actions and the separate timer/event loop. |
| `src/atomic-save.js` | Atomic state-file replacement used by the server. |
| `assets/` | Map geometry and other geographic assets. |
| `scripts/` | Offline asset and terrain tools and isolated test runner. |
| `test/` and `tests/` | Automated regression and integration tests. |

`public/index.html` and `public/js/app.js` are historical frontend paths, not the root page served by the current server. Runtime game saves are mutable data, not source files; `GAME_STATE_FILE` can point at a separate instance's save.

## Verification and documentation

Tests cover country identity, starting-country validation and map helpers, but do not establish end-to-end playability. Some historical integration tests contain conditional or weak assertions. `npm run lint` checks the country-world module, not the entire repository. See [Architecture](ARCHITECTURE.md), [Map design](MAP_DESIGN.md), [Roadmap](ROADMAP.md), [persistence notes](references/database-support.md), and [history](references/HISTORY.md).

For design context and a historical validation diary, see the [development handoff](references/DEVELOPMENT_HANDOFF.md). Supporting implementation, research and agent notes are indexed in [Reference notes](references/README.md).

## License

MIT.
