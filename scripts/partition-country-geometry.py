#!/usr/bin/env python3
"""Geometry utilities for preparing province boundaries, without editing game state.

Inputs to partition_equal_area must already be in a suitable equal-area projected
coordinate system. Output boundaries are provisional, not administrative regions.
"""

import math
from shapely.geometry import box


def partition_equal_area(country, count):
    """Split valid country geometry into vertical bands of equal projected area.

    Return polygonal intersections only. Boundaries may touch, but interior area
    must not overlap. Caller is responsible for projection and validity checks.
    """
    if not isinstance(count, int) or count < 1:
        raise ValueError('count must be a positive integer')
    if country.is_empty or not country.is_valid or country.geom_type not in ('Polygon', 'MultiPolygon'):
        raise ValueError('country must be a non-empty valid polygon or multipolygon')
    minx, miny, maxx, maxy = country.bounds
    if not all(math.isfinite(value) for value in (minx, miny, maxx, maxy)) or country.area <= 0:
        raise ValueError('country must have finite bounds and positive area')

    cuts = [minx]
    for i in range(1, count):
        target = country.area * i / count
        low, high = minx, maxx
        for _ in range(64):
            middle = (low + high) / 2
            area = country.intersection(box(minx, miny, middle, maxy)).area
            if area < target:
                low = middle
            else:
                high = middle
        cuts.append((low + high) / 2)
    cuts.append(maxx)
    return [country.intersection(box(cuts[i], miny, cuts[i + 1], maxy)) for i in range(count)]
