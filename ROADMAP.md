# Roadmap

## Active direction

Follow the [unified world design and implementation brief](docs/world-design.md) for sea zones, cities, buildings, combat, production and delivery rules. Check `dev` for current implementation status.

The former `dev2` work is integrated into `dev`: [seven city buildings and population economics](docs/city-management.md), [rural routes and natural barriers](docs/map-direction.md), map updates and unchanged-snapshot polling. Aircraft operations, naval production and separate rural upgrades remain future work.

**Local deployment caveat:** the existing port-3000 save predates the new city-growth and expanded-province schemas. A disposable startup on a copy failed city validation; the old live server must not be restarted onto the integrated revision until a safe state transition is explicitly resolved. The 3001 preview has stopped and its separate save is preserved. Neither save has been reset. An integrated branch is not, by itself, evidence that the new game is deployed or that every gameplay path is verified.

## Historical milestone: country-level world

- Use one locally projected real-world country or territory polygon per game territory; remove the legacy map from the served page.
- Let players choose an available playable country. Keep a documented, curated list of small countries and city states NPC-only; review the list with the user.
- Preserve the previous game-state file without migrating it. The new country game uses a separate state file.
- Verify map appearance with the user; test selection, zoom, pan, resize and player choice in an isolated browser. Resolve country-border and disputed-territory policy deliberately.
- Validate the derived Natural Earth land-border graph and design sea routes. Attack submissions enforce land adjacency, but player authentication, other action validation, NPC behavior and a playable combat loop remain unfinished. Rendering and generated neighbors alone do not establish gameplay.

## Later scope

- Divide each country into approximately 50–200 provinces.
- Move 3D-rendered units between provinces, attack units, and claim empty enemy provinces by occupying them.
- Add cities, production, research points and manpower, improved through buildings.
- Add multiplayer and game-session migration when those are explicitly designed.
- Implement the server-authoritative semi-real-time clock and military capabilities in the dependency order in the [military implementation plan](docs/semi-real-time-military-plan.md), while preserving existing saves and gameplay until tested migration is approved.

## Verification and delivery

Repair existing test/CI failures rather than masking them. Use disposable state for mutating tests, review diffs, commit and push authorized work, and inspect every CI job for the exact commit. `npm run lint` currently checks only the country-world module. See [Architecture](ARCHITECTURE.md) for the regression policy.
