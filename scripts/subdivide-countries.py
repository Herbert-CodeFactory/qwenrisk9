#!/usr/bin/env python3
"""Subdivide every playable country's city-district provinces.

Playable countries originally received nine Voronoi city-district provinces
each, so a nation had exactly as many provinces as cities and large
countries were nine enormous cells. This script gives every playable
country more provinces than cities: a target count scaled by area
(about one province per 25,000 km2, clamped to 18..100).

Each country is subdivided as a whole -- its input provinces are
dissolved first, so the old Voronoi skeleton never survives as an
internal border. Split lines follow real-world administrative borders:
GADM 4.1 level-2 units (rayons, counties, powiats, municipalities) are
the preferred base, falling back to Natural Earth 10m admin-1
states/provinces. When a country holds more real divisions than its
target, divisions are merged along their longest shared borders (never
into a union that would enclose a third piece, which would leave a
hole) so every new province is a union of real units. Oversized pieces
are split only into directional quadrants -- north/south by an
equal-area latitude cut, then east/west by an equal-area longitude cut
(N/E/W/S), falling back to a single equal-area cut along the longer
axis. Cuts prefer a boundary-following path through the piece's own
vertices (path_cut) over a straight half-plane, so new borders bend at
real corners instead of slicing rectangles across the piece. No
Voronoi or arbitrary bands: every subdivision is a real region or a
compass quadrant of one. Each city anchor then claims a distinct
piece, which keeps the original province id, city and anchor; sibling
pieces get letter suffixes (e.g. FRA_1a) and a null city. Country
unions, tilings and external borders are preserved exactly; all
neighbor lists are recomputed from the final geometries with the same
rule as build-city-provinces.py. NPC-only countries (single provinces,
no cities) are passed through unchanged.

Usage: python3 scripts/subdivide-countries.py [assets_dir] [output_dir]
Reads provinces-8857.json, city-districts.json and
ne_10m_admin_1_playable.geojson from assets_dir, plus optional
gadm41/gadm41_<ISO>_2.json level-2 units (downloaded from
geodata.ucdavis.edu/gadm/gadm4.1/json/); writes provinces-8857.json
and city-districts.json into a fresh output_dir. SUBDIVIDE_ONLY=BLR,UKR
restricts the run to a few countries for iteration.
"""
import concurrent.futures
import heapq
import json
import math
import os
import sys
import time
from pathlib import Path

from pyproj import Transformer
from shapely.errors import GEOSException
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, shape
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]
TARGET_PIECE_KM2 = 25_000.0
MIN_TOTAL = 18          # two pieces per city province, for every nation
MAX_TOTAL = 100         # +91 over the original nine for the largest nations
MIN_PIECE_KM2 = 200.0
MIN_PIECE_FRACTION = 0.005  # of the parent province area
TO_8857 = Transformer.from_crs('EPSG:4326', 'EPSG:8857', always_xy=True)
TO_LONLAT = Transformer.from_crs('EPSG:8857', 'EPSG:4326', always_xy=True)


def load(name, base):
    return json.loads((Path(base) / name).read_text())


def letters(n):
    """0 -> 'a', 25 -> 'z', 26 -> 'aa', ..."""
    out = ''
    n += 1
    while n:
        n, rem = divmod(n - 1, 26)
        out = chr(97 + rem) + out
    return out


def _drop_degenerate(geom):
    """Remove parts with area <= 1 m2: degenerate out-and-back slivers.

    Such parts are valid per OGC, but their long rings act as barriers in
    GEOS union and can 'close' gaps between unrelated polygons, fabricating
    area on another landmass. They must never survive. (1 m2 is below every
    tolerance used elsewhere, including _fill_gaps' gap threshold.)
    """
    if geom.is_empty or geom.geom_type == 'Polygon':
        return geom if geom.geom_type == 'Polygon' and geom.area > 1.0 else Polygon()
    if geom.geom_type == 'MultiPolygon':
        parts = [p for p in geom.geoms if p.geom_type == 'Polygon' and p.area > 1.0]
        if not parts:
            return Polygon()
        return parts[0] if len(parts) == 1 else unary_union(parts)
    return Polygon()


def clean(geom):
    if geom.is_empty:
        return geom
    if geom.is_valid:  # buffer(0) re-nodes every ring; skip when valid
        return _drop_degenerate(geom)
    geom = geom.buffer(0)
    out = _drop_degenerate(geom)
    # A union inside _drop_degenerate can mint fresh degenerate parts; re-run.
    for _ in range(3):
        if out.geom_type != 'MultiPolygon':
            break
        if all(p.area > 1.0 for p in out.geoms):
            break
        out = _drop_degenerate(out)
    return out


def largest_part(geom):
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    return max(parts, key=lambda p: p.area)


def interior_point(geom):
    """A point safely inside the geometry, nudged off any boundary."""
    part = largest_part(geom)
    pt = part.representative_point()
    if geom.covers(pt) and geom.boundary.distance(pt) > 1e-6:
        return pt
    scale = min(10.0, 0.001 * (part.area ** 0.5))  # metres, shrunk inward
    while scale > 1e-7:
        shrunk = part.buffer(-scale)
        if shrunk.geom_type in ('Polygon', 'MultiPolygon') and not shrunk.is_empty:
            cand = largest_part(shrunk).representative_point()
            if geom.covers(cand):
                return cand
        scale /= 2
    return pt


def shared_border(a, b):
    # Boundary intersections can return None, and .boundary itself is
    # None for non-polygon geometries (GeometryCollections from
    # difference); treat any of that as no shared border.
    if a.geom_type not in ('Polygon', 'MultiPolygon') \
            or b.geom_type not in ('Polygon', 'MultiPolygon'):
        return 0.0
    if a.is_empty or b.is_empty or not a.is_valid or not b.is_valid:
        return 0.0
    ba, bb = a.boundary, b.boundary
    if ba is None or bb is None:
        return 0.0
    inter = ba.intersection(bb)
    return inter.length if inter is not None else 0.0


def _large_hits(geom, components):
    """Indices of >=10,000 km2 components `geom` occupies.

    GEOS overlay can return a degenerate LineString (area 0) for a
    valid polygon strictly inside a component when the two share
    collinear boundary stretches, so intersection area alone is not
    reliable. A part whose representative point lies in a component
    counts as occupying it even when the overlay degenerates.
    """
    hits = set()
    for i, comp in enumerate(components or []):
        if comp.area < 1e10:
            continue
        if geom.intersection(comp).area > 1.0:
            hits.add(i)
        else:
            for part in _parts(geom):
                if comp.covers(part.representative_point()):
                    hits.add(i)
                    break
    return hits


def _macro_label(geom, components):
    """Index of the >=10,000 km2 country component containing `geom`,
    or -1 for pieces on smaller islands. Merges may not join two
    different large landmasses: that is how a province came to straddle
    the Strait of Messina (Sicily + Calabria toe), bypassing the
    passage blockade. Small islands are free to merge anywhere."""
    best, best_area = -1, 1.0
    for i, comp in enumerate(components or []):
        if comp.area >= 1e10:
            a = geom.intersection(comp).area
            if a > best_area:
                best, best_area = i, a
    if best >= 0:
        return best
    # Degenerate-overlay fallback: label by the largest part's
    # representative point instead of reporting -1 (which would let
    # the piece merge with any landmass).
    for part in sorted(_parts(geom), key=lambda p: -p.area):
        for i, comp in enumerate(components or []):
            if comp.area >= 1e10 and comp.covers(part.representative_point()):
                return i
    return -1


def _macro_compatible(a, b):
    return a < 0 or b < 0 or a == b


def _fill_tiny_holes(geom, max_hole_area=1e4):
    """Return `geom` with negligible interior rings filled, else None.

    Rounding/cleaning can leave a zero-area sliver ring in a union of
    two neighbours. Rejecting such unions deadlocks the merge for
    pieces whose only neighbour produces one. A hole at most
    0.01 km2 encloses no real land, so fill it; larger holes need
    _absorb_enclosed instead.
    """
    parts = _parts(geom)
    if not any(part.interiors for part in parts):
        return geom
    filled = []
    for part in parts:
        if not part.interiors:
            filled.append(part)
            continue
        if any(Polygon(ring).area > max_hole_area for ring in part.interiors):
            return None
        filled.append(Polygon(part.exterior))
    return filled[0] if len(filled) == 1 else MultiPolygon(filled)


