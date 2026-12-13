# Terrain elevation research and integration plan

Status: the main-branch map includes optional decorative relief; merging code does not establish that it is deployed or visually approved. Terrain-influenced movement is **not active**. The pre-terrain checkpoint is `ab4bdc6`; it includes previously existing work and is not a statement that every feature or test in that checkpoint passes.

## Candidate datasets

| Source | Coverage and spacing | Terms | Practical fit |
| --- | --- | --- | --- |
| [NOAA ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model) | Global ice-surface or bedrock relief; 15, 30 and 60 arc-second products. | [NOAA metadata](https://www.ncei.noaa.gov/metadata/geoportal/rest/metadata/item/gov.noaa.ngdc.mgg.dem:etopo_2022/html) states CC0-1.0; NOAA disclaims warranties. | Prefer ice-surface ETOPO for a first global visual prototype. A 60-second GeoTIFF is 465,969,062 bytes according to the server's HTTP `Content-Length`. The 15-second tiles permit later detail, but data spacing alone does not guarantee accurate mountain passes. |
| [GEBCO 2024](https://www.gebco.net/data-products-gridded-bathymetry-data/gebco2024-grid) | Global land and ocean at 15 arc-seconds; global NetCDF is stated as 7.5 GB. Land inputs vary by region. | Public-domain use with attribution and other conditions in the linked terms. | Useful cross-check and future marine relief; large global download and a marine-oriented compilation make it less convenient for the initial land prototype. |
| [Copernicus DEM](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) | Global GLO-30 and GLO-90 at 30 m and 90 m; Europe-only 10 m product. | The provider describes GLO-30/90 as free, requires registration for access, and specifies attribution; review its current license before distribution. | Higher spatial detail for later provinces, but a digital *surface* model includes vegetation and structures. Its tiled global footprint and access conditions need investigation before selecting it. |

**Initial visual source:** NOAA ETOPO 2022 ice surface, 60 arc-second GeoTIFF; its resolution is a starting point for global-scale display, not a basis for claiming pass-level accuracy. The user approved provisional terrain speed multipliers, but they are not yet active in gameplay. Source citation: NOAA National Centers for Environmental Information (2022), *ETOPO 2022 15 Arc-Second Global Relief Model*, DOI 10.25921/fd45-gt74. The NOAA download also supplies derived 60-second resolution versions. The actual source checksum is recorded in generated metadata.

Prototype input: `ETOPO_2022_v1_60s_N90W180_surface.tif`, downloaded from the [NOAA 60-second ice-surface directory](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/), SHA-256 `9d27d4b8ea8e76977e2988bca667d7c8fa68b927355feffcddd6b4875a7fd08e`. Rasterio reported 21,600 × 10,800 pixels, EPSG:9518 and geographic bounds −180/−90 to 180/90 degrees. One-minute source samples near Everest, Mont Blanc and the Netherlands were 8,157 m, 4,008 m and 2 m respectively; these are sampled grid values, not verified summit heights. Visual hillshade uses 8× vertical exaggeration solely for display.

## Preparation prototype

The source file is downloaded separately into scratch storage, not committed to the project. The prototype was generated with Python 3.14.9, Rasterio 1.5.2 (GDAL 3.12.2), NumPy 2.5.5 and Pillow 13.0.0. Install these packages in an isolated environment, verify the input checksum above, and run from the project root:

```sh
python scripts/build-terrain.py /path/to/ETOPO_2022_v1_60s_N90W180_surface.tif /new/output/directory
```

The builder refuses an existing output directory. It computes the projected bounding box of the existing 242-feature `assets/world-basemap-8857.json`, reprojects the raster with GDAL/Rasterio to EPSG:8857 and makes 2048- and 1024-pixel relief images. Metadata records the source and basemap hashes, projected bounds and dimensions. Two builds in the stated environment produced matching 2048-pixel image and metadata hashes; initial outputs are experimental and build reproducibility across environments has not been established. The visual illumination uses projected-grid derivatives, so it is stylized and must **not** be reused as physical slope for gameplay.

The optional level-1 tile pack is generated from the same 60-arc-second source, with one shared 4096×2048-pixel warp split into 128 tiles. From the project root, choose new, nonexistent output paths and run:

```sh
python scripts/build-relief-tile.py /new/group --source /path/to/ETOPO_2022_v1_60s_N90W180_surface.tif --level 1 --col 0 --row 0 --span-cols 16 --span-rows 8
args=()
for col in {0..15}; do for row in {0..7}; do args+=(--tile "/new/group/1-$col-$row"); done; done
python scripts/pack-relief-tiles.py /new/pack --world-metadata assets/terrain/metadata.json "${args[@]}"
```

The packing example uses Bash arrays and brace expansion. It builds a separate directory; do not overwrite installed assets. The committed manifest records each image's source and SHA-256. A repeated global warp using the same GDAL and hillshade routines matched all 128 output tiles component-for-component in the tested environment; shared algorithm errors would not be detected. Point checks for the Alps, Himalaya, Andes, Japan, Fiji, Netherlands and two sides of the antimeridian landed inside the expected country polygons and opaque tiles; these checks do not establish exhaustive coastline, island, seam, visual or geographic accuracy. The 60-second source and this tile level remain too coarse for pass-scale gameplay or the deepest zoom.

In an isolated preview using a copy of the live save, the 242 country paths and two relief images loaded, Brazil remained selected after zoom and resize, and changing intensity from 0 to 100 changed rendered pixels. A single five-frame timing sample reported 1.5–1.9 ms per draw call; this is not a GPU-completion benchmark or a performance guarantee. Independently transformed sample coordinates landed in Switzerland, Nepal, Chile, Japan, Fiji, and Russia on both sides of the antimeridian and mapped to nontransparent relief pixels. These point checks do not prove complete coastline, island, seam, or terrain alignment. User visual approval remains pending.

## Route-model constraint

`public/js/unit-routing.js` currently searches a country adjacency graph by breadth-first search, and `src/world-operations.js` times straight anchor-to-anchor legs. A single country-to-country edge does not encode distinct border crossings, mountain passes, or paths inside a country; changing the weight of an existing country edge cannot satisfy lower-pass alternatives. A future graph needs actual geographically valid waypoint geometry, multiple candidate crossings, sampled elevation, land/water constraints, and weighted pathfinding. The accepted server route must be persisted and used by client path display and ETAs. Existing in-flight orders retain their persisted durations. No blanket country penalty, combat bonus, or new balance is authorized by this prototype.

## Offline route experiment

An isolated server can opt into a prepared window by setting `TERRAIN_WINDOW_DIR` to its absolute path. Prepare that window with `--anchors assets/country-movement-anchors.json` to record map-anchor connectors whose entire segment to the labelled grid cell is covered by the same country. Connector segments are included in movement timing and persisted waypoints. The server verifies their coordinates against the map anchors, and fails to start if the configured data has no valid anchors. Moving-unit reroutes retain their current leg and must resume from its validated endpoint. Routes outside the window or without connectors fail closed; this experimental mode is not global coverage or a deployment instruction. It does not establish valid routes across the antimeridian, small islands or disputed polygon overlaps. Use a disposable `GAME_STATE_FILE` during testing.

The following commands extract a bounded native-resolution ETOPO window and rasterize the existing Natural Earth polygons into a coarse land mask. Output paths must not exist already. Window extraction additionally requires Shapely 2.1.2 in the isolated preparation environment. It writes `east.u8` and `south.u8` masks where the full line between neighbouring cell centres is covered by land; window-edge entries are zero. When every input feature has a unique `ADM0_A3`, it also writes one-based little-endian `territory.u16` labels and records the sorted identifier table in metadata. In that case, an edge must be covered by the union of its endpoint territories, so a thin intervening territory is not silently crossed. These masks do not validate player access, roads, antimeridian connections, overlapping claims or omitted small islands. The route probe requires an explicit **diagnostic** slope weight; this is not the approved game rule and does not change server movement:

```sh
python scripts/extract-terrain-window.py /path/to/ETOPO_2022_v1_60s_N90W180_surface.tif assets/natural-earth-50m-countries.geojson /new/alps-window --bounds 4 44 10 48
node scripts/probe-terrain-route.js /new/alps-window 6.1432 46.2044 7.6869 45.0703 5
```

For Geneva to Turin, one test run found a distance-only grid path of approximately 245 km, with a highest sampled cell of 3,587 m, and an illustrative slope-weighted path of approximately 247 km, with a highest sampled cell of 2,802 m. The calculated cumulative ascent was approximately 16,292 m and 5,496 m respectively; those figures are highly sensitive to raster noise and four-direction grid steps. This experiment uses land-cell centres and a rasterized country outline, not validated roads or passes; it can cross internal borders without checking political access and cannot establish a legal or realistic route. It is not connected to the client or server, does not calculate an ETA, does not preserve orders, and must not be used as a gameplay claim. Single windows cannot span the antimeridian; world-scale tiled routing, elevation validation and a proper land-and-border graph remain unresolved.

## Required verification before use

Compare independent known peaks and lowlands against the source elevations; inspect projected alignment at the Alps/Himalayas, representative coastlines and islands, and both sides of the antimeridian. Check no-data, dateline interpolation, the pixel-center transform, dimensions and reproducible hashes. Test any displayed overlay in a browser at multiple zoom levels, device pixel ratios and sizes, with terrain off/on and intensity changes. Compare route choices, timing, saved orders and restart behavior in isolated fixtures; request user approval of proposed movement penalties before activation. Do not modify the live save during experiments.

At checkpoint `ab4bdc6`, a targeted safety run reported two failures: valid older saves without initialized economy were rewritten on startup, contrary to the test's byte-preservation expectation. This predates the terrain work and requires investigation before claiming that launching the current server against arbitrary older saves is safe.
