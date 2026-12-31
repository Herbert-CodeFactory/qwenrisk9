# dev2 regional terrain review — historical comparison

Open `/?atlas=study` on the isolated build and zoom past 18× (fully blended at 27×). Use `/?atlas=legacy` for baseline, or remove the query for the [world atlas](world-atlas.md). Compare at longitude, latitude, zoom: Scandinavia (15, 58.8, 31), Alps (9.4, 46.6, 49), Sahara (8, 23, 34), Amazon (-60.5, -3, 38), Sweden (15, 57.6, 58). The study ends at rectangular sampling limits; the old atlas remains outside. Do not treat those edges as geographic boundaries.

## Offline rebuild

Keep these files **outside** the checkout. The builder checks their digests before creating a new output directory. Environment used: Python 3.14, NumPy 2.5.5, Pillow 13.0.0 with WebP, rasterio 1.5.2, pyproj 3.8.0.

* Modified Copernicus Global Land Service data: Buchhorn et al. (2020), Land Cover 100m, Collection 3, 2019, V3.0.1, [Zenodo](https://doi.org/10.5281/zenodo.3939050), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Discrete classification GeoTIFF](https://zenodo.org/records/3939050/files/PROBAV_LC100_global_v3.0.1_2019-nrt_Discrete-Classification-map_EPSG-4326.tif?download=1). Save as `lc100.tif`. [Class legend](https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_Landcover_100m_Proba-V-C3_Global). Changes: sampling, reprojection, stylized palette, texture, shading and WebP encoding. Retain attribution when distributing images.
* NOAA NCEI (2022), [ETOPO 2022 Global Relief Model](https://doi.org/10.25921/fd45-gt74), accessed 2026-12-20. Use [global 30s](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/30s/30s_surface_elev_gtif/ETOPO_2022_v1_30s_N90W180_surface.tif) and [15s N60E000](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif/ETOPO_2022_v1_15s_N60E000_surface.tif) surface grids as `global.tif` and `N60E000.tif`.

```sh
python scripts/build-biome-study.py "$DATA/lc100.tif" "$DATA/global.tif" "$DATA/N60E000.tif" "$DATA/new-study"
diff -qr assets/terrain/biome-study "$DATA/new-study"
python -m unittest discover -s test -p test_biome_study.py
```

The 128 × 64 virtual grid subdivides each original tile four ways along each axis on the same EPSG:8857 extent. Only four 6 × 4 patches are built. Each pixel averages four individually styled nearest-class samples, not numeric IDs. Elevation is bilinear, with a quarter-degree transition inside the fine grid (0–15°E, 45–60°N). The 15s detail therefore covers part of Scandinavia as well as Alpine terrain. A 16-pixel halo supplies derivatives; the builder checks overlapping interiors before WebP encoding. Forest flecks and parcel textures are illustrative, anchored to projected pixels, not surveyed trees or field boundaries. No repeated surface overlay over loaded study tiles. The old base and close layers remain loaded to preserve water masks, city slopes and fallback. Political overlays are unchanged.

LC100 separates closed/open needleleaf, broadleaf, deciduous and mixed stands. Tropical colour uses latitude with broadleaf evergreen or unspecified forest. Tundra is approximated with moss/lichen and high-latitude herbaceous cover; grass is herbaceous cover, bare sand vs rock uses latitude/elevation. Unknown pixels are muted neutral. The source stops at 80°N and 60°S. No polar extrapolation. Classified water can disagree with gameplay shorelines and the older mask; the latter still governs buildings. No gameplay or save inputs are derived from these images.

## Optional higher-density comparison

Run the same build command with a **different fresh output directory** and append `--dense`. This mode takes a uniform 4 × 4 set of nearest LC100 samples inside each projected pixel rather than 2 × 2. The classified crop fraction controls the treatment of mixed pixels: field margins are greener than continuous farmland. Synthetic forest grain is weaker. These are illustrative choices, not estimates of crop health, actual canopy density or season. Elevation, tile dimensions, encoding, and the gameplay renderer are identical. The checked-in study assets still use the original mode. For side-by-side testing redirect only the browser's `/assets/terrain/biome-study/*.webp` requests to the matching output filenames on a disposable spectator session.

## Tree fraction suitability near Manaus

Run `python scripts/audit-tree-cover.py "$DATA/lc100.tif" "$DATA/trees.tif" "$DATA/manaus.png"` with the [2019 LC100 Tree Cover Fraction layer](https://zenodo.org/records/3939050/files/PROBAV_LC100_global_v3.0.1_2019-nrt_Tree-CoverFraction-layer_EPSG-4326.tif?download=1) from the same record as the discrete classes (same attribution/licence). Requires DejaVu Sans. Both native 100 m grids use 256-pixel blocks; this audit reads columns 459–484 and rows 322–334 inclusive, before projection. The original run read only those compressed blocks by HTTP range and passed the decoded uint8 window as a NumPy file instead of downloading the whole tree raster. The script validates both decoded windows by SHA-256. The graphic masks permanent water for clarity; measurements use the source cells, not the resized graphic.

Of 19,404,119 class 112 cells, 94.93% report exactly 100% tree cover. In class 122 only 2.24% of 51,632 cells do, with a median of 53%. Fraction data can inform open forest and clearing transitions, but offer little contrast within this closed forest. These are native pixel counts in one region, not global area estimates or measurements of canopy height. No change to runtime assets.

## Manaus canopy-height experiment (offline only)

Use the [UMD GLAD 2019 South America canopy mosaic](https://glad.geog.umd.edu/Potapov/Forest_height_2019/Forest_height_2019_SAM.tif) from [Potapov et al., GEDI and Landsat](https://glad.geog.umd.edu/dataset/gedi/), [paper](https://doi.org/10.1016/j.rse.2020.112165). This is a model of canopy height, not direct lidar at each pixel. Review redistribution terms before any runtime use. Keep the raster and experimental images outside the repo.

Run `python scripts/study-canopy.py "$DATA/lc100.tif" "$DATA/Forest_height_2019_SAM.tif" "$DATA/dense-study" "$DATA/new-height"` using the `--dense` output above. The experiment used ranged TIFF reads for source rows 60800–69999; the script checks the decoded window and class grid by SHA-256. It excludes zero heights and codes above 60 (including water, ice and missing), projects valid metre means and class 112 area fractions onto a single 1280 × 640 EPSG:8857 grid, then splits it into 41-33 and 42-33. The height response is bounded around 25 m and scaled by closed evergreen broadleaf fraction. No change to elevation, land masks or gameplay. Use these two files as browser overrides on top of the dense comparison at −60.25°, −3.35°, 76×. Do not mix the unblended outer test edges into the world atlas.

In 603,534 projected pixels with at least 95% class 112, modelled mean heights have 10th/50th/90th percentiles of 17.23/25.07/27.67 m. The signal adds geographic variation where tree fraction saturates, but diagonal bands are visible north of Manaus; investigate source artifacts before adoption. The pair is lossless WebP (1,168,004 bytes vs 226,170 for the lossy dense pair) to avoid introducing another compression change into the A/B. This is not a production size estimate.

### Check diagonal features before filtering

Run `python scripts/study-canopy.py --audit "$DATA/lc100.tif" "$DATA/trees.tif" "$DATA/Forest_height_2019_SAM.tif" "$DATA/diagnostic.png"`. The 6000 × 3000 GLAD source patch northeast of Manaus is averaged in 10 × 10 blocks, requiring 50 valid heights. Only tree fraction is resampled to that geographic grid. The two major diagonals are visible before Equal Earth projection, tile cutting, WebP or game lighting. LC100 shows portions of both but not all of their width. Do not remove them with a directional filter.

Across the patch, of 22,644 cells below 20 m with valid cover at the centre and 20 cells east and west, 62.3% have less than 90% tree cover at the same location versus 29.5% west and 27.5% east. The code also checks offsets of 10 and 40. These descriptive controls measure co-location across the window, not the accuracy of individual features. Height and cover describe different properties; short, dense stands are possible. This is not a land-use identification or independent ground validation.

## Offline interactive comparison

Start a fresh local server on a disposable port with an empty, private game. Install Python Playwright and use a local Chromium executable in addition to the generation dependencies. With the dense and height directories built above, run:

```sh
python scripts/review-atlas.py 33955 "$CHROME" "$DATA/dense-study" "$DATA/new-height" "$DATA/atlas-review.html"
```

Open the resulting self-contained HTML in a browser. The divider, side selectors and mode switch compare fixed 958 × 488 lossless crops from identical 1440 × 810 spectator cameras. Manaus offers the two-tile height experiment; the other cameras compare the installed global atlas, first regional study and dense study. The generator intercepts only study images within its browser sessions, not live server assets. It rejects a populated game, changes in revision or camera, and missing canopy requests. No country is claimed: diplomatic mode uses country-of-origin tints. This offline file is for private visual review; keep it outside version control.

The capture browser records study images drawn on canvas separately for every view and mode. It checks the tile containing the projected camera target, both height tiles in the Manaus height variant, and the absence of study images in the baseline. This avoids counting a network request from a previous camera as evidence of a rendered tile.

## Review measurements

96 files, 11.48 MiB. Adjacent decoded mean absolute RGB step across 157 joins: 10.05 vs 9.54 immediately alongside; compression is not perfectly continuous. Inspect at high zoom before expansion. A full grid would have 8192 slots, not all land; avoid extrapolating these land-heavy results as a download requirement.

One fresh Chromium process per version, 1440 × 810, local loopback, identical spectator state and cameras in the order above. First four views requested 24/15/18/20 extra tiles (3047/2504/810/2850 KiB). Last terrain HTTP response after camera change: baseline 276/398/107/103 ms; study 308/390/114/120 ms. These are not frame times or remote network benchmarks. Summed renderer RSS sampled after settling reached 1162 vs 1273 MiB; includes shared pages and other rendering costs. The additional 48-image cache represents 75 MiB of RGBA at full occupancy, excluding browser copies. Before scaling, consolidate redundant layers, retain separate city slope and water data, and test lower-memory devices. Review the colour and texture direction first.
