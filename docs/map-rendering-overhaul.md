# Map rendering overhaul — audit and progress

## Scope and baseline

This work starts from `dev` at `f7754ed9bc5344c3a9f2a1384e9467a1871c4892` (2026-12-30). The implementation branch is `feature/map-rendering-overhaul`. The pre-existing staged/untracked work in `/workspace/QwenRisk9` is intentionally out of scope and remains untouched.

The current production page served by `server.js` is the repository-root `index.html`; `public/index.html` is a separate older page. The root page has a single 2D canvas renderer. Its 800×450 logical map is transformed through a camera and projected EPSG:8857 province geometry. Static terrain is composed from world/LC100 images and optional detail tiles; political colour is painted to an offscreen canvas and composited separately. Province paths are culled against the viewport, and a padded terrain bitmap is reused during camera drags. Cities, names, water, borders, passages and units are drawn as additional passes on the same canvas. This is already a layered/cached canvas renderer, but it is not a WebGL/Pixi renderer or a set of independently scheduled GPU layers.

Observed implementation facts (not quality claims):

- `index.html` owns the camera, frame scheduling, terrain cache, political pass and gameplay overlays; `public/js/` supplies geometry, camera, terrain, identity, water, city and unit helpers.
- The CP00 baseline used `INITIAL_MAP_SCALE = 1.3`. The task branch now uses 1.95 for default/reset, nominally 1.5× the baseline; country selection separately focuses the camera at city/country-specific scales.
- The terrain cache now keys its static bitmap by relief visibility and province terrain, not ownership or population. Political fills, borders, routes and sea-zone emphasis are repainted in a separate live pass; city/unit rendering remains in the existing later passes.
- `assets/provinces-8857.json` supplies 4,697 map features on this baseline. Tracked terrain includes 5,337 files: atlas 512, LC100 4,080, close relief 512, biome study 96, terrain tiles 129, plus metadata and supporting images/data.

## CP00 baseline measurement

Measured on the isolated `dev`-based branch with a real browser at a 1440×900 viewport, DPR 1, using the existing disposable server on port 3218 and a scratch save. The spectator map loaded; no game player was registered and no production server/save was touched.

| Observation | Result | Limits |
|---|---:|---|
| Canvas backing size after responsive resize | 1600×900 | Canvas CSS bounds were x=-80, width=1600 at a 1440px viewport; horizontal overflow is present in this setup and needs follow-up. |
| Resources recorded by the browser Performance API | 116 requests; 35,570,259 encoded bytes total; 75,489,205 decoded bytes total | Whole page assets, not only map art; browser-cache/network transfer, compression and server timing are not isolated. |
| Failed resource responses | 0 | This browser session only. |
| Browser animation-frame cadence during 90 synthetic pointer-move events (25ms spacing) plus idle, five-second sample | 302 samples; median 16.7ms; p95 16.7ms; min 16.5ms; max 16.8ms | Measures `requestAnimationFrame` cadence, not GPU utilization or renderer-only frame cost. The drag stayed within the padded terrain cache, so it is not a worst-case exposed-edge repaint benchmark. |
| GPU utilization / browser memory | Not measured | Browser harness did not expose reliable per-tab GPU or memory telemetry. |

The frame sample is a limited baseline, not proof of sustained 60 FPS for every zoom, device, viewport, or dense-unit workload. CP08 must repeat an explicit reproducible benchmark for cold load, full-map view, far/medium/close zoom, cache-exhausting pan, and increasing visible unit counts. Report browser/hardware and capture frame-time distributions rather than treating idle RAF cadence as draw time.

## Initial architecture findings

1. **Keep the useful existing work.** The current renderer already has projected geometry, visible-province checks, zoom-dependent terrain imagery, bounded detail-tile caches, offscreen political paint, and a stable logical camera. The overhaul should replace or evolve only what measurements and visual tests justify; rebuilding those capabilities from scratch would add risk without evidence.
2. **Separate invalidation domains.** Terrain cache keys currently depend on owner and population state. Static geography, terrain, political fills, borders and dynamic gameplay overlays should have distinct state signatures and update paths.
3. **Measure before choosing a GPU API.** A 2D canvas may be GPU-composited by a browser, but its API does not provide an explicit GPU geometry/buffer architecture. Compare the existing path with a minimal WebGL2 candidate using the same projected geometry, view and interactions before selecting a dependency or replacing the renderer.
4. **Preserve map semantics.** Keep EPSG:8857 geometry, province IDs, holes/islands, selection transforms, country identity and existing gameplay interactions as explicit parity gates. No geographic detail should be fabricated where input data does not provide it.
5. **Validate layout and zoom separately.** The observed viewport/canvas width mismatch needs investigation. The desired larger-world presentation must not make full-world navigation, controls, labels or hit-testing unusable.

## Added visual-size requirement

The user additionally requested that the world feel approximately 50% bigger than it did at baseline. The baseline `INITIAL_MAP_SCALE = 1.3` is now 1.95 on the task branch, nominally 1.5× before responsive fitting. Preserve a reachable full-world zoom-out, centered reset behavior, anchored pointer zoom and correct province selection. Validate the ratio from comparable screenshots at the same viewport; do not achieve the target by enlarging the canvas outside the viewport or hiding controls.

## Checkpoint log

