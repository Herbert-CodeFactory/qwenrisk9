# World terrain on dev2

Default `/` renders the strategic LC100 revision. `/?atlas=lc100` selects the integrated pre-revision LC100 rendering, `/?atlas=legacy` forces the original atlas and `/?atlas=study` retains the historical regional trial. An image or coverage failure switches the session to the legacy path; reload to retry. The new artwork is visual only, not a routing or jurisdiction dataset. Keep the legacy images: they also supply the original building constraints for offline packing.

## Reproduction

Use the [study dependencies and LC100 discrete classification](biome-study.md#offline-rebuild). Keep all source files and scratch output outside the checkout. Use the same `assets/provinces-8857.json`, `assets/terrain/metadata.json`, `atlas/` and `close/` as this revision. The following fetches the complete NOAA surface set into an empty folder; `sources.json` records SHA-256 by short filename. The LC100 SHA-256 is checked by the generator. Allow space for the inputs and a temporary 43200 × 86400 signed 16-bit mosaic. Reduce workers on small machines.

```sh
set -eu
mkdir "$DATA/world15"
python -c 'import json; print(*json.load(open("assets/terrain/lc100/sources.json")),sep="\n")' | while read -r file; do
  curl -fSL --retry 3 "https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif/ETOPO_2022_v1_15s_${file%.tif}_surface.tif" -o "$DATA/world15/$file"
done
python scripts/build-world-atlas.py "$DATA/lc100.tif" "$DATA/world15" "$DATA/new-world" --workers 12
diff -qr assets/terrain/lc100/mid "$DATA/new-world/mid"
python scripts/build-strategic.py "$DATA/world15" "$DATA/derived"
cp -r "$DATA/derived/"* "$DATA/new-world/"
python scripts/audit-world-atlas.py "$DATA/new-world"
diff -qr assets/terrain/lc100 "$DATA/new-world"
```

Modified Copernicus Global Land Service data: Buchhorn et al. (2020), Land Cover 100m, Collection 3, 2019 V3.0.1, [Zenodo](https://doi.org/10.5281/zenodo.3939050), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). NOAA NCEI (2022), [ETOPO 2022 Global Relief Model](https://doi.org/10.25921/fd45-gt74), 15 arc-second surface elevation. Natural Earth legacy masks. Preserve attribution when redistributing. No GLAD canopy-height data is used.

## Sampling and rendering

- Use the existing EPSG:8857 bounds and rasterize touched province cells only. Sixteen nearest-neighbour LC100 codes per projected pixel contribute palette colours and class fractions, not interpolated class IDs. Mixed fields keep green margins. Forest flecks, field texture and sand grain use global projected coordinates. The tundra, tropical and bare-rock adjustments are visual proxies, not independent climate observations. LC100 ends at 80°N and 60°S: beyond that, distinguish low polar ground from ice using elevation, not measured land cover. Coastlines and small islands can disagree with the source classification.
- Round surface elevation to metres, mosaic before bilinear sampling, wrap longitude neighbours at the dateline and clamp latitude rows. Use a padded stencil, milder slope and crest contrast than the trial, one final colour clamp and no runtime sharpening. The detailed 81920 × 40960 lattice is roughly 415 m per projected pixel, not native 100 m imagery. The two coarser levels are area averages before encoding. The build compares raw overlap strips at all shared fine edges. Lossy WebP can still introduce small differences; the audit reports mean absolute RGB steps across joins versus one pixel inward.
- Original LC100 blended regional tiles at 7–12× and detail at 19–47×. With a 1,368-pixel fitted map this magnified the 2,048-wide overview 4.68 times before the first fade even began. Averaging already shaded RGB also cancelled opposing slopes. The revised pass uses the installed LC100 `mid/` (verify the rebuilt bytes above), samples the same hash-checked ETOPO mosaic four times per regional pixel and computes light from area-filtered elevation at each target scale. The broad illumination and bounded local tone adjustments have eight-pixel halos. They use color and height as visual proxies, not new biome classifications. No runtime sharpening or additional grain. `fine/` is unchanged.
- Each transition uses smoothstep on projected world width in **backing pixels**, including fit, zoom and DPR. `overview.webp` is 2,048 wide, `strategic/` 8,192 (fade 2,400–5,000), `regional/` 20,480 (7,000–12,500), `fine/` 81,920 (26,500–43,000). Medium-quality canvas interpolation is a browser hint. Draw device-aligned edges and request only covered cells within the padded view; the overview remains available during loading. Retain up to 32 recent tiles plus any extra currently visible ones. A decoded 640-square RGBA tile costs about 1.56 MiB, a 512-square tile 1 MiB and the overview 8 MiB. These are not browser RSS caps.
- A reusable transparent canvas the size of the padded terrain layer collects map inks before a single `color` composite. This transfers chroma while keeping the terrain's luminosity instead of mixing in a flat brightness. Inks ease back toward natural colors up close. Diplomatic view follows the controller, country view uses the parent nation, terrain bypasses the ink layer. Border bands, waterways, labels, settlements and units are independent. The ink buffer costs four bytes per backing pixel plus browser overhead. The existing shelf bathymetry and sea zones are unchanged.
- `lots/` is lossless. Red stores the original close-image slope quadrants and blue stores the old water classification. The audit checks both channels against every corresponding legacy tile. This preserves the city inputs independently of the visible terrain. The legacy and LC100 water sources can differ at fine scales.
