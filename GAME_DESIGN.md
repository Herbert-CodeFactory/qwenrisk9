# Game design

## Current milestone: one country per territory

Players start by selecting a real-world country. The map uses real country outlines; each country is one territory for now. A curated list of small countries and city states is NPC-only and cannot be selected by a player. NPCs are intended as independent flashpoints for conflict; assigning an NPC owner does not yet implement autonomous behavior. Country selection, borders, NPC classification and visual presentation need playtesting and review.

## Later milestones — not implemented

- Subdivide countries into roughly 50, 100 or 200 provinces each, while retaining country ownership and geographic identities.
- Move units between provinces and render them as 3D objects on the map.
- Units attack other units; units can enter an empty enemy province to claim it.
- Introduce cities, production, research points and manpower; improve these through buildings.
- Add multiplayer and a deliberate game-session migration strategy later.
- Move to a server-timed, simultaneous semi-real-time game without requiring players to end turns. The [military and simulation plan](docs/semi-real-time-military-plan.md) covers the proposed roster, capabilities, calculations, dependencies and unresolved design choices; the supplied [unit database](docs/military-unit-database.txt) preserves the exact proposed statistics.

These are future design goals, not current features. Combat, movement, AI behavior, economy and the end-to-end loop are not yet verified. See [Roadmap](ROADMAP.md) and [Geography](assets/GEOGRAPHY.md).
