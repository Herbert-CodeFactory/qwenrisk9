/* Draw preprojected elevation relief inside the existing land polygons. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TerrainRelief = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function draw(ctx, image, landMask, metadata, fit, intensity, tiles = []) {
    if (!image || !landMask || !metadata || !fit || !Number.isFinite(intensity) || intensity <= 0) return;
    const [minX, minY, maxX, maxY] = metadata.bounds;
    const project = bounds => [fit.x + bounds[0] * fit.scale, fit.y - bounds[3] * fit.scale,
      (bounds[2] - bounds[0]) * fit.scale, (bounds[3] - bounds[1]) * fit.scale];
    const selected = [];
    for (const tile of tiles) {
      const b = tile?.bounds;
      if (!tile?.image || tile.opaque !== true || !Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite) ||
          b[0] < minX || b[1] < minY || b[2] > maxX || b[3] > maxY || b[2] <= b[0] || b[3] <= b[1] ||
          selected.some(other => b[0] < other.bounds[2] && b[2] > other.bounds[0] && b[1] < other.bounds[3] && b[3] > other.bounds[1])) continue;
      selected.push(tile);
    }
    ctx.save();
    ctx.clip(landMask, 'evenodd');
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = Math.min(1, intensity);
    if (selected.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(...project(metadata.bounds));
      for (const tile of selected) ctx.rect(...project(tile.bounds));
      ctx.clip('evenodd');
    }
    ctx.drawImage(image, ...project(metadata.bounds));
    if (selected.length) {
      ctx.restore();
      for (const tile of selected) ctx.drawImage(tile.image, ...project(tile.bounds));
    }
    ctx.restore();
  }

  return { draw };
});
