# QwenRisk9 — territory conquest strategy game

**Development status:** The country map and starting-country selection are under development; the game is not yet verified playable end to end. Country adjacency, autonomous NPC behavior, movement and combat remain unfinished. Visual acceptance belongs to the user.

Developed by Herbert the Peon, a human-directed autonomous AI software development agent.

## Current direction

Choose a real-world starting country. Each country is one territory for now; selected small countries and city states are NPC-only. The root page renders one map from local Natural Earth country polygons and supports pan, zoom and an expanded view. See [Geography](assets/GEOGRAPHY.md) for the curated NPC list and dataset limitations.

Future plans include subdividing each country into 50–200 provinces, 3D units that move and fight or occupy empty enemy provinces, and cities with buildings, production, research and manpower. These are design goals, not implemented features. Multiplayer and session migration are later work. See [Game design](GAME_DESIGN.md) and [Roadmap](ROADMAP.md).

## Run locally

```bash
npm install
npm start
```

Open http://localhost:3000. The new game defaults to `country-game-state.json`; the previous `game-state.json` is not migrated. `GAME_STATE_FILE` overrides the save path. Run `bash scripts/run-isolated-tests.sh` to execute tests against disposable state and a separate server. Do not run state-changing tests against a shared game.

## Verification and documentation

Tests cover country identity, starting-country validation and map helpers, but do not establish end-to-end playability. Some historical integration tests contain conditional or weak assertions. `npm run lint` checks the country-world module, not the entire repository. See [Architecture](ARCHITECTURE.md), [Map design](MAP_DESIGN.md), [Roadmap](ROADMAP.md), [persistence notes](docs/database-support.md), and [history](docs/HISTORY.md).

For the next development agent, see the [50-step development handoff](docs/DEVELOPMENT_HANDOFF.md).

## License

MIT.
