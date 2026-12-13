# Experimental high-resolution terrain tiles

The existing global 2048-pixel relief image does not contain province-scale detail at high zoom. This offline experiment prepares 256-pixel relief tiles aligned to the existing EPSG:8857 map bounds. Level 0 divides those bounds into 8 columns and 4 rows; each subsequent level doubles both dimensions. Tiles use a one-pixel elevation halo for lighting and become transparent where the source or its gradient neighbours are missing. Source and basemap SHA-256 hashes are recorded in the output metadata.

Example: NOAA ETOPO 2022 ice-surface 15-arc-second tile `ETOPO_2022_v1_15s_N60E000_surface.tif` (0–15°E, 45–60°N, SHA-256 `d69dbf93dcf2f11fb008a57223da41092921ea2f81ef6eeb1807d50609586557`), available from NOAA's [15-second surface GeoTIFF directory](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif/). In an environment with Rasterio, NumPy and Pillow installed, from the project root:

```sh
python scripts/build-relief-tile.py /new/output/directory --source /path/to/ETOPO_2022_v1_15s_N60E000_surface.tif --level 5 --col 132 --row 20
```

This produces one Swiss Alps tile at approximately 519 projected metres per pixel. The 15-arc-second source has a nominal equatorial spacing of approximately 463 metres; spacing is not a guarantee of geographic accuracy or detail at the deepest zoom. More than one source can be supplied by repeating `--source`: aligned, north-up grids in the same CRS and at the same resolution are mosaicked before reprojection so interpolation can use samples across their boundary. Incompatible grids are rejected, and a single source window is limited to 20 million pixels to bound memory use; larger mosaics require another preparation method. An antimeridian-spanning source window is not yet supported. One synthetic boundary and one real 15°E boundary matched whole-mosaic reference outputs; other source boundaries, coastlines and polar/dateline cases remain unverified. The output directory must not already exist. The sample source was downloaded independently and is not included in the repository.

## Package for the experimental client

After preparing individual tile directories, build a manifest against the global relief metadata created by `scripts/build-terrain.py`:

```sh
python scripts/pack-relief-tiles.py /new/pack --world-metadata /path/to/global-relief/metadata.json --tile /path/to/tile-a --tile /path/to/tile-b
```

The output directory must not already exist. The packer checks each tile's pyramid position and basemap hash, rejects duplicates, records input provenance and output hashes, and lists partly transparent tiles under `omitted` instead of advertising them. A failed copy can leave an incomplete output directory without a manifest; inspect and remove only that new output before retrying. In a disposable preview, place the generated directory at `assets/terrain/tiles` alongside the matching global relief. This command does not install or activate it and must not overwrite live assets.

These are **decorative, offline prototypes**: no global tile set or renderer integration is provided by this branch. A separate experimental renderer loaded a generated two-tile pack in an isolated browser. That renderer caps its visible detailed tiles at 128; beyond that limit, additional areas retain only global relief. Missing tiles must fall back to existing global relief without loss of coverage. Global generation, seams, antimeridian and coastline alignment, performance, and visual acceptance remain unverified. This shading is not physical slope or a gameplay movement model.

NOAA citation: NOAA National Centers for Environmental Information (2022), *ETOPO 2022 15 Arc-Second Global Relief Model*, DOI 10.25921/fd45-gt74. NOAA describes the ETOPO data as CC0-1.0; consult its source metadata for attribution and limitations.

## Adjacent destination-tile audit

`scripts/check-relief-seam.py` compares two horizontally adjacent tiles built from the same **single** source against a continuous two-tile reprojection and hillshade. It checks matching basemap and source hashes and reports differences across a strip two pixels wide on each side of the join, as well as over the whole pair. It exits nonzero when the strip's maximum per-channel difference exceeds `--max-diff` (default 0); this default is a strict diagnostic, not a scientifically established visual acceptance threshold. For example:

```sh
python scripts/check-relief-seam.py --source /path/to/ETOPO_2022_v1_60s_N90W180_surface.tif --left /path/to/1-13-6 --right /path/to/1-14-6
```

In one offline survey using NOAA's 60-arc-second surface raster (SHA-256 `9d27d4b8ea8e76977e2988bca667d7c8fa68b927355feffcddd6b4875a7fd08e`), all 128 level-1 tile images were opaque and the packer accepted them. That alone does not establish correct geographic or visual coverage. At the `1/13/6`–`1/14/6` join, 342 of 1,024 strip pixels differed from the continuous reference, with a maximum channel difference of 58; `1/7/3`–`1/8/3` matched exactly in its strip. Fixed GDAL `XSCALE`/`YSCALE` experiments eliminated the measured difference in the first case, but those settings also change resampling and their visual and geographic effects have not been established. Do not treat this experiment as a seam fix or publish the survey as a verified global tile set.

This check does not validate the reference itself, vertical joins, adjacent source mosaics, the antimeridian, coastlines, or visual quality; the earlier source-mosaic comparisons address a different boundary. Investigate destination-dependent resampling and test quality before choosing a correction.

## Shared-warp tile groups

The tile builder can generate an adjacent rectangular group from one projected elevation warp and one hillshade, then split it into ordinary tile directories. For example, the following places `1-13-6` and `1-14-6` under a new output directory; each child can be passed to the existing packer:

```sh
python scripts/build-relief-tile.py /new/output/directory --source /path/to/ETOPO_2022_v1_60s_N90W180_surface.tif --level 1 --col 13 --row 6 --span-cols 2 --span-rows 1
```

Each child's metadata records its warp group and source hashes. The output group is limited to 16 million padded pixels; source-mosaic bounds and memory limits still apply. The original single-tile command and output structure remain unchanged. A group can contain fully or partly transparent tiles where coverage is missing; the existing packer excludes incomplete tiles. If writing fails, an incomplete new output directory may remain and must be inspected before retrying.

For the NOAA `1/13/6`–`1/14/6` case above, a two-tile shared warp matched a continuous two-tile reference with zero differing components. This eliminates the independently warped tile boundary in that example, not seams between separate groups, GDAL's internal warp chunks, unsupported antimeridian mosaics, or all geographic/visual issues. The packer currently records source provenance but does not preserve the optional `warpGroup` field in its manifest; retain the individual tile metadata alongside production experiments.
