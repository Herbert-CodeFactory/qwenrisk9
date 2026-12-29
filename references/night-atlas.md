# City populations and the night atlas

In a new province game each of the 157 playable countries starts with 26 population: five in the capital, four in regional seats 1–3 and three in seats 4–6. These are game points, not census estimates. The server persists `population` alongside the city, not the owner. Older city saves with no count get the same initial values on load; cityless territories are unchanged. No automatic growth or economy effect is implied.

At 3× zoom, capitals appear as population-sized lights. Other cities appear at 5× and street clusters at 6×. Each level through six keeps the previous lights and extends the street pattern. Beyond six the same pattern scales up, capped at 1.45 times the radius. The art is illustrative and clipped to the province, not surveyed urban extent. The city panel uses six original, generic waterfront skyline illustrations. The map display's names switch controls text independently of lighting.

Each population tier from 1 to 6 adds three fixed building lots in `public/js/night-atlas.js`. Buildings fade in above zoom 8 and share the street lights' province clip. At zero, neither lights nor buildings are drawn. Changing `population` in the game state is sufficient to restore the corresponding layout on redraw, including after a decrease. No building history or damage simulation is needed.

The canvas projects each lot's walls, roof and shadow into a cached neighborhood at a fixed viewing angle. Roads link new lots to older ones. At close zoom, lots prefer gentle ground, short streets follow available dry ground along banks and valleys, and the lights fade on steep slopes. These are illustrative blocks, not surveyed buildings. The map and unit anchors, picking, movement and income do not use this decoration.

## Close relief

From 19× to 47× the renderer crossfades to a 40960 × 20480 Equal Earth layer derived from NOAA ETOPO 2022 at 30 arc seconds. A broad directional light, local facets and crest highlights replace the harder baked shadows. Repeated texture fades from 12% to 2.5%. The regional atlas supplies colour and water exclusions and remains the fallback while detail loads. Higher elevation resolution does not add finer land-cover or river geometry.

Download `ETOPO_2022_v1_30s_N90W180_surface.tif` from https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/30s/30s_surface_elev_gtif/ and run `python scripts/build-close-relief.py INPUT.tif NEW_DIRECTORY` with Node, NumPy, Pillow (WebP), pyproj and rasterio. The builder checks the input digest, uses the current regional atlas and JS grade, and requires a fresh directory. Compare outputs before replacing `assets/terrain/close`. Each tile has 1280 × 1280 visible pixels, a 16-row bleed and four 320 × 320 quadrants of slope magnitude in row-major order packed horizontally. Values approximate metres of rise per projected image pixel, not degrees or site-specific measurements.

## Waterfront placement

At building zoom, each city uses its own land mask: the province polygon minus vector waterways and, at zoom 12+, blue atlas pixels. A lot must fit its entire projected silhouette. Blocked lots search outward in a fixed order; lots without room are omitted rather than sliced. Streets, shadows and lights use the same mask. Population, ownership, selection and movement continue to use the original game state and anchors.

To rebuild `assets/terrain/waterways.json`, download `ne_10m_lakes.geojson` and `ne_10m_rivers_lake_centerlines.geojson` from https://github.com/nvkelso/natural-earth-vector/tree/master/geojson (Natural Earth, public domain). Remove the `ne_10m_` prefix from the two input filenames. Run `python scripts/build-waterways.py INPUT_DIRECTORY OUTPUT.json` with Shapely 2.1+ and pyproj. Input hashes are pinned. Lake holes preserve islands; river widths are illustrative. This layer does not change the game's coast geometry.

## Rebuild terrain

`python scripts/build-ocean.py NEW_FILE.webp ETOPO_2022_v1_60s_N90W180_surface.tif` generates the 4096 × 2048 `assets/terrain/shelves.webp` underlay from the same verified elevation source as the atlas. Nonlinear shelf colors emphasize the first 150 m. It is not a navigation chart. The fallback `ocean.webp` is generated without the elevation argument from atlas colors. Coastline rounding only affects vertices between two sea edges, never gameplay polygons, shared land borders or routing.

Natural Earth supplies the broad land colours. Detailed atlas opacity rises from zero at 4× to 74% at 9×. Adjacent images share a rounded device-pixel edge so translucent tile joins are painted once. At 12× the renderer grades canopy greens, open ground, sand and snow separately. These are colour cues, not land-cover classifications: the baked atlas combines elevation shading with a limited palette and cannot distinguish every forest type. Geographic relief stays at 32%; the repeating fine texture peaks at 12%.

Diplomatic fills use the controller (24%) or, for unclaimed land, country of origin (17%). Country mode uses origin (28%); terrain mode omits tint. Map-only palette balancing moves cool blues away from cyan and limits strong reds. Two narrow strokes inside outer land borders carry the original identity colour without increasing the fill. Province dashes appear at 6×. A selected province still has a solid outline with borders hidden.

Ocean colour blends the depth image at 56% over the deep-water base with 8% relief. Sea zones and their selection are drawn separately, after the depth pass.

For `assets/terrain/surface.webp`, run `python scripts/build-surface.py ETOPO_2022_v1_60s_N90W180_surface.tif surface.webp` with the dependencies below. The seamless texture uses high-frequency slopes from two ETOPO samples as illustrative shading, not new local elevation data. Three projected scales crossfade over the country tint, before borders and cities. At zoom 12 and above the atlas's blue water pixels are excluded as well as ocean outside the land polygons. If the texture is unavailable the base map still renders.

The checked-in WebP tiles are required runtime assets. Use Python 3.11+ with NumPy, Pillow (WebP), pyproj and rasterio. Extract `NE1_HR_LC_SR_W_DR.tif` from Natural Earth I with Shaded Relief and Water (public domain, https://naturalearth.s3.amazonaws.com/10m_raster/NE1_HR_LC_SR_W_DR.zip) and download NOAA NCEI ETOPO 2022 60 arc-second surface elevation (https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif, DOI 10.25921/fd45-gt74). Run `python scripts/build-night-atlas.py NE1_HR_LC_SR_W_DR.tif ETOPO_2022_v1_60s_N90W180_surface.tif NEW_DIRECTORY`. The builder verifies the input digests before reprojection. Review and replace the contents of `assets/terrain/atlas` together. The original base maps remain the fallback while details load or are unavailable. Physical detail is decorative; selection and movement use province geometry.

Run `bash scripts/run-isolated-tests.sh` to test with a disposable server, port, log and save file. For a visual check, join Sweden in a disposable game, select Stockholm, compare the city count against Malmö, and zoom in to inspect the shore clipping.
