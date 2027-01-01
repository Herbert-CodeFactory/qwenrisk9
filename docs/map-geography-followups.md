# Geography follow-up scope

This note tracks the requested geography work not included in the first Åland/Gotland commit. It is intentionally a checklist for later, separately reviewable changes.

## Follow-up tasks

- **03 — Standardize affected English names (complete).** Country-only labels now use Åland, Saint Barthélemy and São Tomé and Príncipe; affected province labels use Saint-Denis (`FRA_1`) and Saint-Augustin (`CAN_r36cf`). Builder overrides affect display fields only and preserve source identity, geometry and available provenance.
- **04 — Åland Sea sectors (complete).** Clip only the canonical `baltic-9` cell at an approximate projected meridian. Keep `baltic-9` east for Turku and add `baltic-9-west` west for Stockholm; each crossing resolves to its own sea zone and blockade passage.
- **05 — North Sea sectors (complete).** Clip the canonical `north-sea` water cell into seven approximate latitudinal strips at 51.5°, 53°, 54.5°, 55.5°, 57° and 58.5°N. The original ID remains in its seed-containing strip; these are gameplay partitions, not hydrographic boundaries.
- **06 — Open Sea S18 (complete).** Clip `sea-18-17` into four approximate longitudinal strips at projected longitudes near 7°W, 2°W and 3°E. The original ID remains in the strip containing its seed (`Norwegian Sea`); regional names do not assert official basin limits.
- **07 — Saint-Denis–Cagliari crossing.** Add a special route between `FRA_1` and `ITA_5` without inventing a land border; validate route and blockade behavior.
- **08 — Open Sea P19 (complete).** Clip `sea-15-18` into six approximate central/eastern Mediterranean sectors. The stable ID belongs to the Ionian partition containing the existing Messina waypoint. The source cell does not reach Gibraltar, and the projected cuts are gameplay abstractions rather than official basin boundaries.
- **09 — Panama Canal.** Add a reusable canal domain entity and a distinct visual representation, with coordinates and route behavior verified against the affected district geometry.
- **11 — St. Lawrence / Great Lakes.** Define the navigable freshwater segment topology and geometry from the available waterways source; distinguish navigation links from infantry land adjacency and from ocean zones.
- **13 — Saint-Augustin–St. John’s crossing (complete).** Add and test the district-only gameplay passage between `CAN_r36cf` and `CAN_5`. Its waypoint lies in the Strait of Belle Isle (`sea-16-13`); both display endpoints are inside their mapped districts, and the land-border graph remains unchanged.

The freshwater topology and the long Saint-Denis route need an explicit navigation representation; do not infer them as ordinary land neighbors or claim direct routes are physical channels.

## Water-sector source and build invariants

`assets/sea-zones-canonical.json` is the explicit pre-target-subdivision baseline snapshot, copied byte-for-byte from `assets/sea-zones.json` at repository commit `32b153091ea2780158cdbfd19f2e4f6378f19ac3`. Its provenance is intentionally fixed: the old Voronoi build changes hundreds of existing cell geometries across supported GEOS/PROJ environments, so it is not a preservation oracle. The builder reads this separately named canonical input and writes its output to the path supplied on the command line; it never reads the generated `assets/sea-zones.json` as input.

Only the four named source geometries are clipped. Their pieces must be valid positive-area polygons, contain their anchors, have zero pairwise intersection area, and conserve the source union within numerical overlay tolerance. Neighbor lists are updated on the prior source-cell boundaries and remain reciprocal; all other geometries and metadata, plus unrelated neighbor lists, stay exactly canonical. To intentionally revise this canonical source in the future, first review and record the full geometry changes rather than regenerating it implicitly.
