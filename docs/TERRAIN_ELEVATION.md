# Terrain elevation research and integration plan

Current routing: default movement follows district anchors and special passages. On an isolated server only, set `TERRAIN_WINDOW_DIR` to a window prepared by `scripts/extract-terrain-window.py` with `--anchors` (EPSG:4326, `anchors` keyed by district ID using `assets/city-districts.json` anchor values). Use matching geographic district polygons with `ADM0_A3` set to the district ID, not the historical country anchors below. The server validates connectors and persists timed waypoints. Uncovered routes fail closed. No global movement window ships with the game. See [visual tile preparation](TERRAIN_TILES.md) for the independent rendering pipeline.

## Natural-color map underlay

The map uses Natural Earth I with Shaded Relief, 1:50m, version 3.2.0, as a natural-color land-cover underlay. Natural Earth describes the raster as satellite-derived land cover and states that its raster and vector data are in the public domain: [source description](https://www.naturalearthdata.com/downloads/50m-raster-data/50m-natural-earth-1/) and [terms](https://www.naturalearthdata.com/about/terms-of-use/). The 39 MB [source archive](https://naciscdn.org/naturalearth/50m/raster/NE1_50M_SR.zip) used here has SHA-256 `ae930744c0cf3d10e73c292726b74c81a40490a75829f8299dec9069e5d0e934`.

`scripts/build-natural-earth-underlay.py` reprojects the three-band source to the existing EPSG:8857 terrain metadata bounds. It refuses to overwrite an output. With NumPy, Rasterio and Pillow installed, extract the archive to a separate directory and run:

```sh
python scripts/build-natural-earth-underlay.py /path/to/NE1_50M_SR.tif /new/output/natural-earth-4096.jpg
```

The shipped 4096 × 2013 JPEG has SHA-256 `ee1522e624674e80066d42d4221e223afcb0909b1e28d24744542c22cb0799b2`. The client clips it to the country land mask, darkens it for contrast and blends ownership colors on top; the pre-existing fixed 50% NOAA hillshade remains above it. A subdued version of that existing global relief is drawn beneath the ocean. Missing underlay falls back to the original country colors. This is a coarse visual layer—not current satellite photography, terrain gameplay data, or a detailed global tile set. Coastlines from the raster and country geometry may differ; major-place spot checks do not prove global alignment.

Historical preparation status: the notes below describe an earlier prototype. Visual terrain rendering is now active; terrain-influenced movement is not enabled globally. The pre-terrain checkpoint is `ab4bdc6`; it includes previously existing work and is not a statement that every feature or test in that checkpoint passes.

## Candidate datasets

| Source | Coverage and spacing | Terms | Practical fit |
| --- | --- | --- | --- |
| [NOAA ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model) | Global ice-surface or bedrock relief; 15, 30 and 60 arc-second products. | [NOAA metadata](https://www.ncei.noaa.gov/metadata/geoportal/rest/metadata/item/gov.noaa.ngdc.mgg.dem:etopo_2022/html) states CC0-1.0; NOAA disclaims warranties. | Prefer ice-surface ETOPO for a first global visual prototype. A 60-second GeoTIFF is 465,969,062 bytes according to the server's HTTP `Content-Length`. The 15-second tiles permit later detail, but data spacing alone does not guarantee accurate mountain passes. |
| [GEBCO 2024](https://www.gebco.net/data-products-gridded-bathymetry-data/gebco2024-grid) | Global land and ocean at 15 arc-seconds; global NetCDF is stated as 7.5 GB. Land inputs vary by region. | Public-domain use with attribution and other conditions in the linked terms. | Useful cross-check and future marine relief; large global download and a marine-oriented compilation make it less convenient for the initial land prototype. |
| [Copernicus DEM](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) | Global GLO-30 and GLO-90 at 30 m and 90 m; Europe-only 10 m product. | The provider describes GLO-30/90 as free, requires registration for access, and specifies attribution; review its current license before distribution. | Higher spatial detail for later provinces, but a digital *surface* model includes vegetation and structures. Its tiled global footprint and access conditions need investigation before selecting it. |

**Initial visual source:** NOAA ETOPO 2022 ice surface, 60 arc-second GeoTIFF; its resolution is a starting point for global-scale display, not a basis for claiming pass-level accuracy. No gameplay speed multipliers have been approved or activated. Source citation: NOAA National Centers for Environmental Information (2022), *ETOPO 2022 15 Arc-Second Global Relief Model*, DOI 10.25921/fd45-gt74. The NOAA download also supplies derived 60-second resolution versions. The actual source checksum is recorded during asset generation.

Prototype input: `ETOPO_2022_v1_60s_N90W180_surface.tif`, downloaded from the [NOAA 60-second ice-surface directory](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/), SHA-256 `9d27d4b8ea8e76977e2988bca667d7c8fa68b927355feffcddd6b4875a7fd08e`. Rasterio reported 21,600 × 10,800 pixels, EPSG:9518 and geographic bounds −180/−90 to 180/90 degrees. One-minute source samples near Everest, Mont Blanc and the Netherlands were 8,157 m, 4,008 m and 2 m respectively; these are sampled grid values, not verified summit heights. Visual hillshade uses 8× vertical exaggeration solely for display.

## Preparation prototype

The source file is downloaded separately into scratch storage, not committed to the project. The prototype was generated with Python 3.14.9, Rasterio 1.5.2 (GDAL 3.12.2), NumPy 2.5.5 and Pillow 13.0.0. Install these packages in an isolated environment, verify the input checksum above, and run from the project root:

```sh
python scripts/build-terrain.py /path/to/ETOPO_2022_v1_60s_N90W180_surface.tif /new/output/directory
```

The builder refuses an existing output directory. It computes the projected bounding box of the existing 242-feature `assets/world-basemap-8857.json`, reprojects the raster with GDAL/Rasterio to EPSG:8857 and makes 2048- and 1024-pixel relief images. Metadata records the source and basemap hashes, projected bounds and dimensions. Two builds in the stated environment produced matching 2048-pixel image and metadata hashes; initial outputs are experimental and build reproducibility across environments has not been established. The visual illumination uses projected-grid derivatives, so it is stylized and must **not** be reused as physical slope for gameplay.

In an isolated preview using a copy of the live save, the 242 country paths and two relief images loaded, Brazil remained selected after zoom and resize, and changing intensity from 0 to 100 changed rendered pixels. A single five-frame timing sample reported 1.5–1.9 ms per draw call; this is not a GPU-completion benchmark or a performance guarantee. Independently transformed sample coordinates landed in Switzerland, Nepal, Chile, Japan, Fiji, and Russia on both sides of the antimeridian and mapped to nontransparent relief pixels. These point checks do not prove complete coastline, island, seam, or terrain alignment. User visual approval remains pending.

## Higher-resolution visual tile experiment

The 2048-pixel world image is magnified at deep zoom, so it cannot show province-scale detail. `scripts/build-relief-tile.py` can prepare individual 256-pixel EPSG:8857 tiles in a global 8-by-4 grid at level 0, doubling each dimension per level. It samples a one-pixel elevation halo for lighting at tile boundaries and marks pixels without neighbouring data transparent. It accepts multiple source rasters; seams where different sources meet remain unverified. For example, the following creates a single Swiss Alps tile at level 5 (approximately 519 projected metres per pixel), using NOAA's 15-arc-second source whose nominal equatorial sampling is approximately 463 metres:

```sh
python scripts/build-relief-tile.py /new/alps-tile --source /path/to/ETOPO_2022_v1_15s_N60E000_surface.tif --level 5 --col 132 --row 20
```

The specific NOAA source covers 0–15°E and 45–60°N and has SHA-256 `d69dbf93dcf2f11fb008a57223da41092921ea2f81ef6eeb1807d50609586557`. This is a local preparation prototype, not a global tile set. Missing tiles must fall back to the existing global relief without loss of coverage. A 15-arc-second input still cannot provide genuine sub-pixel detail at the deepest zoom. Global generation, source-boundary seams, browser interactions, performance and user visual acceptance require verification before deployment.

An isolated client prototype now loads optional tiles through `/assets/terrain/tiles/manifest.json`, whose `version`, `crs`, and `bounds` must match the global relief metadata. Its `levels` array contains pyramid levels and `tiles` maps `level/column/row` to local PNG paths. Only visible tiles at an appropriate zoom are requested; incomplete images and missing assets leave global relief in place. Tile edges are blended into the global image to reduce abrupt transitions. A single tile was tested with an isolated copied save; this does not establish global coverage, consistent multi-tile seams, high-zoom quality in other regions, or user approval. This client prototype is not deployed.

## Route-model constraint

`public/js/unit-routing.js` currently searches a country adjacency graph by breadth-first search, and `src/world-operations.js` times straight anchor-to-anchor legs. A single country-to-country edge does not encode distinct border crossings, mountain passes, or paths inside a country; changing the weight of an existing country edge cannot satisfy lower-pass alternatives. A future graph needs actual geographically valid waypoint geometry, multiple candidate crossings, sampled elevation, land/water constraints, and weighted pathfinding. The accepted server route must be persisted and used by client path display and ETAs. Existing in-flight orders retain their persisted durations. No blanket country penalty, combat bonus, or new balance is authorized by this prototype.

## Offline route experiment

The following commands extract a bounded native-resolution ETOPO window and rasterize the existing Natural Earth polygons into a coarse land mask. Output paths must not exist already. The route probe requires an explicit **diagnostic** slope weight; this is not an approved game rule and does not change server movement:

```sh
python scripts/extract-terrain-window.py /path/to/ETOPO_2022_v1_60s_N90W180_surface.tif assets/natural-earth-50m-countries.geojson /new/alps-window --bounds 4 44 10 48
node scripts/probe-terrain-route.js /new/alps-window 6.1432 46.2044 7.6869 45.0703 5
```

For Geneva to Turin, one test run found a distance-only grid path of approximately 245 km, with a highest sampled cell of 3,587 m, and an illustrative slope-weighted path of approximately 247 km, with a highest sampled cell of 2,802 m. The calculated cumulative ascent was approximately 16,292 m and 5,496 m respectively; those figures are highly sensitive to raster noise and four-direction grid steps. This experiment uses land-cell centres and a rasterized country outline, not validated roads or passes; it can cross internal borders without checking political access and cannot establish a legal or realistic route. It is not connected to the client or server, does not calculate an ETA, does not preserve orders, and must not be used as a gameplay claim. Single windows cannot span the antimeridian; world-scale tiled routing, elevation validation and a proper land-and-border graph remain unresolved.

## Required verification before use

Compare independent known peaks and lowlands against the source elevations; inspect projected alignment at the Alps/Himalayas, representative coastlines and islands, and both sides of the antimeridian. Check no-data, dateline interpolation, the pixel-center transform, dimensions and reproducible hashes. Test any displayed overlay in a browser at multiple zoom levels, device pixel ratios and sizes, with terrain off/on and intensity changes. Compare route choices, timing, saved orders and restart behavior in isolated fixtures; request user approval of proposed movement penalties before activation. Do not modify the live save during experiments.

At checkpoint `ab4bdc6`, a targeted safety run reported two failures: valid older saves without initialized economy were rewritten on startup, contrary to the test's byte-preservation expectation. This predates the terrain work and requires investigation before claiming that launching the current server against arbitrary older saves is safe.
