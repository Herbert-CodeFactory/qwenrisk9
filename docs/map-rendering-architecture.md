# World map rendering architecture

**Status:** CP02's standalone WebGL2 foundation and same-input CPU comparison are complete. The test browser used SwiftShader and exposed no GPU timer query, so target-hardware performance remains unproven; do not migrate the live map or claim a GPU speedup until CP08 validates the target-device gate. This document is authoritative for the overhaul; the progress log and measured evidence are in [`map-rendering-overhaul.md`](map-rendering-overhaul.md).

## Product and visual contract

The map is a strategic game surface, not a raster atlas with UI drawn over it. Every render path must keep geography recognizable while preserving clear ownership, boundaries, cities and unit interaction. Use the existing projected province identities and authoritative game state; presentation code never invents geography or changes game rules.

The user added a specific size target: the default/reset world should feel approximately **1.5× larger in screen-space scale** than the verified `dev` baseline, without enlarging the canvas outside the viewport. The baseline scale was 1.3; the task branch now uses 1.95 as the nominal target, subject to responsive fitting. Preserve an explicit full-world zoom-out, centered reset, pointer-anchored zoom, panning and accurate province picking. Evaluate the scale ratio at identical browser viewport sizes and show both default and full-world views.

## Architecture decision record

### Candidate selected for CP02: WebGL2 core plus a transparent Canvas2D overlay

Use one WebGL2 canvas for world terrain, political fills, province/international borders, water and relief. Stack a transparent Canvas2D canvas above it for text, city/building art, unit sprites, movement indicators, selection affordances and other screen-space details. Put pointer handlers on the overlay; convert client coordinates through the existing CSS-content-box, camera and inverse projected-fit transforms before hit testing. Both canvases share one logical camera and resize/DPR policy.

Use a small project-owned renderer facade (`MapRenderer`) with explicit layer interfaces, dirty flags and bounded resources; avoid a general-purpose game engine unless CP02 profiling shows the custom path is untenable. Keep pure geometry, palette, camera and data-preparation helpers independently testable in Node. Do not fetch runtime code or map imagery from a third-party CDN.

This is a candidate with a gate, not a claim that WebGL2 will automatically be faster. Browser GPU drivers, texture upload, geometry preparation and context loss can move work back to the CPU or introduce stalls. CP02 must demonstrate a working context, camera operations, lifecycle handling and a same-input comparison with the Canvas baseline. If the candidate cannot preserve geometry and interaction correctness or does not meet the target-device frame-time gate, revise the implementation rather than declaring a performance gain.

### Why not adopt PixiJS immediately

PixiJS provides a broader renderer/scene-graph/resource system and supports WebGL/WebGL2, WebGPU and Canvas2D renderer paths; its current guide labels WebGL stable/recommended and WebGPU and Canvas experimental. Adopting it would introduce a third-party renderer and scene model into a project that currently has no frontend rendering dependency and already has custom camera, path, terrain-tile and gameplay-overlay logic. The CP02 prototype should compare the cost of a raw WebGL2 layer facade with the cost of adapting Pixi before fixing this decision. WebGPU is not the baseline target for this overhaul.

### Geometry triangulation

Province fills require triangulated geometry for WebGL. Use a maintained triangulator only after validating its assumptions against this project's polygon corpus. Mapbox Earcut is a candidate because it accepts flat 2D rings and hole offsets, but its own documentation does not guarantee correct output for arbitrary invalid/self-intersecting geometry. Inputs therefore must be checked for valid outer rings, contained non-overlapping holes, expected orientation, and area deviation. Test multipolygons, enclaves, islands and holes. Never replace a failed triangulation with a guessed fan fill. The source geometry remains the authority, and hit-testing continues to use the verified polygon geometry.

## Render graph and responsibilities

The order below is explicit. Static geography and terrain are independent of owner, diplomacy and unit changes.

1. **Ocean foundation:** deep water colour and the existing elevation-derived shelf texture, with sea-zone selection as a separate overlay.
2. **Land base:** coastline/land mask and geographically grounded low-detail terrain. Keep source coverage limitations visible in data documentation; do not extend LC100 classes into its uncovered polar bands as if measured.
3. **Terrain and relief:** LC100 land-cover palette and ETOPO relief at LOD-selected resolution. Crossfade between levels in a common projected grid and use mipmaps or equivalent GPU filtering where appropriate.
4. **Political fill:** an independently updateable ownership/diplomatic colour layer, driven by game state and a bounded palette lookup. It must not change source province geometry or require terrain texture regeneration.
5. **Borders:** shared province edges and country borders in independent passes. International boundaries have a stronger/different treatment from internal province lines. Use screen-space stroke expansion or triangle ribbons where native GL line widths are inconsistent; preserve holes and islands.
6. **Geographical detail:** waterways and coast treatment from sourced assets, not inferred from relief imagery.
7. **Strategic objects:** separate overlay records for cities/buildings, units, routes, selection and labels. Their visibility and symbol sizing are zoom-aware; they never mutate the terrain layer.
8. **Interface:** HTML controls and information panels remain outside the render graph.

Each layer declares: source data, dependencies, visibility range, update trigger, cache/resource owner and invalidation inputs. A game revision that changes a unit position must not rebuild static land or relief. A captured province updates its political fill and applicable international border only.

## Geometry and state flow

