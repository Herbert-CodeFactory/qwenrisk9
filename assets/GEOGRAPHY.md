# World geography

## Active city-province map

The integrated map has 4,698 districts: 1,413 city-bearing districts (nine in each of 157 playable countries) and 3,285 without cities. The non-city districts comprise 3,200 rural subdivisions in playable countries and 85 single-district non-playable territories. These are counts from the current `provinces-8857.json` and `city-districts.json`, not administrative-boundary counts. Russia has a distinct Kaliningrad district. Gotland and Fårö form one standalone Swedish province with no mainland land edge; a separate gameplay crossing links it to the Kalmar-side district. Stockholm–Åland–Turku is a gameplay crossing. Åland remains non-playable but does not spawn automatic defenders that would permanently close the crossing. Other NPCs reinforce their home up to two troops. Joining restrictions are server-side.

The builder uses `terrain/waterways.json` offline. It removes domestic edges spanning over 12 projected km of lake if a domestic detour exists. Remaining links across more than 2 km of lake or a rank 0–4 river take 1.5× normal time. These are approximate anchor-line intersections, not a road network. A port requires a city anchor within 22 projected km of a shoreline that touches its district; borders shared with land neighbors are excluded. This heuristic cannot establish harbor suitability. See [map direction](../docs/map-direction.md).

Sicily is partitioned separately between Palermo and Catania. The Messina gameplay crossing connects Catania to Reggio di Calabria without adding a mainland polygon or physical border to Sicily.

`provinces-8857.json` supplies polygons and city points; `city-districts.json` supplies names, adjacency and inverse-projected movement anchors. These are **game districts, not administrative boundaries**. The builder clips nearest-city cells to each country, allocates extra rural districts across large-country landmasses, checks coverage and area, and preserves the country land-neighbor graph. Kaliningrad is one distinct Russian district, with land borders only to Poland and Lithuania. Islands can have no land route. Listed straits are separate crossings. City choices balance population with separation; one capital is chosen for gameplay where multiple seats exist. Coastal points may be shifted inland to fit the generalized coastline. National boundaries and names are dataset conventions, not political claims.

From the repository root, run `python scripts/build-city-provinces.py /path/to/ne_10m_populated_places_simple.geojson /new/empty/directory` using Shapely 2.2.0, pyproj 3.8.0, geonamescache 3.0.2 and Node. That builder emits one Gotland region including Fårö. For full-v2 shard outputs, run `node scripts/extract-gotland-province.js <input-assets-dir> <new-output-dir>` to move Gotland and Fårö's existing geometry components out of `SWE_kalmara` without altering their coordinates; compare both generated files before replacing assets. Natural Earth populated places (public domain) source: https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson (SHA-256 pinned in script). Supplemental cities: GeoNames via geonamescache, https://www.geonames.org/ under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/; selected, reprojected and adapted for gameplay. Relief tiles: NOAA NCEI ETOPO 2022, DOI 10.25921/fd45-gt74, level 1 shared-warp pack from commit 8afc14e.

## Province display names

`scripts/name-provinces.py` fills names for the 3,200 non-city game districts and the 85 country-only NPC territories without a city label. Existing meaningful names and city/capital labels are preserved. Gotland's display name is the user-designated geographic name. These are names for game districts, not claims that the generated polygons follow administrative borders.

For a non-city district, the builder chooses the nearest GeoNames or Natural Earth populated-place point contained by its polygon. If there is no settlement, it prefers a named Natural Earth physical region that covers at least half the district and passes a locality-area check, then a named physical/elevation point inside the polygon. The fallback is the Natural Earth Admin-1 region containing the district anchor, or the region with the greatest polygon overlap; the country name is the final fallback. Display names use the matched place or region name without adding a generic “District” suffix. Repeated names are qualified by the region and compass direction, with numbered sectors only when those still collide. The 85 country-only territories without city labels use their Natural Earth Admin-0 names.

Each generated record has `nameSource` provenance: dataset, source reference, match method, a witness point in EPSG:8857 inside the labeled polygon, and coverage. For a contained point, coverage is `1`; for polygon matches, it is the fraction of district area covered by the source feature. Source hashes are pinned in the builder. Build into a new output directory; the script refuses to overwrite an existing output:

```bash
python scripts/name-provinces.py \
  --places /path/to/ne_10m_populated_places_simple.geojson \
  --physical-polys /path/to/ne_10m_geography_regions_polys.geojson \
  --physical-points /path/to/ne_10m_geography_regions_points.geojson \
  --elevation-points /path/to/ne_10m_geography_regions_elevation_points.geojson \
  --output-dir /path/to/new/output-directory
```

## Historical country-only baseline

The current country-level game uses `natural-earth-50m-countries.geojson`, Natural Earth 1:50m Admin 0 Countries from the Natural Earth vector repository at commit `ca96624a56bd078437bca8184e78163e5039ad19`. Source: https://github.com/nvkelso/natural-earth-vector. Natural Earth data is public domain: https://www.naturalearthdata.com/about/terms-of-use/. SHA-256: `3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb`.

`scripts/build-world-basemap.py` projects that source with PROJ Equal Earth (`EPSG:8857`) into `world-basemap-8857.json`; it refuses to overwrite an existing output. The root renderer uses that file as its one game map, with one territory per feature. Polygon and MultiPolygon geometry, islands and holes are retained. The data includes dependencies and disputed or indeterminate features, so it is not a claim that every feature is a sovereign country. The map is based on this particular dataset and is not guaranteed to reflect current or universally accepted boundaries.

## NPC-only classification

`src/map/country-world.js` contains an explicit first-pass curated list: Andorra, Antigua and Barbuda, Bahrain, Barbados, Comoros, Dominica, Federated States of Micronesia, Grenada, Kiribati, Saint Kitts and Nevis, Saint Lucia, Liechtenstein, Monaco, Maldives, Marshall Islands, Malta, Mauritius, Nauru, Palau, Singapore, San Marino, São Tomé and Príncipe, Seychelles, Tuvalu, Vatican, and Saint Vincent and the Grenadines. It is a provisional list for user review, not a population or area cutoff. Dependencies and features classified as disputed or indeterminate in the source are also NPC-only for now. NPC ownership is initialized, but autonomous NPC behavior is not yet demonstrated.

The older `provisional-provinces.json` and partition scripts were experiments for a superseded design and are not used by the served game. Existing `game-state.json` is not migrated or overwritten; the country game uses `country-game-state.json` by default.

## Land borders

`assets/country-neighbors.json` is generated from the same Natural Earth source by `scripts/build-country-neighbors.py`. The builder uses Shapely to find shared polygon boundary lines, ignoring point-only contacts and artificial antimeridian seams. Adjacency is symmetric and includes overseas land boundaries represented by the dataset. Sea crossings and special game connections are not included. Natural Earth's boundary choices, precision and treatment of disputed areas limit the result; it is not a definitive political or navigational authority.

New country games receive these neighbors. A saved game whose territory IDs and country IDs exactly match the country dataset receives refreshed neighbors in memory on server startup; ownership and troops are not changed by this refresh. As with other state changes, the server can later persist these neighbors when it saves the game. The attack API requires a land neighbor and rejects friendly or unowned attackers. It does not yet authenticate the player making the request. Sea movement and full gameplay remain unfinished. Rebuild to a new file using the geography dependencies in `scripts/requirements-geography.txt`; the builder refuses to overwrite an existing output.
