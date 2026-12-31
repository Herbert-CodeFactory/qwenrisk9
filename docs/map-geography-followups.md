# Geography follow-up scope

This note tracks the requested geography work not included in the first Åland/Gotland commit. It is intentionally a checklist for later, separately reviewable changes.

## Follow-up tasks

- **03 — Standardize affected English names (complete).** Country-only labels now use Åland, Saint Barthélemy and São Tomé and Príncipe; affected province labels use Saint-Denis (`FRA_1`) and Saint-Augustin (`CAN_r36cf`). Builder overrides affect display fields only and preserve source identity, geometry and available provenance.
- **05 — North Sea sectors (complete).** Split the `north-sea` water cell into seven named latitudinal sectors; preserve complete water coverage and reciprocal adjacency.
- **06 — Open Sea S18 (complete).** Split `sea-18-17` (OPEN SEA-S18) into four named Norwegian/Greenland Sea sectors with valid offshore anchors and reciprocal adjacency.
- **07 — Saint-Denis–Cagliari crossing.** Add a special route between `FRA_1` and `ITA_5` without inventing a land border; validate route and blockade behavior.
- **08 — Open Sea P19 (complete).** Split `sea-15-18` (OPEN SEA-P19) into six named Mediterranean sectors; the existing Messina passage remains assigned to the Ionian Sea sector.
- **09 — Panama Canal.** Add a reusable canal domain entity and a distinct visual representation, with coordinates and route behavior verified against the affected district geometry.
- **11 — St. Lawrence / Great Lakes.** Define the navigable freshwater segment topology and geometry from the available waterways source; distinguish navigation links from infantry land adjacency and from ocean zones.
- **13 — Saint-Augustin–St. John’s crossing (complete).** Add and test the district-only gameplay passage between `CAN_r36cf` and `CAN_5`. Its waypoint lies in the Strait of Belle Isle (`sea-16-13`); both display endpoints are inside their mapped districts, and the land-border graph remains unchanged.

The freshwater topology and the long Saint-Denis route need an explicit navigation representation; do not infer them as ordinary land neighbors or claim direct routes are physical channels.
