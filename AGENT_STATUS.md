# dev-muse agent status — subdivide-countries.py

Historical work-in-progress note last updated 2026-12-27. The former `/workspace/FossRisk-worktrees/dev-muse` worktree is no longer active; this file is not current coordination status. Use `/workspace/FossRisk-agent-board.md` and `/workspace/FossRisk-agent-reports/` for current status.

## What I'm working on

Improving `scripts/subdivide-countries.py` (GADM level-2 → ~18–100 realistic
provinces per country, EPSG:8857) so provinces are connected, hole-free,
realistic, and built from real admin units. Current focus: **vertex-touching
MultiPolygons** — provinces whose parts touch only at a single point and
therefore render as disconnected.

## Where I am stuck / current finding

- ZWE/EST emit 8/6 MultiPolygons with 3/2 vertex-touch pieces (fix4 state).
- Traced the source: the merge main loop (line 362) unions an edge-adjacent
  pair, but `adj` contains phantom pairs where `shared_border > 1.0` only
  because a degenerate ≤1 m² sliver part of a host MultiPolygon's boundary
  overlaps the speck's boundary. The speck only point-touches the host's
  real part, so the union is a vertex-touching MultiPolygon.
  Initial `adj` build is clean; phantom entries appear after merges.
- Fixes already applied (uncommitted):
  1. `initial_candidates` remainder loop: don't absorb point-touching
     specks (distance fallback only).
  2. `merge_smallest` last-resort branch: never union pure point contact
     (requires distance > 0 or shared border > 0).
  Neither changed ZWE/EST output (the touch comes from the main loop).
- Fix in progress: post-union rejection in the main loop (and touching-merge
  fallback) — reject a trial union that *introduces* vertex-touching parts
  the inputs didn't already have; mark the pair failed and try the next
  neighbour.

## Verification so far

- ZWE fix3/fix4 and EST fix3/fix4: n=18, min/max sane, holes=0, but
  vertex-touch=3 (ZWE) / 2 (EST). Need to re-run after the main-loop guard.
- USA full run (`subdiv-pt4-usa`) completed OK (background proc_61788deca25e,
  exit 0) but was generated before these fixes.
- Server: dev-muse branch, port 3003 (per prior instructions). Not yet
  relaunched with the latest assets.

## What I'm waiting on

Nothing external. Next steps:
1. Land the main-loop vertex-touch guard; re-run ZWE + EST, confirm
   vertex-touch=0, then a full-country run.
2. Commit working versions between iterative improvements.
3. Answer pending user question: script is single-threaded Python
   (Shapely/GEOS); USA slowness is the county→province merge loop
   (thousands of level-2 units), not I/O. Parallelism not yet added.
