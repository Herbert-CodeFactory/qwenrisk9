/* Draw preprojected elevation relief inside the existing land polygons. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TerrainRelief = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function draw(ctx, image, landMask, metadata, fit, intensity) {
    if (!image || !landMask || !metadata || !fit || !Number.isFinite(intensity) || intensity <= 0) return;
    const [minX, minY, maxX, maxY] = metadata.bounds;
    ctx.save();
    ctx.clip(landMask, 'evenodd');
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = Math.min(1, intensity);
    ctx.drawImage(image, fit.x + minX * fit.scale, fit.y - maxY * fit.scale,
      (maxX - minX) * fit.scale, (maxY - minY) * fit.scale);
    ctx.restore();
  }

  return { draw };
});
