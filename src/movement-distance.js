'use strict';

// Great-circle distance between WGS84 longitude/latitude anchor points.
// This is an approximation, not a road or terrain-aware route.
const EARTH_MEAN_RADIUS_KM = 6371.0088;

function distanceKm(from, to) {
  function valid(point) {
    return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;
  }
  if (!valid(from) || !valid(to)) throw new Error('Invalid movement anchor');
  const rad = Math.PI / 180;
  const lat1 = from[1] * rad, lat2 = to[1] * rad;
  const dlat = (to[1] - from[1]) * rad, dlon = (to[0] - from[0]) * rad;
  const a = Math.sin(dlat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dlon / 2) ** 2;
  return 2 * EARTH_MEAN_RADIUS_KM * Math.asin(Math.sqrt(Math.max(0, Math.min(1, a))));
}

function legDurationMs(from, to, config) {
  const { dayMs, speedKmPerGameHour, minDurationMs } = config || {};
  if (![dayMs, speedKmPerGameHour, minDurationMs].every(Number.isFinite) || dayMs <= 0 || speedKmPerGameHour <= 0 || minDurationMs <= 0) throw new Error('Invalid movement timing');
  const duration = Math.max(minDurationMs, Math.ceil(distanceKm(from, to) * dayMs / (24 * speedKmPerGameHour)));
  if (!Number.isSafeInteger(duration)) throw new Error('Invalid movement timing');
  return duration;
}

module.exports = { distanceKm, legDurationMs };
