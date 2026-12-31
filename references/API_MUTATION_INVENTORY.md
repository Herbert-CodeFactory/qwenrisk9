# Current API mutation inventory

This inventory describes the active Express routes in `server.js`. It is a code inspection, not proof that every path is correct or secure. Update it with route changes and use isolated tests to verify behavior. The current server is for development; it is not cheat-resistant or suitable as a trusted multiplayer service.

## Shared behavior and limits

- `POST /api/join` is the unauthenticated registration boundary: it requires the current `gameId`, an available playable country, and name/country strings. It returns a random Bearer session token; the saved player record stores only its SHA-256 hash and binds it to the current game ID. This is possession-based session authorization, not independently verified account identity.
- Active player commands use `requireWorldPlayer`, which checks a unique, unexpired token hash and matching game ID. Domain operations apply owner checks to the actor's unit, city, or research. This does not establish a complete multiplayer security model; public game/map/player reads expose broad state, and the application has not had a comprehensive security review.
- State-changing handlers persist through `saveGameState()`, which increments the game revision and writes through `src/atomic-save.js`. Request-scoped rollback handles failures before the save is committed; do not infer full crash durability or production security from these mechanisms.
- The active world advancement path is `advanceWorld()` in `server.js`, invoked at startup and on the server timer. The older `src/game-loop.js` manager and its player-controlled start/stop/status API are not registered by the server.
- Startup rejects saves carrying legacy `turn`, `day`, or `gameState` fields and rejects a missing/invalid revision or game ID. It does not migrate or rewrite those saves; development tests use disposable current-format state.
- Unexpected API handler errors return generic JSON 500 responses. This behavior is tested for development and production modes.

## Active mutations

| Route | Actor and behavior |
| --- | --- |
| `POST /api/join` | No existing session; requires current `gameId`, name and an available playable country. Creates the player, claims the home province and returns a random session token. |
| `POST /api/session/restore` | Requires a valid game-bound Bearer session; returns that player's game ID, country and owner ID without rotating or persisting credentials. |
| `POST /api/cities/upgrade` | Requires a valid session; validates game, city ownership, building type/level and resources before queuing the upgrade. |
| `POST /api/cities/cancel-construction` | Requires a valid session; cancels only the actor's queued city construction and applies the configured refund/rescheduling behavior. |
| `POST /api/units/garrison` | Requires a valid session; changes garrison state only for an eligible owned unit. |
| `POST /api/units/blockade` | Requires a valid session; changes blockade state only for an eligible owned naval unit and valid passage. |
| `POST /api/units/recruit` | Requires a valid session; queues infantry recruitment for an owned province. Optional request IDs provide retry behavior. |
| `POST /api/units/move` | Requires a valid session; validates ownership and delegates movement orders to world operations. |
| `POST /api/units/attack` | Requires a valid session; validates the actor's unit and delegates to current world unit-attack rules. This does not prove complete combat correctness. |
| `POST /api/actions/research` | Requires a valid session; validates the configured technology and the actor's costs before starting a timed research order. |

## Removed legacy paths

The server no longer registers `POST /api/start-game`, the legacy `/api/actions/recruit`, `/api/actions/resource`, `/api/actions/naval-spawn`, `/api/actions/unit-deploy`, `/api/actions/attack`, or `/api/actions/end-turn`; it also does not register `GET /api/actions/attack` or `/api/game-loop/*`. These old turn-based/realtime-control paths return the default 404. No recovery socket or old-save migration path is installed. `test/realtime-command-boundary.test.js` checks these route absences, legacy-save rejection, revision validation and game-bound session rejection.

## Coverage limit

`test/mutation-route-inventory.test.js` checks that literal `app.post` registrations in `server.js` have corresponding entries. It does not discover dynamically registered routes or verify authorization, data flow, side effects, persistence or gameplay. The historical descriptions in `references/DEVELOPMENT_HANDOFF.md` are snapshots, not a source of current route behavior.