def _absorb_enclosed(trial, alive, geoms, consumed, macro, pair_ok):
    """Absorb pieces enclosed by `trial`'s hole rings until hole-free.

    Returns (geom, consumed_set) or None. Merging two neighbours that
    ring a third piece is not fatal -- absorbing the enclosed piece
    into the same union keeps one connected Polygon, whereas the old
    hole-free rejection deadlocked late in a merge (every neighbour
    encloses someone) and pushed the merge into a disjoint fallback
    that chained distant fragments into MultiPolygons. Caps keep the
    absorption local: at most 4 enclosed pieces, combined area at most
    3x the running union, the whole resulting union must lie on at
    most one large landmass, and pair_ok must hold for every pair
    involving a newly absorbed piece.
    """
    seen = set()
    while any(part.interiors for part in _parts(trial)):
        enclosed = []
        for part in _parts(trial):
            for ring in part.interiors:
                hole = Polygon(ring)
                hb = hole.bounds
                for j in alive:
                    if j in consumed or j in seen:
                        continue
                    g = geoms[j]
                    if g.area >= hole.area:
                        continue
                    if (g.bounds[2] < hb[0] or g.bounds[0] > hb[2]
                            or g.bounds[3] < hb[1] or g.bounds[1] > hb[3]):
                        continue
                    if hole.covers(g.centroid) or hole.intersection(g).area > 0.5 * g.area:
                        enclosed.append(j)
        enclosed = sorted(set(enclosed))
        if not enclosed:
            return None
        seen.update(enclosed)
        if len(seen) > 4:
            return None
        if sum(geoms[j].area for j in seen) > 3.0 * trial.area:
            return None
        batch = set(consumed) | set(enclosed)
        # All pieces in the resulting union must share at most one
        # large landmass. Checking each enclosed piece only against
        # the seeds is not enough: two enclosed pieces on different
        # large landmasses are each compatible with a -1 (small
        # island) seed, but absorbing both spans two landmasses.
        if macro and len({macro[i] for i in batch if macro.get(i, -1) >= 0}) > 1:
            return None
        for a in enclosed:
            for b in batch:
                if a != b and pair_ok is not None \
                        and not pair_ok(geoms[a], geoms[b]):
                    return None
        consumed = batch
        before = _has_vertex_touch(trial) or any(
            _has_vertex_touch(geoms[j]) for j in enclosed)
        trial = clean(unary_union([trial] + [geoms[j] for j in enclosed]))
        if _has_vertex_touch(trial) and not before:
            return None
    return trial, consumed


def merge_smallest(pieces, target, smallest_ok=None, components=None, pair_ok=None):
    """Merge smallest pieces into their longest-shared-border sibling.

    Adjacency-cached: after each merge only the merged piece's former
    neighbors are re-measured, so reducing thousands of level-2 units
    (e.g. US counties) to a handful of provinces stays fast. Neighbors
    are tried by longest shared border, but a union that would enclose
    a third piece (a donut hole) is rejected for the next neighbor:
    merging into a wrapping neighbour is the main hole source.
    smallest_ok, when given, restricts which pieces may be the merge
    source (e.g. never a city piece).
    """
    if smallest_ok is None:
        smallest_ok = lambda p: True
    geoms = {i: p for i, p in enumerate(pieces)}
    macro = {i: _macro_label(p, components) for i, p in geoms.items()} \
        if components else {}
    alive = set(geoms)
    adj = {i: {} for i in geoms}  # idx -> {neighbor idx: shared length}
    tree = STRtree([geoms[i] for i in geoms])
    codes = sorted(geoms)
    for i in codes:
        for hit in tree.query(geoms[i].buffer(0.01), predicate='intersects'):
            j = codes[hit]
            if j <= i:
                continue
            length = shared_border(geoms[i], geoms[j])
            if length > 1.0:
                adj[i][j] = length
                adj[j][i] = length
    next_idx = len(geoms)
    failed_pairs = set()  # (source, cand) unions already tried and rejected
    while len(alive) > target:
        # Smallest first. A neighbour union that would enclose a
        # third piece is not rejected outright: the enclosed pieces
        # are absorbed into the same union, keeping one connected
        # Polygon. Only when no alive piece has a mergeable neighbour
        # do isolated (degree-0) pieces join a disjoint one.
        merged = consume = None
        for source in sorted((i for i in alive if smallest_ok(geoms[i])),
                             key=lambda i: geoms[i].area):
            if not adj.get(source):
                # Degree-0 piece (island / separated fragment): absorb it
                # into its nearest compatible piece now, under the same
                # smallest-first discipline, instead of skipping it for
                # every iteration and letting it survive to the target
                # count as a micro-piece while edge-adjacent pieces feed
                # giants. A hairline separation is not water: clean()
                # snaps near-touching parts into a vertex-touching
                # MultiPolygon, so the union itself is checked.
                ordered = sorted(
                    (geoms[source].distance(geoms[c]), c) for c in alive
                    if c != source and (source, c) not in failed_pairs
                    and (not macro
                         or _macro_compatible(macro[source], macro[c]))
                    and (pair_ok is None
                         or pair_ok(geoms[source], geoms[c]))
                    and geoms[source].distance(geoms[c]) > 0.0)
                for _, cand in ordered:
                    trial = clean(unary_union([geoms[source], geoms[cand]]))
                    if _has_vertex_touch(trial) and not (
                            _has_vertex_touch(geoms[source])
                            or _has_vertex_touch(geoms[cand])):
                        failed_pairs.add((source, cand))
                        continue
                    merged, consume = trial, {source, cand}
                    break
                if merged is not None:
                    break
                failed_pairs.add((source, -1))
                continue
            for cand in sorted(adj.get(source, {}),
                               key=lambda j: (adj[source][j], geoms[j].area),
                               reverse=True):
                if (source, cand) in failed_pairs:
                    continue
                if macro and not _macro_compatible(macro[source], macro[cand]):
                    continue
                if pair_ok is not None and not pair_ok(geoms[source], geoms[cand]):
                    continue
                trial = clean(unary_union([geoms[source], geoms[cand]]))
                # Adjacency can be phantom: a degenerate sliver part of a
                # host can inflate shared_border while the real parts
                # only point-touch. Reject unions that introduce a
                # vertex touch the inputs didn't already have.
                if _has_vertex_touch(trial) and not (
                        _has_vertex_touch(geoms[source])
                        or _has_vertex_touch(geoms[cand])):
                    # Phantom adjacency (sliver-inflated border): drop
                    # the entry so a source left with no real neighbours
                    # falls through to the degree-0 disjoint handling
                    # instead of stranding at the target count.
                    failed_pairs.add((source, cand))
                    adj.get(source, {}).pop(cand, None)
                    adj.get(cand, {}).pop(source, None)
                    continue
                if not any(part.interiors for part in _parts(trial)):
                    merged, consume = trial, {source, cand}
                    break
                # A zero-area sliver ring from rounding is not a real
                # hole: fill it and take the union instead of
                # deadlocking on the pair.
                filled = _fill_tiny_holes(trial)
                if filled is not None:
                    merged, consume = filled, {source, cand}
                    break
                # A union that rings a third piece can still merge:
                # absorb the enclosed pieces into the same union so
                # the result stays one connected Polygon.
                absorbed = _absorb_enclosed(trial, alive, geoms,
                                            {source, cand}, macro, pair_ok)
                if absorbed is not None:
                    merged, consume = absorbed
                    break
                failed_pairs.add((source, cand))
            if merged is not None:
                break
        if merged is None:  # no hole-free neighbour anywhere
            # Disjoint merges are reserved for truly isolated pieces
            # (degree 0 -- offshore islands with no land neighbour).
            # Merging a mainland piece into a distant one just to hit
            # the count is what shredded provinces into MultiPolygons.
            for source in sorted((i for i in alive if smallest_ok(geoms[i])),
                                 key=lambda i: geoms[i].area):
                # Disjoint joins only for isolated pieces (degree 0).
                # A piece with land neighbours that all ring a third
                # piece falls through to the touching merge below.
                if not adj.get(source):
                    disjoint = [j for j in alive if j != source
                                and geoms[source].distance(geoms[j]) > 0.0
                                and (not macro
                                     or _macro_compatible(macro[source], macro[j]))
                                and (pair_ok is None
                                     or pair_ok(geoms[source], geoms[j]))]
                    if disjoint:
                        for best in sorted(disjoint,
                                           key=lambda j: geoms[source].distance(geoms[j])):
                            trial = clean(unary_union([geoms[source], geoms[best]]))
                            if _has_vertex_touch(trial) and not (
                                    _has_vertex_touch(geoms[source])
                                    or _has_vertex_touch(geoms[best])):
                                continue
                            merged = trial
                            consume = {source, best}
                            break
                        if merged is not None:
                            break
        if merged is None:  # no isolated piece to absorb
            # Merge the smallest source into its longest-shared-border
            # compatible neighbour, accepting a donut that repair_holes
            # fixes downstream. Picking by distance instead prefers
            # point-touching giants (distance 0) and chains pieces into
            # point-touching MultiPolygons.
            for source in sorted((i for i in alive if smallest_ok(geoms[i])),
                                 key=lambda i: geoms[i].area):
                cand = [j for j in adj.get(source, {})
                        if (not macro
                            or _macro_compatible(macro[source], macro[j]))
                        and (pair_ok is None
                             or pair_ok(geoms[source], geoms[j]))]
                if cand:
                    for best in sorted(cand, key=lambda j: adj[source][j],
                                       reverse=True):
                        trial = clean(unary_union([geoms[source],
                                                   geoms[best]]))
                        if _has_vertex_touch(trial) and not (
                                _has_vertex_touch(geoms[source])
                                or _has_vertex_touch(geoms[best])):
                            adj.get(source, {}).pop(best, None)
                            adj.get(best, {}).pop(source, None)
                            continue
                        merged, consume = trial, {source, best}
                        break
                    if merged is not None:
                        break
        if merged is None:  # no edge-adjacent compatible neighbour
            # Last resort: merge the nearest compatible piece even
            # though the union may enclose a third piece --
            # repair_holes fixes donuts downstream. Only stop when
            # every other piece is a different large landmass.
            for source in sorted((i for i in alive if smallest_ok(geoms[i])),
                                 key=lambda i: geoms[i].area):
                compatible = [j for j in alive if j != source
                              and (not macro
                                   or _macro_compatible(macro[source], macro[j]))
                              and (pair_ok is None
                                   or pair_ok(geoms[source], geoms[j]))
                              # Never pure point contact: a zero-distance,
                              # zero-border union makes a vertex-touching
                              # MultiPolygon. Edge-sharing (any border
                              # length) and strictly separated pairs are
                              # both safe to union.
                              and (geoms[source].distance(geoms[j]) > 0.0
                                   or shared_border(geoms[source],
                                                    geoms[j]) > 0.0)]
                if compatible:
                    for best in sorted(compatible,
                                       key=lambda j: geoms[source].distance(geoms[j])):
                        trial = clean(unary_union([geoms[source], geoms[best]]))
                        if _has_vertex_touch(trial) and not (
                                _has_vertex_touch(geoms[source])
                                or _has_vertex_touch(geoms[best])):
                            continue
                        merged, consume = trial, {source, best}
                        break
                    if merged is not None:
                        break
            if merged is None:
                break  # no legal merge remains anywhere
        assert merged is not None and consume is not None
        touched = set()
        for idx in consume:
            touched.update(adj.get(idx, {}))
        touched -= set(consume)
        for idx in consume:
            alive.discard(idx)
            adj.pop(idx, None)
        failed_pairs = {pair for pair in failed_pairs
                        if not (set(pair) & consume)}
        geoms[next_idx] = merged
        if macro:
            macro[next_idx] = next((macro[i] for i in consume
                                    if macro[i] >= 0), -1)
        adj[next_idx] = {}
        for j in touched:
            length = shared_border(merged, geoms[j])
            if length > 1.0:
                adj[next_idx][j] = length
                adj[j][next_idx] = length
            for idx in consume:
                adj[j].pop(idx, None)
        alive.add(next_idx)
        next_idx += 1
    return [geoms[i] for i in alive]


