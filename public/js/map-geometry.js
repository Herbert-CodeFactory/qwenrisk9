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
  function matchingProvinceIds(gameProvinces, geometryProvinces) {
    if (!gameProvinces || !geometryProvinces) return false;
    const ids = Object.keys(gameProvinces);
    return ids.length > 0 && ids.every(id => Object.prototype.hasOwnProperty.call(geometryProvinces, id));
  }
  return { fitProjectedBounds, projectedToScreen, screenToProjected, geometryContains, matchingProvinceIds };
});