`assets/provinces-8857.json` is the current map geometry source and uses the project's verified Equal Earth projected coordinate system (EPSG:8857). Keep stable province IDs and the existing input geometry as the source for picking. Prepare render geometry in a reproducible offline/runtime-preparation step, but do not modify game-state geometry or adjacency. Preserve MultiPolygon parts and interior rings.

Build a static mesh with projected positions and stable province identifiers. Store per-province index ranges and bounds for culling. Keep dynamic ownership/color data separate from static position/index buffers; changes update only affected province ranges or a compact lookup structure. Validate the complete country/province coverage and compare triangle-covered area to source polygons within explicit tolerances. Geometry simplification is permitted only for a separately identified far-zoom mesh with topology/coverage tests; medium/close interaction uses the authoritative source geometry.

The map API and saved game remain the source of dynamic owner, diplomatic, city and unit state. The renderer consumes immutable snapshots and reports user intent (pick/selection/order target) to existing game logic. It does not own authoritative state.

## Camera, resize and visual scale

Keep one logical camera transform and the established inverse transform for hit-testing. Resize both canvases from the same CSS content box. Set backing resolution using a documented DPR cap, and convert pointer input using actual `getBoundingClientRect()` dimensions. A resize must preserve the world point at the camera center and redraw both layers.

Fix the CP00-observed case where a 1440px browser viewport produced a 1600px CSS canvas starting at x=-80 before increasing the requested zoom. The target is a viewport-contained canvas with correctly scaled map content, not a stretched layout. Default/reset camera uses the measured ~1.5× world scale target; full-world mode must remain reachable through a control and zoom gesture. Keep country focus behavior distinct from default/reset behavior.

## LOD and asset pipeline

Use discrete source levels with smooth visual transitions and hysteresis around load/swap thresholds to avoid popping. Select detail from projected world-pixel size, camera zoom and DPR—not hard-coded browser CSS zoom alone.

- **Far / geopolitical:** world/strategic terrain, simplified boundary mesh, prominent political fills and international borders, low label density, only major strategic objects.
- **Medium / strategic:** primary gameplay view; province boundaries, balanced land-cover/relief and ownership, city/infrastructure markers, units and paths.
- **Close / operational:** regional/close relief and local sourced features, detailed city/building art, infrastructure and individual unit marks.

Retain current reproducible LC100/ETOPO/Natural Earth generation inputs where they pass audits. Document source version, license/attribution, projection, processing parameters, hashes and output dimensions. Keep high-resolution assets tiled; select visible coverage plus a small preload margin, upload asynchronously where possible, and use an LRU with a strict decoded/GPU memory budget. Keep coarse fallback visible while detail is loading. Do not regenerate or replace geography in-place without building to a new directory and running the asset audit.

## Resource and update policy

- Keep static mesh buffers, terrain textures and static layer framebuffers reusable; update them only on their declared inputs.
- Cull geometry and tiles against the inverse-transformed viewport before submission.
- Batch compatible geometry and sprites; avoid per-province draw calls when a single buffer/color lookup can represent them.
- Do not call `getImageData` or re-upload unchanged static pixels in the ordinary frame path.
- Track CPU preparation, uploads, visible vertices/tiles, cache hits/misses, frame intervals, draw-call counts and decoded/GPU cache bytes in a development-only profiler.
- Handle WebGL context loss/restoration by recreating owned resources from source manifests and CPU-side data. Dispose old textures, buffers, framebuffers and event listeners when replaced.
- Keep a deterministic Canvas2D comparison path only for the CP02/CP03 experiment; CP10 decides whether any runtime fallback is still warranted. Do not silently leave two production renderers indefinitely.

## Acceptance gates

- **CP02:** WebGL2 context renders a test world layer; panning/zooming, DPR resize and context-loss recovery work. Geometry/data tests run; no game interaction is changed yet.
- **CP03:** full-world land, province geometry and coastlines align to source EPSG:8857 bounds. Test islands, holes, enclaves, antimeridian/world edges, and inverse hit tests against current Canvas behavior.
- **CP04–05:** terrain/relief and political/border layers can be toggled and updated independently. Ownership-only updates do not rebuild terrain resources. Country borders remain distinct across terrain palettes.
- **CP06:** continuous far/medium/close transitions preserve readability and avoid significant tile/mesh popping. Test full world and representative regional/city views.
- **CP07:** existing province selection, panel, city, unit, recruitment, movement, route and filters remain functional in an isolated fresh state.
- **CP08:** compare with CP00 under repeatable cold-load, pan, zoom and object-count workloads on the same browser/device. Report median/p95/p99 frame times, long frames, startup, asset bytes, CPU, browser memory if exposed, GPU if exposed, and cache footprint. Do not infer GPU use from WebGL context existence.
- **CP09:** compare far/medium/close screenshots for Scandinavia, central Europe, Sahara, Amazon, central Africa, Himalayas, East/Southeast Asia and coasts/cities, including the ~1.5× default scale.
- **CP10–12:** remove unused code only after parity; test fresh-game flow, document final implementation, then integrate only the verified branch into `dev`.

## References

- MDN, [WebGL2RenderingContext](https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext) — WebGL2 canvas context and API.
- PixiJS, [Rendering](https://pixijs.com/guides/components/renderers/) — alternative renderer capabilities and current guidance.
- Mapbox, [Earcut](https://github.com/mapbox/earcut) — triangulation API, hole offsets and input-validity limitations.
- Project terrain provenance and reproduction: [`references/world-atlas.md`](../references/world-atlas.md), [`references/biome-study.md`](../references/biome-study.md), [`references/night-atlas.md`](../references/night-atlas.md).