def _parts(geom):
    return list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]


def _has_vertex_touch(geom):
    """True if any two parts of a MultiPolygon touch only at a point
    (distance 0, no shared border). Such parts render as disconnected
    provinces. A sliver part in a host can make `shared_border` report
    a phantom edge, so adjacency alone cannot rule this out."""
    if geom.geom_type != 'MultiPolygon':
        return False
    parts = list(geom.geoms)
    return any(parts[i].distance(parts[j]) <= 1e-9
               and parts[i].intersection(parts[j]).length == 0.0
               for i in range(len(parts))
               for j in range(i + 1, len(parts)))


def strip_holes(geom):
    """Same area except interior rings dropped (fills every hole)."""
    out = [Polygon(p.exterior) for p in _parts(geom)]
    return clean(unary_union(out)) if len(out) > 1 else clean(out[0])


def _hole_encloses_land(pieces, bound, components=None):
    """True if any piece hole covers land inside the country bound.

    Holes lying entirely outside the bound are enclave topology
    inherited from the input parents and are allowed through. When
    `components` is given, a ring around land on a *different* large
    landmass is also allowed: that is legitimate ring-around-an-island
    topology, and absorbing it would span the piece across landmasses.
    """
    for p in pieces:
        for part in _parts(p):
            for ring in part.interiors:
                land = Polygon(ring).intersection(bound)
                if land.area <= 1.0:
                    continue
                if components:
                    if _macro_label(p, components) != _macro_label(land, components):
                        continue
                return True
    return False


def repair_holes(pieces, target, bound=None, anchor_pts=None, components=None):
    """Return pieces tiling the same union, count == target, with no
    hole enclosing country land.

    Holes come from GADM unit holes surviving candidate clipping and
    from merges wrapping around a neighbour. One interior ring is
    handled per iteration, with exactly one mutation, then the loop
    restarts from a fresh index tree -- no stale indices, and every
    branch either removes a hole, transfers area across a ring, or
    marks the piece accepted, so it terminates:

    * A neighbour mostly inside the ring is absorbed into the holed
      piece (count restored at the end by splitting the largest
      piece). If both sides bear city anchors, the holed piece is
      split instead and the split-off half is given to the enclosed
      piece -- unwinding the donut without merging the anchors.
    * A neighbour merely occupying part of the ring has only its
      inside-the-ring part reassigned to the holed piece, provided
      cutting it out does not punch a hole in the neighbour. If the
      cut would hole the neighbour, that neighbour is absorbed whole
      (same anchor-unwind exception).
    * An empty gap inside the country is filled in place, clipped
      to `bound`.

    A hole lying entirely outside `bound` encloses a foreign enclave
    cut out of the country union by candidate clipping. Micro-holes
    (< 1 km2 total) are filled in place; large ones are faithful
    enclave topology and are left as-is.
    """
    pieces = list(pieces)
    accepted = set()  # id()s of pieces whose holes are all outside bound

    def anchored(g):
        return anchor_pts is not None and any(g.covers(pt) for _, pt in anchor_pts)

    def compatible(a, b):
        """Merges may not join two different large landmasses."""
        return (not components
                or _macro_compatible(_macro_label(a, components),
                                     _macro_label(b, components)))

    def absorb(i, others):
        """Merge pieces[others] into pieces[i]; False if degenerate
        or if it would unite two anchored pieces."""
        if anchor_pts and anchored(pieces[i]) and any(
                anchored(pieces[j]) for j in others):
            return False
        merged = clean(unary_union([pieces[i], *(pieces[j] for j in others)]))
        if merged.is_empty or merged.area <= 0:
            return False
        if _has_vertex_touch(merged) and not (
                _has_vertex_touch(pieces[i])
                or any(_has_vertex_touch(pieces[j]) for j in others)):
            return False
        pieces[i] = merged
        for j in sorted(others, reverse=True):
            del pieces[j]
        return True

    def unwind(i, j):
        """Split holed piece i; give the second half to piece j.

        If j is anchored, give it the half that does not carry i's
        anchor, so the unwind never unites two anchors."""
        extra = split_two(pieces[i])
        if len(extra) != 2:
            return False
        if anchor_pts and anchored(pieces[j]) and any(
                extra[1].covers(pt) for _, pt in anchor_pts):
            extra[0], extra[1] = extra[1], extra[0]
        grown = clean(unary_union([pieces[j], extra[1]]))
        if grown.is_empty or grown.area <= 0:
            return False
        if _has_vertex_touch(grown) and not (
                _has_vertex_touch(pieces[j]) or _has_vertex_touch(extra[1])):
            return False
        pieces[j] = grown
        pieces[i] = extra[0]
        return True

    for _ in range(4 * len(pieces) + 16):
        holed = [idx for idx, p in enumerate(pieces)
                 if id(p) not in accepted
                 and any(part.interiors for part in _parts(p))]
        if not holed:
            break
        i = holed[0]
        piece = pieces[i]
        rings = [ring for part in _parts(piece) for ring in part.interiors]
        if bound is not None and all(
                Polygon(r).intersection(bound).area <= 1.0 for r in rings):
            # Rings enclose no country land: a GADM unit wrapping a
            # foreign enclave, clipped against the parent union, leaves
            # an empty hole around the enclave. Micro-holes (< 1 km2
            # total, within the tiling tolerance) are filled in place;
            # large ones are faithful enclave topology and are left
            # as-is -- filling them would grow the piece over foreign
            # territory and break exact area coverage.
            if sum(Polygon(r).area for r in rings) < 1e6:
                tree = STRtree(pieces)
                if all(not any(j != i and pieces[j].intersection(
                        Polygon(r)).area > 1.0
                        for j in tree.query(Polygon(r), predicate='intersects'))
                       for r in rings):
                    filled = clean(strip_holes(piece))
                    if not filled.is_empty and filled.area > piece.area:
                        pieces[i] = filled
                        continue
            accepted.add(id(piece))
            continue
        ring = next(r for r in rings
                    if bound is None or Polygon(r).intersection(bound).area > 1.0)
        hole_poly = Polygon(ring)
        hits = [j for j in STRtree(pieces).query(hole_poly, predicate='intersects')
                if j != i]
        # Mostly enclosed neighbours: absorb, or unwind if both anchored.
        enclosed = [j for j in hits
                    if pieces[j].intersection(hole_poly).area > 0.5 * pieces[j].area]
        if enclosed:
            enclosed = [j for j in enclosed if compatible(piece, pieces[j])]
            if not enclosed:
                # Ring around land on another large landmass: absorbing
                # would span the piece; leave the ring as-is.
                accepted.add(id(piece))
                continue
            if anchored(piece) and any(anchored(pieces[j]) for j in enclosed):
                if unwind(i, next(j for j in enclosed if anchored(pieces[j]))):
                    continue
            if absorb(i, enclosed):
                continue
            accepted.add(id(piece))  # degenerate union; do not spin
            continue
        # Neighbour occupying part of the ring: reassign only the
        # inside-the-ring part, if cutting it out leaves the neighbour
        # hole-free; otherwise absorb that neighbour whole.
        handled = False
        saw_land = False
        for j in hits:
            inside = pieces[j].intersection(hole_poly)
            if inside.area <= 1.0:
                continue
            saw_land = True
            if not compatible(piece, pieces[j]):
                continue  # ring around another landmass; leave as-is
            rest = clean(pieces[j].difference(hole_poly))
            if rest.is_empty or any(p.interiors for p in _parts(rest)):
                if anchored(piece) and anchored(pieces[j]):
                    if unwind(i, j):
                        handled = True
                        break
                    continue  # try the next neighbour
                handled = absorb(i, [j])
                break
            grown = clean(unary_union([piece, inside]))
            if grown.is_empty or grown.area <= 0:
                continue
            if _has_vertex_touch(grown) and not (
                    _has_vertex_touch(piece) or _has_vertex_touch(pieces[j])):
                continue  # union would point-touch; try the next neighbour
            if anchor_pts and anchored(piece) and anchored(pieces[j]) and any(
                    hole_poly.covers(pt) for _, pt in anchor_pts
                    if pieces[j].covers(pt)):
                # Transferring `inside` would move j's anchor into
                # the (already anchored) holed piece; leave this
                # neighbour alone.
                continue
            pieces[j] = rest
            pieces[i] = grown
            handled = True
            break
        if handled:
            continue
        if saw_land:
            # Every neighbour inside the ring is on another large
            # landmass; filling would duplicate land and span the piece.
            accepted.add(id(piece))
            continue
        # Empty gap inside the country: fill in place, clipped to bound.
        filled = strip_holes(piece)
        if bound is not None:
            filled = clean(filled.intersection(bound))
        if not filled.is_empty and filled.area > 0:
            pieces[i] = filled
        else:
            accepted.add(id(piece))  # unfixable ring; do not spin
    else:
        raise ValueError('repair_holes did not converge')
    while len(pieces) < target:
        for piece in sorted(pieces, key=lambda p: -p.area):
            if anchor_pts is not None and sum(
                    1 for _, pt in anchor_pts if piece.covers(pt)) > 1:
                continue  # never split a piece holding two city anchors
            extra = split_two(piece)
            if len(extra) == 2:
                pieces.remove(piece)
                pieces.extend(extra)
                break
        else:
            raise ValueError('Cannot restore piece count after hole repair')
    def covers_anchor(p):
        return bool(anchor_pts) and any(p.covers(pt) for _, pt in anchor_pts)

    while len(pieces) > target:
        reduced = merge_smallest(
            pieces, len(pieces) - 1, components=components,
            smallest_ok=lambda p: not covers_anchor(p),
            # Enclosure absorption can add a third piece to a merge;
            # never let that unite two city anchors.
            pair_ok=lambda a, b: not (covers_anchor(a) and covers_anchor(b)))
        if len(reduced) == len(pieces) and anchor_pts:
            # Fall back to city-into-non-city merges (one anchor per
            # piece preserved), but never two city pieces together.
            reduced = merge_smallest(
                pieces, len(pieces) - 1, components=components,
                pair_ok=lambda a, b: not (covers_anchor(a) and covers_anchor(b)))
        if len(reduced) == len(pieces):
            raise ValueError('Cannot restore piece count after hole repair')
        pieces = reduced
    return pieces


