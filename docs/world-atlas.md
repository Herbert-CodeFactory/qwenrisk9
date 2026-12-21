# World terrain on dev2

Default `/` renders Refined LC100. `/?atlas=legacy` forces the previous atlas and `/?atlas=study` retains the historical regional trial. An image or coverage failure switches the session to the legacy path; reload to retry. The new artwork is visual only, not a routing or jurisdiction dataset. Keep the legacy images: they also supply the original building constraints for offline packing.

## Reproduction

Use the [study dependencies and LC100 discrete classification](biome-study.md#offline-rebuild). Keep all source files and scratch output outside the checkout. Use the same `assets/provinces-8857.json`, `assets/terrain/metadata.json`, `atlas/` and `close/` as this revision. The following fetches the complete NOAA surface set into an empty folder; `sources.json` records SHA-256 by short filename. The LC100 SHA-256 is checked by the generator. Allow space for the inputs and a temporary 43200 × 86400 signed 16-bit mosaic. Reduce workers on small machines.

```sh
set -eu
mkdir "$DATA/world15"
python -c 'import json; print(*json.load(open("assets/terrain/lc100/sources.json")),sep="\n")' | while read -r file; do
  curl -fSL --retry 3 "https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif/ETOPO_2022_v1_15s_${file%.tif}_surface.tif" -o "$DATA/world15/$file"
done
python scripts/build-world-atlas.py "$DATA/lc100.tif" "$DATA/world15" "$DATA/new-world" --workers 12
python scripts/audit-world-atlas.py "$DATA/new-world"
diff -qr assets/terrain/lc100 "$DATA/new-world"
```

Modified Copernicus Global Land Service data: Buchhorn et al. (2020), Land Cover 100m, Collection 3, 2019 V3.0.1, [Zenodo](https://doi.org/10.5281/zenodo.3939050), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). NOAA NCEI (2022), [ETOPO 2022 Global Relief Model](https://doi.org/10.25921/fd45-gt74), 15 arc-second surface elevation. Natural Earth legacy masks. Preserve attribution when redistributing. No GLAD canopy-height data is used.

## Sampling and rendering

- Use the existing EPSG:8857 bounds and rasterize touched province cells only. Sixteen nearest-neighbour LC100 codes per projected pixel contribute palette colours and class fractions, not interpolated class IDs. Mixed fields keep green margins. Forest flecks, field texture and sand grain use global projected coordinates. The tundra, tropical and bare-rock adjustments are visual proxies, not independent climate observations. LC100 ends at 80°N and 60°S: beyond that, distinguish low polar ground from ice using elevation, not measured land cover. Coastlines and small islands can disagree with the source classification.
- Round surface elevation to metres, mosaic before bilinear sampling, wrap longitude neighbours at the dateline and clamp latitude rows. Use a padded stencil, milder slope and crest contrast than the trial, one final colour clamp and no runtime sharpening. The detailed 81920 × 40960 lattice is roughly 415 m per projected pixel, not native 100 m imagery. The two coarser levels are area averages before encoding. The build compares raw overlap strips at all shared fine edges. Lossy WebP can still introduce small differences; the audit reports mean absolute RGB steps across joins versus one pixel inward.
- The 2048 × 1024 overview remains available under missing tiles. Fade regional tiles at 7–12× and detail at 19–47× using smoothstep and device-aligned edges. Only request land cells in the padded viewport. Retain up to 32 recent tiles plus any extra currently visible ones. Each 640-square decoded RGBA tile costs about 1.56 MiB; the overview adds 8 MiB. This is not a browser RSS cap. The existing base and coarse relief draw only as fallback; ocean, waterways, national tints, borders and city layers stay in their previous order.
- `lots/` is lossless. Red stores the original close-image slope quadrants and blue stores the old water classification. The audit checks both channels against every corresponding legacy tile. This preserves the city inputs independently of the visible terrain. The legacy and LC100 water sources can differ at fine scales.
