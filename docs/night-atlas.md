# City populations and the night atlas

In a new province game each of the 157 playable countries starts with 26 population: five in the capital, four in regional seats 1–3 and three in seats 4–6. These are game points, not census estimates. The server persists `population` alongside the city, not the owner. Older city saves with no count get the same initial values on load; cityless territories are unchanged. No automatic growth or economy effect is implied.

At regional zoom, deterministic light clusters replace map symbols. Each level through six keeps the previous lights and extends the street pattern. Beyond six the same pattern scales up, capped at double the radius. The art is illustrative and clipped to the province, not surveyed urban extent. The city panel uses six original, generic waterfront skyline illustrations. The map display's names switch controls text independently of lighting.

Each population tier from 1 to 6 adds three fixed building lots in `public/js/night-atlas.js`. Buildings fade in above zoom 8 and share the street lights' province clip. At zero, neither lights nor buildings are drawn. Changing `population` in the game state is sufficient to restore the corresponding layout on redraw, including after a decrease. No building history or damage simulation is needed.

The canvas projects each lot's walls, roof and shadow into a cached neighborhood at a fixed viewing angle. Roads link new lots to older ones. At close zoom, the browser sharpens local contrasts and layers a repeating, map-anchored synthetic relief texture over land. This adds visual detail, not geographic measurements. Neither layer participates in picking, movement or income.

## Rebuild terrain

The checked-in WebP tiles are required runtime assets. Use Python 3.11+ with NumPy, Pillow (WebP), pyproj and rasterio. Extract `NE1_HR_LC_SR_W_DR.tif` from Natural Earth I with Shaded Relief and Water (public domain, https://naturalearth.s3.amazonaws.com/10m_raster/NE1_HR_LC_SR_W_DR.zip) and download NOAA NCEI ETOPO 2022 60 arc-second surface elevation (https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif, DOI 10.25921/fd45-gt74). Run `python scripts/build-night-atlas.py NE1_HR_LC_SR_W_DR.tif ETOPO_2022_v1_60s_N90W180_surface.tif NEW_DIRECTORY`. The builder verifies the input digests before reprojection. Review and replace the contents of `assets/terrain/atlas` together. The original base maps remain the fallback while details load or are unavailable. Physical detail is decorative; selection and movement use province geometry.

Run `bash scripts/run-isolated-tests.sh` to test with a disposable server, port, log and save file. For a visual check, join Sweden in a disposable game, select Stockholm, compare the city count against Malmö, and zoom in to inspect the shore clipping.
