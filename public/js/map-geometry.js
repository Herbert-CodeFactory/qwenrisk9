/* Helpers for rendering already-projected polygon data; no geographic projection. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MapGeometry = api;
})(typeof window !== 'undefined' ? window : null, function () {
  function fitProjectedBounds(bounds, width, height, margin) {
    if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite) ||
        ![width, height, margin].every(Number.isFinite) || margin < 0 ||
        bounds[2] <= bounds[0] || bounds[3] <= bounds[1] || width <= 2 * margin || height <= 2 * margin) {
      throw new Error('Invalid map bounds or viewport');
    }
    const scale = Math.min((width - 2 * margin) / (bounds[2] - bounds[0]),
      (height - 2 * margin) / (bounds[3] - bounds[1]));
    return { scale, x: (width - (bounds[2] - bounds[0]) * scale) / 2 - bounds[0] * scale,
      y: (height - (bounds[3] - bounds[1]) * scale) / 2 + bounds[3] * scale };
  }
  function projectedToScreen(fit, x, y) {
    return { x: fit.x + x * fit.scale, y: fit.y - y * fit.scale };
  }
  function screenToProjected(fit, x, y) {
    return { x: (x - fit.x) / fit.scale, y: (fit.y - y) / fit.scale };
  }
  function inRing(x, y, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }
  function geometryContains(geometry, x, y) {
    if (!geometry || !Array.isArray(geometry.coordinates)) return false;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] :
      geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
    return polygons.some(polygon => polygon.length > 0 && inRing(x, y, polygon[0]) &&
      !polygon.slice(1).some(ring => inRing(x, y, ring)));
  }
  function projectedAnchor(geom) {
    if (!geom || !Array.isArray(geom.coordinates)) return null;
    const polygons = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    const bounds = polygons.filter(polygon => polygon[0]?.length).map(polygon => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of polygon[0]) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      return { minX, minY, maxX, maxY, area: (maxX - minX) * (maxY - minY), fallback: polygon[0][0] };
    }).sort((a, b) => b.area - a.area)[0];
    if (!bounds) return null;
    let point = bounds.fallback, best = Infinity;
    for (let ix = 0; ix <= 8; ix++) for (let iy = 0; iy <= 8; iy++) {
      const x = bounds.minX + (bounds.maxX - bounds.minX) * ix / 8;
      const y = bounds.minY + (bounds.maxY - bounds.minY) * iy / 8;
      const score = (ix - 4) ** 2 + (iy - 4) ** 2;
      if (score < best && geometryContains(geom, x, y)) { point = [x, y]; best = score; }
    }
    return point;
  }
  function resolveProjectedAnchor(geometry, preferred) {
    if (Array.isArray(preferred) && preferred.length === 2 && preferred.every(Number.isFinite) &&
        geometryContains(geometry, preferred[0], preferred[1])) return preferred;
    return projectedAnchor(geometry);
  }
  function matchingProvinceIds(gameProvinces, geometryProvinces) {
    if (!gameProvinces || !geometryProvinces) return false;
    const ids = Object.keys(gameProvinces);
    return ids.length > 0 && ids.every(id => Object.prototype.hasOwnProperty.call(geometryProvinces, id));
  }
  return { fitProjectedBounds, projectedToScreen, screenToProjected, geometryContains, matchingProvinceIds, projectedAnchor, resolveProjectedAnchor };
});