def desired_total(area_km2):
    return max(MIN_TOTAL, min(MAX_TOTAL, round(area_km2 / TARGET_PIECE_KM2)))


def _half_plane(piece, axis, value, keep_below):
    minx, miny, maxx, maxy = piece.bounds
    pad = max(maxx - minx, maxy - miny) * 0.1 + 1.0
    if axis == 'y':
        lo, hi = (miny - pad, value) if keep_below else (value, maxy + pad)
        return Polygon([(minx - pad, lo), (maxx + pad, lo), (maxx + pad, hi), (minx - pad, hi)])
    lo, hi = (minx - pad, value) if keep_below else (value, maxx + pad)
    return Polygon([(lo, miny - pad), (hi, miny - pad), (hi, maxy + pad), (lo, maxy + pad)])


def _target_offset(piece, axis):
    """Equal-area cut position along one axis (binary search on half-planes)."""
    lo, hi = (piece.bounds[1], piece.bounds[3]) if axis == 'y' else (piece.bounds[0], piece.bounds[2])
    for _ in range(24):
        mid = (lo + hi) / 2
        below = clean(piece.intersection(_half_plane(piece, axis, mid, True)))
        if below.area < piece.area / 2:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def path_cut(piece, axis, min_area, t_override=None):
    """Organic equal-area-ish cut: a polyline from one boundary point to the
    opposite one, stepping through real boundary vertices near the
    equal-area line, so the new border bends at the shape's corners
    instead of slicing straight across it. Falls back to None (caller uses
    the straight half-plane cut) when no inside path exists or the split is
    too lopsided (< 20% on either side)."""
    part = largest_part(piece)
    # Simplify the ring, keeping real corners (uniform striding dropped
    # exactly the vertices that make a border bend).
    width0 = max(piece.bounds[2] - piece.bounds[0], piece.bounds[3] - piece.bounds[1])
    tol = 0.0005 * width0
    ring_line = part.exterior
    while len(ring_line.coords) > 300 and tol < 0.05 * width0:
        ring_line = ring_line.simplify(tol, preserve_topology=True)
        tol *= 2
    ring = list(dict.fromkeys(list(ring_line.coords)))[:-1] if len(ring_line.coords) > 1 else []
    if len(ring) < 3:
        ring = list(dict.fromkeys(list(part.exterior.coords)))
    t = t_override if t_override is not None else _target_offset(piece, axis)
    idx = 1 if axis == 'y' else 0
    line = LineString([(piece.bounds[0] - 1, t), (piece.bounds[2] + 1, t)]) if axis == 'y' \
        else LineString([(t, piece.bounds[1] - 1), (t, piece.bounds[3] + 1)])
    inter = part.boundary.intersection(line)
    pts = list(inter.geoms) if inter.geom_type == 'MultiPoint' else ([inter] if not inter.is_empty else [])
    if len(pts) < 2:
        return None
    # Entry and exit are the extreme crossings along the cut direction;
    # the first two sorted crossings can both sit on one side of a
    # peninsula or island chain.
    coord = sorted([(p.x, p.y) for p in pts], key=lambda p: p[0] if axis == 'y' else p[1])
    ends = [coord[0], coord[-1]]
    if ends[0] == ends[-1]:
        return None
    nodes = [ends[0]] + ring + [ends[1]]
    # Consecutive ring vertices are node indices 1..len(ring); edges
    # between them run along the real boundary.
    ring_edges = {frozenset((1 + i, 1 + (i + 1) % len(ring))) for i in range(len(ring))}
    buf = piece.buffer(0.5)  # intersection points sit ~1e-10 m off the edge
    width = max(piece.bounds[2] - piece.bounds[0], piece.bounds[3] - piece.bounds[1])

    def dev(p):
        return abs(p[idx] - t)

    adj = {i: [] for i in range(len(nodes))}
    for i in range(len(nodes)):
        for j in range(i + 1, len(nodes)):
            # Cheap deviation rejection first: most pairs fail this
            # before the expensive covers() test.
            if dev(((nodes[i][0] + nodes[j][0]) / 2, (nodes[i][1] + nodes[j][1]) / 2)) > 0.30 * width:
                continue
            seg = LineString([nodes[i], nodes[j]])
            if not buf.covers(seg):
                continue
            # Mild pull to the target line, a bonus per waypoint (bend at
            # a real corner) and a bigger bonus for walking along the
            # real boundary itself, so the cut traces the shape's corners
            # instead of slicing across its interior.
            cost = max(0.01, 0.01 * (seg.length / 1000.0)
                       + 1.2 * max(dev(nodes[i]), dev(nodes[j])) / width
                       - 1.0 - (1.0 if frozenset((i, j)) in ring_edges else 0.0))
            adj[i].append((j, cost))
            adj[j].append((i, cost))
    dist = {0: 0.0}
    prev = {}
    pq = [(0.0, 0)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, math.inf):
            continue
        if u == len(nodes) - 1:
            break
        for v, c in adj[u]:
            nd = d + c
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                prev[v] = u
                heapq.heappush(pq, (nd, v))
    if len(nodes) - 1 not in prev:
        return None
    path = []
    u = len(nodes) - 1
    while u != 0:
        path.append(nodes[u])
        u = prev[u]
    path.append(nodes[0])
    path.reverse()
    # Node the full boundary (all parts) with the path, then polygonize;
    # untouched parts stay whole and are assigned by centroid side. The
    # entry/exit points lie ~1e-10 m off the ring edges, so insert them
    # into the largest part's ring first -- otherwise polygonize cannot
    # close the second ring and returns the piece unsplit.
    def insert_on_ring(coords, pt):
        best_i, best_d = 0, math.inf
        for i in range(len(coords) - 1):
            d = LineString([coords[i], coords[i + 1]]).distance(Point(pt))
            if d < best_d:
                best_i, best_d = i, d
        return coords[:best_i + 1] + [pt] + coords[best_i + 1:]

    split_ring = list(part.exterior.coords)
    for end in ends:
        split_ring = insert_on_ring(split_ring, end)
    boundaries = [LineString(split_ring)]
    boundaries.extend(part.interiors)
    if piece.geom_type == 'MultiPolygon':
        parts = list(piece.geoms)
        largest_idx = max(range(len(parts)), key=lambda i: parts[i].area)
        boundaries.extend(p.boundary for i, p in enumerate(parts) if i != largest_idx)
    noded = unary_union(boundaries + [LineString(path)])
    polys = [p for p in (clean(g) for g in polygonize(noded))
             if p.geom_type == 'Polygon' and not p.is_empty and p.area > 1.0]
    below = clean(unary_union([p for p in polys if p.centroid.coords[0][idx] < t]))
    above = clean(unary_union([p for p in polys if p.centroid.coords[0][idx] >= t]))
    if below.is_empty or above.is_empty:
        return None
    # Polygonize can drop degenerate slivers; only trust the cut if the
    # two sides reassemble the piece (the tiling assert in main is strict).
    if clean(unary_union([below, above])).symmetric_difference(piece).area > 1e6:
        return None
    if min(below.area, above.area) < 0.20 * piece.area:
        return None
    return below, above


