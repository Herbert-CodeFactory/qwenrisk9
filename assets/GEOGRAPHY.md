# World geography

The current country-level game uses `natural-earth-50m-countries.geojson`, Natural Earth 1:50m Admin 0 Countries from the Natural Earth vector repository at commit `ca96624a56bd078437bca8184e78163e5039ad19`. Source: https://github.com/nvkelso/natural-earth-vector. Natural Earth data is public domain: https://www.naturalearthdata.com/about/terms-of-use/. SHA-256: `3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb`.

`scripts/build-world-basemap.py` projects that source with PROJ Equal Earth (`EPSG:8857`) into `world-basemap-8857.json`; it refuses to overwrite an existing output. The root renderer uses that file as its one game map, with one territory per feature. Polygon and MultiPolygon geometry, islands and holes are retained. The data includes dependencies and disputed or indeterminate features, so it is not a claim that every feature is a sovereign country. The map is based on this particular dataset and is not guaranteed to reflect current or universally accepted boundaries.

## NPC-only classification

`src/map/country-world.js` contains an explicit first-pass curated list: Andorra, Antigua and Barbuda, Bahrain, Barbados, Comoros, Dominica, Federated States of Micronesia, Grenada, Kiribati, Saint Kitts and Nevis, Saint Lucia, Liechtenstein, Monaco, Maldives, Marshall Islands, Malta, Mauritius, Nauru, Palau, Singapore, San Marino, São Tomé and Príncipe, Seychelles, Tuvalu, Vatican, and Saint Vincent and the Grenadines. It is a provisional list for user review, not a population or area cutoff. Dependencies and features classified as disputed or indeterminate in the source are also NPC-only for now. NPC ownership is initialized, but autonomous NPC behavior is not yet demonstrated.

The older `provisional-provinces.json` and partition scripts were experiments for a superseded design and are not used by the served game. Existing `game-state.json` is not migrated or overwritten; the country game uses `country-game-state.json` by default.

## Land borders

`assets/country-neighbors.json` is generated from the same Natural Earth source by `scripts/build-country-neighbors.py`. The builder uses Shapely to find shared polygon boundary lines, ignoring point-only contacts and artificial antimeridian seams. Adjacency is symmetric and includes overseas land boundaries represented by the dataset. Sea crossings and special game connections are not included. Natural Earth's boundary choices, precision and treatment of disputed areas limit the result; it is not a definitive political or navigational authority.

New country games receive these neighbors. A saved game whose territory IDs and country IDs exactly match the country dataset receives refreshed neighbors in memory on server startup; ownership and troops are not changed by this refresh. As with other state changes, the server can later persist these neighbors when it saves the game. The attack API requires a land neighbor and rejects friendly or unowned attackers. It does not yet authenticate the player making the request. Sea movement and full gameplay remain unfinished. Rebuild to a new file using the geography dependencies in `scripts/requirements-geography.txt`; the builder refuses to overwrite an existing output.
