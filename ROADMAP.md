# Roadmap

## Verified development checkpoint — 2026-12-28

- `dev` and `origin/dev` are at `32bc7619c6ea9d1eccaadd87b5a5472716ed7840` (PR #40), a documentation-only follow-up to the functional code integration at `97908634be17571a9e0ea1b6f2f1937d861c0aaa` (PR #38). The active province and city-district assets each contain 4,697 records, including `RUS_kaliningrad`.
- The isolated suite passed 104 suites / 698 tests and `npm run lint` passed on the `32bc761` tree. Exact-SHA CI run `52342691567` completed successfully. These checks do not establish user visual approval or complete gameplay.
- PR #39 is still open and proposes two generated assets with 4,696 records, omitting `RUS_kaliningrad`. Its CI run `52330732025` failed the Test Suite and Test Coverage jobs (7 failed tests across 4 suites); Build, Lint and Server Start passed. Keep that candidate separate until its data and failures are reconciled.
- The live port-3000 runtime serves code snapshot `97908634` from a separate worktree, matching the functional code under latest `dev` (the later `32bc761` commit changed documentation only). It uses a fresh save and `GAME_SPEED=20`; exact process and save details are in the current checkpoint in [the development handoff](references/DEVELOPMENT_HANDOFF.md). Historical saves are not migrated; preserve existing snapshots.

## Active direction

Follow the [unified world design and implementation brief](docs/world-design.md) for sea zones, cities, buildings, combat, production and delivery rules. The expanded district map, city buildings/economy, rural routes and special crossings are integrated in `dev`; they are not a claim that every route or gameplay system is complete. Aircraft operations, naval production/fleet movement, autonomous NPC play and the full 43-type military model remain unfinished.

Keep city design simple and comparable: cities with the same population and buildings should have the same baseline values, with buildings adding straightforward, predictable effects. Do not introduce a city-focus or focused-economy mechanic. Treat existing focus-related code as a transitional artifact to remove in a later cleanup. Location-based exceptions, such as river bonuses, can be specified later as explicit modifiers.

## Historical milestone: country-level world (superseded by the district map)

- Use one locally projected real-world country or territory polygon per game territory; remove the legacy map from the served page.
- Let players choose an available playable country. Keep a documented, curated list of small countries and city states NPC-only; review the list with the user.
- Preserve the previous game-state file without migrating it. The new country game uses a separate state file.
- Verify map appearance with the user; test selection, zoom, pan, resize and player choice in an isolated browser. Resolve country-border and disputed-territory policy deliberately.
- Validate the derived Natural Earth land-border graph and design sea routes. Attack submissions enforce land adjacency, but player authentication, other action validation, NPC behavior and a playable combat loop remain unfinished. Rendering and generated neighbors alone do not establish gameplay.

## Remaining work

- Reconcile the open PR #39 dataset with the current 4,697-record map and repair its failing tests before changing the integrated asset set.
- Finish mandatory actor authorization across legacy mutation routes; the current server still permits anonymous compatibility actions.
- Replace or reconcile the duplicate `/api/actions/resource` handlers and define resource/research rules before enabling their broken success paths.
- Connect the validated 43-type unit definitions to gameplay, then complete and verify timed movement, combat, capture, naval operations and autonomous NPC behavior in the military plan's dependency order.
- Continue current-format persistence and recovery verification. Old-save migration is not a prerequisite: preserve historical saves and use fresh/disposable state for development.
- Complete representative real-browser map and gameplay checks and obtain the user's visual approval; API/tests alone are not visual acceptance.

## Verification and delivery

Use disposable state for mutating tests, review diffs, commit and push authorized work, and inspect every CI job for the exact commit. Do not restart or reset a live save as part of integration. Keep promotion to `main` separate and require explicit user approval. `npm run lint` currently checks only the country-world module. See [Architecture](ARCHITECTURE.md) for the regression policy.