def equal_area_cut(piece, axis, min_area):
    """Split at the equal-area cut along one axis; return (below, above) or None.

    Prefers a boundary-following path cut; falls back to a straight
    half-plane cut when no organic path exists. A path cut is only
    trusted when the two halves reassemble the piece to within 1 m2:
    polygonize can invent a sub-km2 phantom polygon over water (e.g.
    between two parts of a MultiPolygon), which would otherwise put a
    sliver of a second large landmass into one half.
    """
    def _ok(cut):
        if not cut or len(cut) != 2:
            return False
        if clean(unary_union(cut)).symmetric_difference(piece).area > 1.0:
            return False
        # A cut must not fragment a piece: a meandering path cut can
        # leave one centroid-side disconnected, splitting one Polygon
        # into two MultiPolygons -- the point-touching provinces seen
        # after separate_cities. A MultiPolygon input may only lose
        # parts, never gain them.
        if piece.geom_type == 'Polygon':
            return all(h.geom_type == 'Polygon' for h in cut)
        n_in = len(piece.geoms)
        if any(len(_parts(h)) > n_in for h in cut):
            return False
        # A cut must not introduce a point touch between parts that the
        # input did not already have: polygonize can shear a shared
        # border into a single shared point, which then propagates
        # through separate_cities as a vertex-touching province.
        return all(not _has_vertex_touch(h) or _has_vertex_touch(piece)
                   for h in cut)

    cut = path_cut(piece, axis, min_area)
    if _ok(cut):
        return cut
    # Retry with the target line shifted either way: a line through a
    # neck, bay or island chain can fail while a nearby one crosses cleanly.
    extent = (piece.bounds[3] - piece.bounds[1]) if axis == 'y' else (piece.bounds[2] - piece.bounds[0])
    base = _target_offset(piece, axis)
    for shift in (0.08 * extent, -0.08 * extent):
        cut = path_cut(piece, axis, min_area, t_override=base + shift)
        if _ok(cut):
            return cut
    minx, miny, maxx, maxy = piece.bounds
    lo, hi = (miny, maxy) if axis == 'y' else (minx, maxx)
    mid = (lo + hi) / 2
    for _ in range(48):
        mid = (lo + hi) / 2
        below = clean(piece.intersection(_half_plane(piece, axis, mid, True)))
        if below.is_empty or below.area < min_area:
            lo = mid
        elif below.area > piece.area / 2:
            hi = mid
        else:
            break

    def _plane_cut(value):
        below = clean(piece.intersection(_half_plane(piece, axis, value, True)))
        if below.is_empty:
            return None
        above = clean(piece.difference(below))
        return None if above.is_empty else (below, above)

    def _plane_ok(cut):
        return bool(cut) and _ok(cut) and min(cut[0].area, cut[1].area) >= min_area

    equal = _plane_cut(mid)
    if _plane_ok(equal):
        return equal
    # A half-plane clip of a concave piece can also disconnect a side;
    # scan nearby cut lines for one whose halves are each connected.
    for frac in (0.08, -0.08, 0.16, -0.16):
        cut = _plane_cut(mid + frac * extent)
        if _plane_ok(cut):
            return cut
    # Last resort: the unconstrained equal-area cut, so a pathological
    # piece still splits rather than stranding two anchors together.
    if equal and min(equal[0].area, equal[1].area) >= min_area:
        return equal
    return None


def split_two(piece):
    """Equal-area cut along the longer axis (north/south or east/west)."""
    min_area = max(0.05 * piece.area, 1e3)
    minx, miny, maxx, maxy = piece.bounds
    for axis in ('x', 'y') if (maxx - minx) >= (maxy - miny) else ('y', 'x'):
        cut = equal_area_cut(piece, axis, min_area)
        if cut:
            return list(cut)
    return []


def split_quadrant(piece):
    """North/south by latitude, then east/west by longitude: NE, NW, SE, SW.

    Returns 4 pieces, or a 2-way split when a half cannot be halved
    cleanly (the caller only uses the 4-way result for growth by 3).
    """
    min_area = max(0.05 * piece.area, 1e3)
    halves = equal_area_cut(piece, 'y', min_area)
    if not halves:
        return split_two(piece)
    out = []
    for half in halves:
        cut = equal_area_cut(half, 'x', max(0.05 * half.area, 1e3))
        out.extend(cut if cut else [half])
    return out


def grow_pieces(pieces, target):
    """Split the largest pieces (quadrants first) until target is reached."""
    while len(pieces) < target:
        progressed = False
        for piece in sorted(pieces, key=lambda p: -p.area):
            if target - len(pieces) >= 3:
                extra = split_quadrant(piece)
                if len(extra) == 4:
                    pieces.remove(piece)
                    pieces.extend(extra)
                    progressed = True
                    break
            extra = split_two(piece)
            if len(extra) == 2:
                pieces.remove(piece)
                pieces.extend(extra)
                progressed = True
                break
        if not progressed:
            raise ValueError('Cannot subdivide a province piece further')
    return pieces


def _candidate_parts(geom, floor=1e6):
    """Split a MultiPolygon candidate into its parts, dropping
    sub-km2 fragments (coastal slivers, micro-islands) so they fall
    into the remainder and join a touching/nearest piece instead of
    riding along as detached specks on a mainland province. A
    candidate whose parts are ALL sub-km2 (a micro island nation) is
    kept whole."""
    if geom.geom_type != 'MultiPolygon':
        return [geom]
    parts = list(geom.geoms)
    kept = [p for p in parts if p.area >= floor]
    return kept if kept else [geom]


def initial_candidates(province, base_shapes, tree, components=None):
    """Base-unit intersections plus any uncovered remainder.

    The floor is deliberately tiny: level-2 units legitimately include
    small city districts, and dropping them would dump scattered
    fragments into one remainder. Tiny fragments are absorbed
    individually into the piece they actually touch. A MultiPolygon
    hit spanning two large landmasses is split per landmass, so no
    candidate ever straddles a strait."""
    min_piece = max(0.5e6, 0.0001 * province.area)  # 0.5 km2 or 0.01%
    hits = sorted(tree.query(province, predicate='intersects'),
                  key=lambda h: -base_shapes[h].area)
    comp_tree = STRtree(components) if components else None
    pieces = []
    accepted = []  # base shapes already accepted, for overlap checks
    accepted_tree = None
    tree_at = 0  # accepted[:tree_at] is covered by accepted_tree
    for hit in hits:
        if comp_tree is not None:
            assert components is not None
            # Clip against only the landmasses this base shape touches;
            # intersecting against the whole (often 100+ component)
            # country union per hit dominates candidate generation.
            parts = [components[ci].intersection(base_shapes[hit])
                     for ci in comp_tree.query(base_shapes[hit],
                                               predicate='intersects')]
            if not parts:
                continue
            inter = clean(unary_union(parts))
        else:
            inter = clean(province.intersection(base_shapes[hit]))
        if inter.is_empty or inter.area <= min_piece:
            continue
        # GADM units tile, so overlaps are rare: only pay the
        # difference against previously accepted pieces that actually
        # touch this base shape. Query those through an STRtree
        # rebuilt every 256 insertions plus a linear scan of the
        # tail -- scanning the whole accepted list per hit is O(n^2)
        # GEOS predicates (minutes for USA's ~3,100 counties).
        if len(accepted) - tree_at >= 256:
            accepted_tree = STRtree(accepted)
            tree_at = len(accepted)
        rivals = []
        if accepted_tree is not None:
            rivals.extend(accepted[j] for j in accepted_tree.query(
                base_shapes[hit], predicate='intersects'))
        rivals.extend(a for a in accepted[tree_at:]
                      if a.intersects(base_shapes[hit]))
        for rival in rivals:
            inter = clean(inter.difference(rival))
            if inter.is_empty or inter.area <= min_piece:
                break
        if inter.is_empty or inter.area <= min_piece:
            continue
        if comp_tree is not None:
            assert components is not None
            # Split intersections touching more than one large
            # landmass. Grouping parts by label was not enough: parts
            # from different components can touch at a bridge and
            # union into a single polygon, bypassing the split.
            # Sub-min_piece slivers (bridge decks in the source
            # data) are left out so the remainder absorbs them into
            # a same-landmass neighbour.
            large_hits = [components[ci] for ci in comp_tree.query(
                inter, predicate='intersects')
                if components[ci].area >= 1e10]
            if len(large_hits) > 1:
                big = []
                for comp in large_hits:
                    piece = clean(inter.intersection(comp))
                    if not piece.is_empty and piece.area > min_piece:
                        big.append(piece)
                for piece in big:
                    pieces.extend(_candidate_parts(piece))
                rest = clean(inter.difference(unary_union(big))) if big else inter
                if not rest.is_empty and rest.area > min_piece:
                    pieces.extend(_candidate_parts(rest))
                accepted.append(base_shapes[hit])
                continue
        pieces.extend(_candidate_parts(inter))
        accepted.append(base_shapes[hit])
    if not pieces:
        return [province]
    # Pieces are pairwise disjoint by construction (rival overlaps
    # were subtracted above), so a batched union should conserve
    # area exactly. Fall back to the sequential union_all if GEOS
    # drops area on these re-cut borders.
    expected = sum(p.area for p in pieces)
    covered = unary_union(pieces)
    if abs(covered.area - expected) > 1e-6 * max(expected, 1.0):
        covered = union_all(pieces)
    remainder = clean(province.difference(covered))
    if not remainder.is_empty:
        parts = list(remainder.geoms) if remainder.geom_type == 'MultiPolygon' else [remainder]
        if comp_tree is not None:
            assert components is not None
            # Partition parts touching more than one large landmass:
            # absorbing a straddling gap part would carry a second
            # landmass into its host piece. Each sub-part then has at
            # most one large-component label and the compatibility
            # check below is sound.
            split_parts = []
            for part in parts:
                large_hits = [components[ci] for ci in comp_tree.query(
                    part, predicate='intersects')
                    if components[ci].area >= 1e10]
                if len(large_hits) <= 1:
                    split_parts.append(part)
                    continue
                kept = []
                for comp in large_hits:
                    sub = clean(part.intersection(comp))
                    if not sub.is_empty:
                        kept.append(sub)
                rest = clean(part.difference(unary_union(kept))) if kept else part
                split_parts.extend(kept)
                if not rest.is_empty:
                    split_parts.append(rest)
            parts = split_parts
        # Most remainder parts are sub-km2 slivers along borders; a
        # linear scan over every piece per part (with a boundary
        # intersection each) is minutes. Query only touching pieces
        # via STRtree and evaluate shared_border once per candidate.
        labels = [_macro_label(p, components) for p in pieces]
        ptree = STRtree(pieces)
        for part in parts:
            label = _macro_label(part, components)
            best, best_len = None, 0.0
            for hit in ptree.query(part, predicate='intersects'):
                if components and not _macro_compatible(label, labels[hit]):
                    continue
                length = shared_border(part, pieces[hit])
                if length > best_len:
                    best, best_len = hit, length
            if best is None or best_len <= 1.0:
                best = None
                for radius in (1e4, 1e5, 1e6, 1e7, 1e8):
                    cands = [hit for hit in ptree.query(part.buffer(radius))
                             if not components or _macro_compatible(label, labels[hit])]
                    if cands:
                        best = min(cands, key=lambda hit: pieces[hit].distance(part))
                        break
            if best is None:
                # Whole large landmass missed by every base hit: keep
                # it as its own piece rather than straddling it onto
                # another landmass.
                pieces.append(part)
                labels.append(label)
                continue
            if labels[best] < 0:
                labels[best] = label
            # Absorbing a speck that only point-touches its host makes
            # a vertex-touching MultiPolygon (the "disconnected"
            # provinces). Keep such a part as its own candidate instead;
            # the merge stage absorbs it into a strictly separated piece.
            # Only the distance fallback (best_len <= 1.0) can produce
            # this; a shared-border host unions into one Polygon.
            if best_len <= 1.0 and any(part.distance(p) <= 1e-9
                                       for p in _parts(pieces[best])):
                pieces.append(part)
                labels.append(label)
                continue
            pieces[best] = clean(unary_union([pieces[best], part]))
    return _fill_gaps(pieces, province, components=components)


