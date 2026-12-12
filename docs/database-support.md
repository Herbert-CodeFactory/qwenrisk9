# Persistence and deployment notes

As of December 11, 2026, database switching, migration, multi-game concurrency, container builds and production deployment have **not** been verified. See [README](../README.md) and [Roadmap](../ROADMAP.md).

The active `server.js` defaults to `country-game-state.json`; `GAME_STATE_FILE` overrides the path. The earlier `game-state.json` is not migrated. Do not delete, regenerate or overwrite a user's saved state to restart or diagnose the game. Use a disposable file and a separate port for mutating tests.

The repository contains database adapters, a migration script, a SQL schema and Docker/Compose examples. Their presence does not establish that they are wired into the active server, automatically migrate JSON, support concurrent games, build successfully or are safe for production. Before using them, trace the active code path; back up user data; test migration, restoration, transactions, container volumes, configuration and security with disposable data; and obtain approval before modifying existing state.

Historical status and release claims are summarized in [History](HISTORY.md); original tracked reports remain recoverable from Git history.
