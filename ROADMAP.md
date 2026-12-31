# Roadmap

## Development integration checkpoint — 2026-12-29 (pre-branding)

- `origin/dev` is at `0db750b5087664734292741028f316ae199b6bc6`, including merged PRs #44 and #45. PR #44 integrated the full-v2 province and city-district assets, each with 4,697 records including `RUS_kaliningrad`; PR #45 updated the proposed military roster to 39 types.
- PRs #44 and #45 each passed the exact-SHA Test Suite, Test Coverage, Lint Check, Build Verification and Server Start Check. These checks do not establish user visual approval or complete gameplay.
- The local port-3000 runtime was left running from the separate `dev` worktree at `79b6b044`; no restart, save migration or state mutation was part of this documentation/branding integration.

## Active direction

**Project name:** FossRisk. See the [branding notes](docs/brand-transition.md).

Follow the [unified world design and implementation brief](docs/world-design.md) for sea zones, cities, buildings, combat, production and delivery rules. The expanded district map, city buildings/economy, rural routes and special crossings are integrated in `dev`; this is not a claim that every route or gameplay system is complete. Aircraft operations, naval production/fleet movement, autonomous NPC play and the selected 39-type military model remain unfinished.

Keep city design simple and comparable: cities with the same population and completed building levels should have the same baseline values, with buildings adding straightforward, predictable effects. Do not introduce a player-selectable city-production focus. The current `focuses` list in `src/city-economy.js` is only a resource-name allowlist for construction-cost validation, not a city setting. Location-based exceptions must be specified later as explicit modifiers; see [city production direction](docs/ECONOMY_DESIGN.md#city-production-direction).

## Historical milestone: country-level world (superseded by the district map)

- Use one locally projected real-world country or territory polygon per game territory; remove the legacy map from the served page.
- Let players choose an available playable country. Keep a documented, curated list of small countries and city states NPC-only; review the list with the user.
- Preserve the previous game-state file without migrating it. The new country game uses a separate state file.
- Verify map appearance with the user; test selection, zoom, pan, resize and player choice in an isolated browser. Resolve country-border and disputed-territory policy deliberately.
- At this superseded country-level milestone, attack submissions enforced land adjacency; player authentication, other action validation, NPC behavior and a playable combat loop were unfinished at that time. Rendering and generated neighbors alone did not establish gameplay.

## Remaining work

- Future development task: add multi-game hosting with explicit game identity, per-game sessions and isolated save routing. The current server remains a single-game process; this is outside the authentication and turn-removal milestone.
- Future development task: decide whether and how to connect the standalone `src/game-loop.js` prototype to the active `advanceWorld()` path. The current server does not register that prototype's player-controlled start/stop/status API; integration is not a blocker for this milestone.
- Continue validating future regenerated map assets against the 4,698-record baseline, including standalone Gotland, and the full-v2 topology audit.
- Active mutation routes now require a current game-bound player session, except public player registration. Sessions are possession-based and public state reads remain broad; this development server is not cheat-resistant or suitable as a trusted multiplayer service.
- The obsolete `/api/actions/resource` duplicate handlers and other legacy mutation routes have been removed. Resource collection rules remain undefined and are not exposed as a working action.
- Connect the selected 39-type unit definitions to gameplay, then complete and verify timed movement, combat, capture, naval operations and autonomous NPC behavior in the military plan's dependency order.
- Continue current-format persistence and recovery verification. Old-save migration is not a prerequisite: preserve historical saves and use fresh/disposable state for development.
- Complete representative real-browser map and gameplay checks and obtain the user's visual approval; API/tests alone are not visual acceptance.

## Verification and delivery

Use disposable state for mutating tests, review diffs, commit and push authorized work, and inspect every CI job for the exact commit. Do not restart or reset a live save as part of integration. Keep promotion to `main` separate and require explicit user approval. `npm run lint` currently checks only the country-world module. See [Architecture](ARCHITECTURE.md) for the regression policy.