| Checkpoint | Status | Commit | Verification / notes |
|---|---|---|---|
| CP00 | Complete | `d7254a363549219fa4838f8d8e4c0313222d4092` | Architecture audit and limited browser baseline recorded. After linking the already-installed `dev` dependencies into the isolated worktree, all 104 suites / 639 tests passed; `eslint src/map/country-world.js` passed. The first test attempt was invalidated by the missing worktree dependency path and was rerun successfully. Browser interaction and frame-cadence observations are documented with scope limits. |
| CP01 | Complete | `2af38b22e34e3ce353e04ef11bee029ffdff37ce` | Added the authoritative architecture/visual direction, including the tentative WebGL2+Canvas2D layer design, explicit CP02 comparison gate, render graph, geometry and asset rules, LOD, resource policy, and acceptance criteria. The user’s “about 50% bigger” request is explicitly scoped as a 1.5× default/reset camera scale (nominal 1.95 vs baseline 1.3), with full-world zoom-out retained; this changes presentation, not province count or geography. `git diff --check` passed and all linked project references exist. Docs-only checkpoint; the 639-test suite was last run at CP00 and was not rerun here. |
| CP02 | Complete — functional foundation; target-GPU performance remains a CP08 gate | `9cd83bb` | Added a standalone WebGL2 renderer/camera controller and synthetic lab without changing the live game renderer. Nine unit tests cover geometry upload/validation, camera reset/pan/anchored zoom, resize, context restore and disposal. Browser checks at 1440×900 DPR 1 and 390×844 DPR 2 exercised pan, wheel zoom, reset and border-aware backing resize (mobile 370×208.125 CSS px → 740×416 backing px). A real `WEBGL_lose_context` loss/restore recovered and redrew cached geometry. Same-input comparison: 5,456 triangles; one-time Path2D build 36.8ms, WebGL buffer upload 3.6ms; 60 batches averaging 100 draws each measured Canvas2D/WebGL JS submission p50 0.002/0.002ms, p95 0.004/0.004ms, max 0.005/0.006ms at 1440×900. The browser exposed SwiftShader and no disjoint GPU timer query, so these CPU-only results do not establish a hardware GPU speedup; no such claim is made. Full isolated regression: 105 suites / 651 tests passed; `npm run lint`, explicit renderer ESLint and `node --check` passed. |
| CP03 | Complete — geometry/picking parity in the standalone lab; visual coast-edge differences are bounded | `7797f3a` | `public/map-renderer-geography-lab.html` compares a Canvas2D coast-rounded baseline with the raw WebGL2 mesh using the same EPSG:8857 bounds. `node scripts/audit-map-province-mesh.js` passed for all 4,697 features: 1,748,394 triangles, 6,553 polygon components, 8 holes, 40.0 MiB position buffer, and maximum component relative-area error 1.59e-14. All 448 distributed world samples matched inverse picking (88 land / 360 water, 88 distinct features); all 8 hole points and 1,051 MultiPolygon feature samples matched. At browser viewport 1440×810 / DPR 1 (696×392 logical canvas per panel), the composited land masks differed at 767 of 57,344 union pixels (1.34%); all 767 differing pixels lie within 2 pixels of a land-mask boundary, with zero interior mismatches. The remaining difference is consistent with the baseline's coast rounding/antialiasing versus raw polygon edges. Full isolated regression: 106 suites / 663 tests passed. |
| CP04–CP05 | Complete | `af0c8a3` | Added an independent terrain-texture/relief checkbox and separated static terrain bitmap painting from live political/border/route/sea-zone painting. The static key excludes ownership and population. `test/map-initialization.test.js` passes 51/51, including relief-toggle selection retention and cache reuse across ownership/population changes. Full suite passed 107 suites / 674 tests against a disposable server/save; `npm run lint` and `git diff --check` passed. Browser at 780×380 showed a visible relief-on/off difference at the same Gabon camera, kept map coloring independently changeable, and displayed the country palette with distinct neighboring hues/borders. |
| CP06 | In progress | — | Existing zoom-aware terrain levels, smooth world-tile fades, close relief and population-based city detail are retained. Browser checks at scales 1.95, 6.58 and 22.2 (plus a full-world scale-1 camera state; close view centered on Libreville) rendered without obvious blank tiles; existing `night-atlas` and `terrain-tiles` tests cover smooth level weights, tile feathering and parent fallback. Need repeat threshold-crossing and multi-region screenshot checks before closing CP06/CP09. |
| CP07 | Complete | `af0c8a3` | The 107-suite / 674-test regression includes map hit-testing, city/province selection, selection controls, unit selection/orders, movement-route rendering, recruitment and filter/display control coverage. A fresh disposable spectator browser session at 780×380 selected Libreville through the actual canvas click path; the city inspector opened, and city/province selection remained exclusive. No gameplay mutation was issued. |
| CP08–CP12 | Not started | — | Follow the supplied acceptance gates; do not mark complete without evidence. |

## Architectural direction (summary; see the CP01 design)

The 1600px canvas bounds observed at a 1440px viewport and the cache-exhausting pan case are explicit follow-up measurements for CP01/CP08. The CP00 sample remains a limited, repeatable browser observation; it is not a GPU, memory, or worst-case renderer benchmark.

- Maintain separate static geography/terrain and dynamic political/gameplay layers.
- Keep camera and hit testing in the existing logical coordinate space; DPR affects backing resolution only.
- Use spatial/viewport culling, cached static geometry and bounded asynchronous tile caches.
- Keep far, strategic and close zoom behavior coherent, with an explicit full-world view and the approximately 1.5× default/reset scale target.
- Select WebGL2, Canvas2D, or a hybrid only after same-input visual and performance measurements; avoid introducing a rendering framework without demonstrated need.