def union_all(geoms):
    """Sequential pairwise union.

    Batched unary_union can drop area on these re-cut borders (GEOS
    precision); pairwise union is exact and matches per-parent checks.
    """
    acc = geoms[0]
    for g in geoms[1:]:
        acc = unary_union([acc, g])
    return acc


def _poly_parts(geom):
    """Polygon parts of any geometry, exploding MultiPolygons and
    GeometryCollections (GEOS difference can return either)."""
    if geom.geom_type == 'Polygon':
        return [geom]
    if geom.geom_type in ('MultiPolygon', 'GeometryCollection'):
        out = []
        for g in geom.geoms:
            out.extend(_poly_parts(g))
        return out
    return []


def _fill_gaps(pieces, province, components=None, force=False):
    """Safety net: if the pieces do not tile `province`, absorb the
    missing parts into their longest-shared-border neighbour.

    GEOS can drop whole parts from a difference against a batched
    unary_union result; sequential union (union_all) does not. Merges
    that would lose area are rejected and the part is kept as its own
    piece (still tiles; the merge stage handles the count). With
    force=False the cheap sum-of-areas check gates the expensive
    union_all; with force=True the union_all symmetric difference is
    always checked.
    """
    if not pieces:
        return pieces
    if not force and abs(sum(p.area for p in pieces) - province.area) <= 1e6:
        return pieces
    ua = union_all(pieces)
    if ua.symmetric_difference(province).area <= 1e6:
        return pieces
    gaps = province.difference(ua)
    if gaps.is_empty or gaps.area <= 1e6:
        return pieces
    parts = _poly_parts(gaps)
    parts.sort(key=lambda p: -p.area)
    labels = [_macro_label(p, components) for p in pieces]
    ptree = STRtree(pieces)
    for part in parts:
        if part.area <= 1.0:
            continue
        label = _macro_label(part, components)
        best, best_len = None, 0.0
        for hit in ptree.query(part, predicate='intersects'):
            if components and not _macro_compatible(label, labels[hit]):
                continue
            length = shared_border(part, pieces[hit])
            if length > best_len:
                best, best_len = hit, length
        if best is None or best_len <= 1.0:
            pieces.append(part)
            labels.append(label)
            ptree = STRtree(pieces)
            continue
        merged = clean(unary_union([pieces[best], part]))
        if merged.area < pieces[best].area + part.area - 1e-6 * max(part.area, 1.0):
            pieces.append(part)
            labels.append(label)
        else:
            pieces[best] = clean(merged)
        ptree = STRtree(pieces)
    return pieces


def geojson_shapes(doc, strip_holes_flag=False):
    """Convert GeoJSON polygon features to cleaned EPSG:8857 shapes.

    strip_holes_flag (GADM level-2 only): a unit's hole is filled by a
    sibling unit (city inside a rayon), so dropping interior rings at
    conversion keeps candidates hole-free instead of inheriting holes
    that later need repair. Never used for admin-1, where holes can be
    another country's territory (Lesotho inside South Africa).
    """
    shapes = []
    for feature in doc.get('features', []):
        geometry = feature.get('geometry')
        if not geometry:
            continue
        geom = shape(geometry)
        if geom.is_empty or geom.geom_type not in ('Polygon', 'MultiPolygon'):
            continue
        mapped = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
        parts = []
        for part in mapped:
            rings = [[TO_8857.transform(x, y) for x, y in part.exterior.coords]]
            if not strip_holes_flag:
                rings.extend([[TO_8857.transform(x, y) for x, y in hole.coords]
                              for hole in part.interiors])
            parts.append(clean(Polygon(rings[0], rings[1:])))
        try:
            shapes.append(clean(unary_union(parts)))
        except GEOSException:
            # A projected part can self-touch; keep the usable parts.
            for part in parts:
                if not part.is_empty and part.geom_type == 'Polygon':
                    shapes.append(part)
                    break
    return shapes


