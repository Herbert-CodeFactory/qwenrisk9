/* Camera and polygon helpers shared by the canvas and its tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MapViewport = api;
})(typeof window !== 'undefined' ? window : null, function () {
  function createViewport(width, height) {
    return { width, height, scale: 1, x: 0, y: 0 };
  }
  function screenToWorld(view, x, y) {
    return { x: (x - view.x) / view.scale, y: (y - view.y) / view.scale };
  }
  function zoomAt(view, x, y, factor) {
    const point = screenToWorld(view, x, y);
    const minScale = Number.isFinite(view.minScale) && view.minScale > 0 ? Math.min(1, view.minScale) : 1;
    view.scale = Math.max(minScale, Math.min(192, view.scale * factor));
    view.x = x - point.x * view.scale;
    view.y = y - point.y * view.scale;
  }
  function panBy(view, dx, dy) {
    view.x += dx;
    view.y += dy;
  }
  function pointInPolygon(x, y, vertices) {
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const a = vertices[i], b = vertices[j];
      if (!Array.isArray(a) || !Array.isArray(b)) return false;
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }
  function backingSize(width, height, pixelRatio) {
    const ratio = Math.max(1, Math.min(2, Number.isFinite(pixelRatio) ? pixelRatio : 1));
    return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
  }
  function clientToCanvas(x, y, rect, logicalWidth, logicalHeight) {
    return { x: (x - rect.left) * logicalWidth / rect.width,
      y: (y - rect.top) * logicalHeight / rect.height };
  }
  return { createViewport, screenToWorld, zoomAt, panBy, pointInPolygon, backingSize, clientToCanvas };
});
