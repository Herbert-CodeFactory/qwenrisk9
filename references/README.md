# Reference notes

The design set is separate: shared rules live in the root [Game Design](../GAME_DESIGN.md), with three focused catalogs: [Unit Design](../docs/UNIT_DESIGN.md), [Economy Design](../docs/ECONOMY_DESIGN.md), and [Building Design](../docs/BUILDING_DESIGN.md). The supplementary [world design and implementation brief](../docs/world-design.md) remains in `docs/` as a fourth design document.

This directory holds supporting material rather than canonical product rules. Reference notes may describe implementation details, proposed work, historical status or asset-generation procedures; verify current behavior against the code and the design documents before relying on them.

## AI and developer handoff

- [Development handoff](DEVELOPMENT_HANDOFF.md) — agent checklist, risks and historical checkpoints.
- [API mutation inventory](API_MUTATION_INVENTORY.md) — route audit snapshot, not a security guarantee.
- [Reference UI implementation plan](REFERENCE_UI_IMPLEMENTATION_PLAN.md) — unverified UI plan.

## Implementation and data references

- [Infantry economy](INFANTRY_ECONOMY.md), [city management](city-management.md), and [map direction](map-direction.md) — current or proposed behavior notes.
- [Military unit source catalog](military-unit-database.txt), [unit implementation plan](semi-real-time-military-plan.md), and [technology groups](TECH_GROUPS.md) — supporting military references.
- [Database support](database-support.md), [`schema.sql`](schema.sql), and [history](HISTORY.md) — persistence and historical notes.

## Terrain and atlas references

- [Biome study](biome-study.md), [terrain elevation](TERRAIN_ELEVATION.md), and [terrain tiles](TERRAIN_TILES.md) — research and asset-generation notes.
- [Night atlas](night-atlas.md) and [world atlas](world-atlas.md) — visual atlas build references.