def main():
    assets = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'assets'
    out_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'assets'
    out_dir.mkdir(parents=True, exist_ok=True)

    collection = load('provinces-8857.json', assets)
    districts = load('city-districts.json', assets)
    admin1_doc = load('ne_10m_admin_1_playable.geojson', assets)
    admin1_by_code = {}
    for feature in admin1_doc['features']:
        code = feature['properties'].get('adm0_a3')
        if not code:
            continue
        shapes = geojson_shapes({'features': [feature]})
        if shapes:
            admin1_by_code.setdefault(code, []).extend(shapes)
    admin1_trees = {code: STRtree(shapes) for code, shapes in admin1_by_code.items()}
    # GADM 4.1 level-2 units (gadm41/<ISO>_2.json), the finest real
    # base. Countries without a level-2 file fall back to admin-1.
    only = {c.strip() for c in os.environ.get('SUBDIVIDE_ONLY', '').split(',') if c.strip()}
    gadm_by_code = {}
    gadm_dir = assets / 'gadm41'
    if gadm_dir.is_dir():
        for path in sorted(gadm_dir.glob('gadm41_*_2.json')):
            code = path.stem[len('gadm41_'):-len('_2')]
            if only and code not in only:
                continue
            try:
                shapes = geojson_shapes(json.loads(path.read_text()), strip_holes_flag=True)
            except (ValueError, KeyError, OSError):
                continue
            if shapes:
                gadm_by_code[code] = shapes
    gadm_trees = {code: STRtree(shapes) for code, shapes in gadm_by_code.items()}
    print(f'Base layers: GADM level-2 for {len(gadm_by_code)} countries, '
          f'admin-1 for {len(admin1_by_code)}')

    features = collection['features']
    by_country = {}
    for feature in features:
        by_country.setdefault(districts[feature['code']]['countryId'], []).append(feature)
    # Playable nations are those whose districts carry cities.
    targets = {code: fs for code, fs in by_country.items()
               if any(districts[f['code']].get('city') for f in fs)}
    only = {c.strip() for c in os.environ.get('SUBDIVIDE_ONLY', '').split(',') if c.strip()}
    if only:
        targets = {code: fs for code, fs in targets.items() if code in only}
        print('SUBDIVIDE_ONLY:', sorted(targets))
    desired = {}
    for code, fs in targets.items():
        area_km2 = sum(shape(f['geometry']).area for f in fs) / 1e6
        desired[code] = desired_total(area_km2)
    print('Target countries:', len(targets),
          'largest:', {c: desired[c] for c in sorted(desired, key=lambda c: -desired[c])[:12]})

    new_features = []
    new_districts = {}
    used = {f['code'] for f in features}  # input codes plus produced siblings
    produced_by_country = {}
    # Countries are independent given the shared read-only inputs, so
    # subdivide them in a process pool. Within one country the merge
    # loop is inherently sequential (smallest-first greedy), so this
    # is the level where parallelism pays. SUBDIVIDE_WORKERS=1 (or a
    # single target) keeps the sequential path.
    try:
        workers = int(os.environ.get('SUBDIVIDE_WORKERS', '8'))
    except ValueError:
        workers = 8
    if workers > 1 and len(targets) > 1:
        payloads = [
            (country, fs, desired[country],
             [gadm_by_code.get(country, []), admin1_by_code.get(country, [])],
             districts, used)
            for country, fs in targets.items()]
        with concurrent.futures.ProcessPoolExecutor(
                max_workers=workers) as pool:
            futures = {pool.submit(_subdivide_country_worker, p): p[0]
                       for p in payloads}
            for fut in concurrent.futures.as_completed(futures):
                country, produced, country_districts, elapsed = fut.result()
                produced_by_country[country] = produced
                new_districts.update(country_districts)
                shard_dir = out_dir / 'shards'
                shard_dir.mkdir(exist_ok=True)
                with open(shard_dir / f'{country}.json', 'w') as fh:
                    json.dump({
                        'features': [{k: v for k, v in p.items()
                                      if k != '_parent'} for p in produced],
                        'districts': country_districts,
                    }, fh)
                print(f'  {country}: {len(produced)} pieces in {elapsed:.1f}s',
                      flush=True)
    else:
        for country, fs in targets.items():
            _t0 = time.time()
            _district_keys_before = set(new_districts)
            produced = []
            subdivide_country(country, fs, desired[country], [
                (gadm_trees.get(country), gadm_by_code.get(country, [])),
                (admin1_trees.get(country), admin1_by_code.get(country, [])),
            ], produced, new_districts, districts, used)
            produced_by_country[country] = produced
            # Shard progress to disk: the final write happens once, after
            # every country, so a kill during it would otherwise lose a
            # multi-hour run. Shards let a later recovery reassemble.
            shard_dir = out_dir / 'shards'
            shard_dir.mkdir(exist_ok=True)
            with open(shard_dir / f'{country}.json', 'w') as fh:
                json.dump({
                    'features': [{k: v for k, v in p.items() if k != '_parent'}
                                 for p in produced],
                    'districts': {c: new_districts[c] for c in new_districts
                                  if c not in _district_keys_before},
                }, fh)
            print(f'  {country}: {len(produced)} pieces in {time.time() - _t0:.1f}s',
                  flush=True)
    # Emit produced features at the position of each country's first
    # input feature, preserving the original feature order.
    for feature in features:
        code = feature['code']
        if districts[code]['countryId'] not in targets:
            new_districts[code] = dict(districts[code])
    final_features = []
    final_districts = {}
    emitted = set()
    for feature in features:
        code = feature['code']
        country = districts[code]['countryId']
        if country not in targets:
            final_features.append({k: v for k, v in feature.items() if k != '_parent'})
            final_districts[code] = new_districts[code]
        elif country not in emitted:
            emitted.add(country)
            for produced in produced_by_country[country]:
                final_features.append({k: v for k, v in produced.items() if k != '_parent'})
                final_districts[produced['code']] = new_districts[produced['code']]
    # Recompute neighbors from final geometries (same rule as build-city-provinces).
    shapes = {f['code']: shape(f['geometry']) for f in final_features}
    tree = STRtree(list(shapes.values()))
    codes = list(shapes)
    neighbors = {code: [] for code in codes}
    for i, code in enumerate(codes):
        for hit in tree.query(shapes[code].buffer(0.01), predicate='intersects'):
            other = codes[hit]
            if other <= code:
                continue
            if shapes[code].boundary.intersection(shapes[other].boundary).length > 1:
                neighbors[code].append(other)
                neighbors[other].append(code)
    for code, nb in neighbors.items():
        final_districts[code]['neighbors'] = sorted(nb)
    # Verification: per-country union preserved, tilings exact, anchors inside.
    for code, fs in targets.items():
        before = union_all([shape(f['geometry']) for f in fs])
        country_shapes = [shapes[c] for c in final_districts
                          if final_districts[c]['countryId'] == code]
        after = union_all(country_shapes)
        diff = before.symmetric_difference(after).area / 1e6
        assert diff < 1.0, f'{code} union changed by {diff} km2'
        overlap = (sum(g.area for g in country_shapes) - after.area) / 1e6
        assert overlap < 1.0, f'{code} pieces overlap by {overlap} km2'
        count = sum(1 for d in final_districts.values() if d['countryId'] == code)
        assert count == desired[code], f'{code} has {count} provinces, expected {desired[code]}'
    for pid, district in final_districts.items():
        lon, lat = district['anchor']
        assert shapes[pid].covers(Point(*TO_8857.transform(lon, lat))), f'{pid} anchor outside geometry'
    for code in targets:
        cities = [d for d in final_districts.values()
                  if d['countryId'] == code and d['city']]
        assert len(cities) == 9, f'{code} city count changed: {len(cities)}'
    # Every emitted geometry must be valid after rounding -- the
    # renderer cannot draw self-intersecting rings.
    for f in final_features:
        g = shape(f['geometry'])
        assert g.is_valid and g.area > 0, f"{f['code']} invalid after rounding"
    print('Desired totals: min', min(desired.values()), 'max', max(desired.values()))

    with open(out_dir / 'provinces-8857.json', 'x') as fh:
        json.dump({'crs': 'EPSG:8857', 'type': 'FeatureCollection', 'features': final_features}, fh)
    with open(out_dir / 'city-districts.json', 'x') as fh:
        json.dump(final_districts, fh, indent=2)
    print(f'Wrote {len(final_features)} provinces ({len(final_districts)} districts) to {out_dir}')


def geometry_dict(geom):
    def unrounded(poly):
        # Drop degenerate zero-area interior rings (slits left by
        # unions/cuts) on every emission path -- the rounded path
        # already filters them; emitting them unrounded bloats the
        # file with hundreds of invisible rings.
        return [[[x, y] for x, y in ring.coords]
                for ring in [poly.exterior, *[r for r in poly.interiors
                                              if Polygon(r.coords).area > 1.0]]]

    def rings(poly):
        """Ring list for one Polygon, rounded to 0.1 m when the rounded
        form stays valid; None when the piece must be emitted as a
        MultiPolygon instead."""
        # Drop degenerate zero-area interior rings (slits left by
        # cuts); they carry no land but bloat the data.
        keep = [poly.exterior] + [r for r in poly.interiors
                                  if Polygon(r.coords).area > 1.0]
        rounded = []
        for ring in keep:
            coords = []
            for x, y in ring.coords:
                pt = [round(x, 1), round(y, 1)]
                if not coords or coords[-1] != pt:
                    coords.append(pt)
            if len(coords) < 3 or coords[0] != coords[-1]:
                coords.append(coords[0])
            rounded.append(coords)
        try:
            rebuilt = Polygon(rounded[0], rounded[1:])
            # Rounding long fractal coasts (e.g. Canada's arctic
            # islands) accumulates area error; only accept the rounded
            # form when it preserves the piece's area to 1000 m^2 or
            # 1e-8 relative, else fall through to unrounded emission.
            area_ok = lambda g: abs(g.area - poly.area) <= max(1000.0, poly.area * 1e-8)
            if rebuilt.is_valid and rebuilt.area > 0 and area_ok(rebuilt):
                # Rounding can also collapse a thin interior ring to
                # zero area; drop those from the rounded form and
                # re-validate before emitting.
                kept = [rounded[0]] + [r for r in rounded[1:]
                                       if Polygon(r).area > 1.0]
                if len(kept) == len(rounded):
                    return rounded
                trimmed = Polygon(kept[0], kept[1:])
                if trimmed.is_valid and trimmed.area > 0 and area_ok(trimmed):
                    return kept
        except Exception:
            pass
        # Rounding collapsed or self-touched a ring. Input pieces are
        # valid by construction, so emit them unrounded; only repair
        # first if the input itself was invalid.
        if poly.is_valid:
            return unrounded(poly)
        repaired = clean(poly)
        if repaired.geom_type == 'Polygon' and repaired.area > 0:
            return unrounded(repaired)
        return None  # repaired into several parts: emit as MultiPolygon

    def emit(g):
        if g.geom_type == 'Polygon':
            r = rings(g)
            if r is not None:
                return {'type': 'Polygon', 'coordinates': r}
            return emit(clean(g))
        # MultiPolygon: round each part, then validate the whole --
        # per-part rounding can make parts cross each other. Drop
        # sub-0.01 km2 sliver parts (differencing residues, invisible
        # at world zoom) when a substantial part remains; dropping
        # parts cannot invalidate the geometry. The threshold stays
        # low on purpose: the per-country union assert allows only
        # 1 km2 total, and archipelagos (USA) carry dozens of slivers.
        parts = [p for p in g.geoms if p.area > 1e4] or list(g.geoms)
        coords = []
        for part in parts:
            r = rings(part)
            if r is None:
                return emit(clean(g))
            coords.append(r)
        # shapely's MultiPolygon takes (shell, holes) tuples, not
        # GeoJSON ring lists -- build Polygons first.
        polys = [Polygon(r[0], r[1:]) for r in coords]
        rebuilt = MultiPolygon(polys)
        if rebuilt.is_valid and rebuilt.area > 0:
            return {'type': 'MultiPolygon', 'coordinates': coords}
        # Rounding made parts cross: re-emit from the repaired union
        # (buffer(0) noding fixes crossings), parts unrounded.
        repaired = clean(g)
        if repaired.geom_type == 'MultiPolygon' and repaired.area > 0:
            return {'type': 'MultiPolygon',
                    'coordinates': [unrounded(p) for p in repaired.geoms]}
        return {'type': 'Polygon', 'coordinates': unrounded(repaired)}
    return emit(geom)


