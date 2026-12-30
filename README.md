# FossRisk — territory conquest strategy game

**Development status:** The map uses generated province-level districts. NPCs defend their home territory; they do not plan invasions. Visual acceptance belongs to the user.

**Naming transition:** The game and project are now called FossRisk. The GitHub repository and local checkout remain `qwenrisk9` / `QwenRisk9` for now. See the [branding transition notes](docs/brand-transition.md).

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

Open http://localhost:3000. The new game defaults to `country-game-state.json`; the previous `game-state.json` is not migrated. `GAME_STATE_FILE` overrides the save path. Run `bash scripts/run-isolated-tests.sh` to execute tests against disposable state and a separate server. Do not run state-changing tests against a shared game.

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

For the next development agent, see the [50-step development handoff](references/DEVELOPMENT_HANDOFF.md). Supporting implementation, research and agent notes are indexed in [Reference notes](references/README.md).

## License

MIT.