def separate_cities(pieces, anchors, total, components=None, bound=None):
    """Split pieces that contain more than one city anchor, then trim
    back to `total` by merging only non-city pieces. Every city ends
    with its own piece; a split's halves are equal-area, so a second
    split of the same piece is needed only if both anchors land in
    one half. Splits and trims can leave sliver/donut holes, so the
    result is hole-repaired at the end (count preserved)."""
    def piece_of(pt):
        for p in pieces:
            if p.covers(pt):
                return p
        return min(pieces, key=lambda p: p.distance(pt))

    while True:
        owners = {}
        for code, pt in anchors:
            owners.setdefault(piece_of(pt), []).append(code)
        colliding = next((p for p, codes in owners.items() if len(codes) > 1), None)
        if colliding is None:
            break
        extra = split_two(colliding)
        pieces.remove(colliding)
        pieces.extend(extra)
    def covers_anchor(p):
        return any(p.covers(pt) for _, pt in anchors)

    while len(pieces) > total:
        reduced = merge_smallest(
            pieces, len(pieces) - 1, components=components,
            smallest_ok=lambda p: not covers_anchor(p),
            # Enclosure absorption can add a third piece to a merge;
            # never let that unite two city anchors.
            pair_ok=lambda a, b: not (covers_anchor(a) and covers_anchor(b)))
        if len(reduced) == len(pieces):
            # No non-city piece left to merge: allow city pieces to
            # merge into non-city neighbours (still one anchor per
            # piece), but never two city pieces together.
            reduced = merge_smallest(
                pieces, len(pieces) - 1, components=components,
                pair_ok=lambda a, b: not (covers_anchor(a) and covers_anchor(b)))
        if len(reduced) == len(pieces):
            break  # no compatible merge left; the count assert will report
        pieces = reduced
    return repair_holes(pieces, total, bound=bound, anchor_pts=anchors,
                        components=components)


def subdivide_country(country, parents, k, sources, new_features, new_districts,
                      districts, used):
    """Subdivide a whole country (union of its input parents) at once,
    so GADM borders replace the old parent skeleton instead of merely
    subdividing inside it. City anchors then each claim a distinct
    piece; sibling pieces take the code of their nearest city parent."""
    country_geom = unary_union([shape(f['geometry']) for f in parents])
    components = list(country_geom.geoms) \
        if country_geom.geom_type == 'MultiPolygon' else [country_geom]
    # Prefer the finest real base that actually cuts the country.
    pieces = [country_geom]
    for tree, base_shapes in sources:
        if not tree:
            continue
        candidates = initial_candidates(country_geom, base_shapes, tree,
                                        components=components)
        if len(candidates) >= 2:
            pieces = repair_holes(candidates, len(candidates), bound=country_geom,
                                  components=components)
            break
    if len(pieces) > k:
        pieces = merge_smallest(pieces, k, components=components)
    else:
        pieces = grow_pieces(pieces, k)
    pieces = repair_holes(pieces, k, bound=country_geom, components=components)
    pieces = _fill_gaps(pieces, country_geom, components=components, force=True)
    if len(pieces) != k:
        pieces = merge_smallest(pieces, k, components=components)
        pieces = repair_holes(pieces, k, bound=country_geom, components=components)
    assert len(pieces) == k, f'{country}: {len(pieces)} pieces, expected {k}'
    assert not _hole_encloses_land(pieces, country_geom, components), \
        f'{country}: hole survived repair'
    assert all(len(_large_hits(piece, components)) <= 1
               for piece in pieces), f'{country}: piece spans two large landmasses'
    assert union_all(pieces).symmetric_difference(country_geom).area < 1e6, \
        f'{country} pieces do not tile country'

    # Only city parents are anchors: each claims a distinct piece.
    # (Baselines newer than the original nine-piece design carry
    # non-city parent pieces too; anchoring every parent would demand
    # more pieces than desired_total allows for small nations.)
    anchors = [(f['code'], f, Point(*f['center'])) for f in parents
               if districts[f['code']].get('city')]
    anchor_pts = [(code, pt) for code, _, pt in anchors]
    pieces = separate_cities(pieces, anchor_pts, k, components=components,
                             bound=country_geom)
    # Merging during city separation can re-enclose pieces; repair
    # again and re-separate (a repair restore-split may reunite two
    # anchors) until both invariants hold.
    def _anchors_separated(pls):
        hosts = set()
        for _code, _pt in anchor_pts:
            host = next((p for p in pls if p.covers(_pt)), None)
            if host is None or host in hosts:
                return False
            hosts.add(host)
        return True

    for _ in range(6):
        if _anchors_separated(pieces) and \
                not _hole_encloses_land(pieces, country_geom, components):
            break
        pieces = repair_holes(pieces, k, bound=country_geom, anchor_pts=anchor_pts,
                              components=components)
        pieces = separate_cities(pieces, anchor_pts, k, components=components,
                                 bound=country_geom)
    assert len(pieces) == k, f'{country}: {len(pieces)} pieces after city separation'
    # Final safety net: explode any piece whose parts only touch at a
    # point, then rebuild with the guarded merge/repair/separate
    # pipeline. Exploded parts are single Polygons, so guarded unions
    # cannot reintroduce a touch the inputs did not have.
    def _has_touch(pls):
        return any(_has_vertex_touch(p) for p in pls)

    for _ in range(6):
        if not _has_touch(pieces):
            break
        exploded = []
        for p in pieces:
            if p.geom_type == 'MultiPolygon' and _has_vertex_touch(p):
                exploded.extend(part for part in p.geoms if part.area > 1.0)
            else:
                exploded.append(p)
        pieces = merge_smallest(exploded, k, components=components)
        pieces = repair_holes(pieces, k, bound=country_geom, anchor_pts=anchor_pts,
                              components=components)
        pieces = separate_cities(pieces, anchor_pts, k, components=components,
                                 bound=country_geom)
    assert len(pieces) == k, f'{country}: {len(pieces)} pieces after de-touch pass'
    assert not _has_touch(pieces), f'{country}: vertex-touch piece survived de-touch pass'
    assert not _hole_encloses_land(pieces, country_geom, components), \
        f'{country}: hole survived final repair'
    _owners = {}
    for _code, _pt in anchor_pts:
        _host = next((p for p in pieces if p.covers(_pt)), None)
        assert _host is not None, f'{country}: anchor {_code} outside all pieces'
        assert _host not in _owners, f'{country}: anchors {_owners[_host]} and {_code} share a piece'
        _owners[_host] = _code
    assert all(len(_large_hits(piece, components)) <= 1
               for piece in pieces), f'{country}: piece spans two large landmasses after city separation'

    def piece_of(pt):
        for p in pieces:
            if p.covers(pt):
                return p
        return min(pieces, key=lambda p: p.distance(pt))

    city_pieces = {piece_of(pt): (code, f) for code, f, pt in anchors}
    suffix = 0
    for piece in pieces:
        if piece in city_pieces:
            pid, parent = city_pieces[piece]
            city = districts[pid].get('city')
            if city:
                anchor = districts[pid]['anchor']
                feature_center = parent['center']
            else:
                rep = interior_point(piece)
                anchor = list(TO_LONLAT.transform(rep.x, rep.y))
                feature_center = [rep.x, rep.y]
        else:
            base = min(parents, key=lambda f: piece.distance(Point(*f['center'])))['code']
            while True:
                pid = f'{base}{letters(suffix)}'
                suffix += 1
                if pid not in used:
                    break
            used.add(pid)
            city = None
            rep = interior_point(piece)
            anchor = list(TO_LONLAT.transform(rep.x, rep.y))
            feature_center = [rep.x, rep.y]
        new_features.append({'type': 'Feature', 'code': pid,
                             'name': city or pid, 'country': country,
                             'center': feature_center,
                             'geometry': geometry_dict(piece)})
        new_districts[pid] = {'countryId': country, 'city': city,
                              'anchor': anchor, 'neighbors': []}


def _subdivide_country_worker(payload):
    """Process-pool worker: subdivide one country, return its results.

    Receives shape lists (not STRtrees, which are not picklable) and
    rebuilds them locally. `used` is seeded with the full input-code
    set; generated pids derive from country-specific parent codes, so
    workers never collide and results are identical to the sequential
    path. Returns (country, produced, new_districts, elapsed_s).
    """
    country, parents, k, source_shapes, districts, used_seed = payload
    _t0 = time.time()
    produced = []
    new_districts = {}
    sources = [(STRtree(shapes) if shapes else None, shapes)
               for shapes in source_shapes]
    subdivide_country(country, parents, k, sources, produced,
                      new_districts, districts, set(used_seed))
    return country, produced, new_districts, time.time() - _t0


if __name__ == '__main__':
    main()
