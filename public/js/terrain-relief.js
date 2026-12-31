/* Draw preprojected elevation relief inside the existing land polygons. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TerrainRelief = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function drawOcean(ctx, image, metadata, fit, ocean) {
    if (!image || !metadata || !fit) return;
    const [minX, minY, maxX, maxY] = metadata.bounds;
    ctx.save();
    if (ocean) {
      // Keep shelf variation subtle against the deep-water base, not the zone ink.
      ctx.globalAlpha = .56;
      ctx.drawImage(ocean, fit.x + minX * fit.scale, fit.y - maxY * fit.scale,
        (maxX - minX) * fit.scale, (maxY - minY) * fit.scale);
    }
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = ocean ? .08 : .35;
    ctx.drawImage(image, fit.x + minX * fit.scale, fit.y - maxY * fit.scale,
      (maxX - minX) * fit.scale, (maxY - minY) * fit.scale);
    ctx.restore();
  }

  function drawBase(ctx, image, landMask, metadata, fit) {
    if (!image || !landMask || !metadata || !fit) return;
    const [minX, minY, maxX, maxY] = metadata.bounds;
    ctx.save();
    ctx.clip(landMask, 'evenodd');
    ctx.filter = 'brightness(.56) contrast(1.30) saturate(1.35)';
    ctx.drawImage(image, fit.x + minX * fit.scale, fit.y - maxY * fit.scale,
      (maxX - minX) * fit.scale, (maxY - minY) * fit.scale);
    ctx.restore();
  }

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
      if (tile.sourceBounds) {
        const source = tile.sourceBounds, width = tile.image.naturalWidth || tile.image.width, height = tile.image.naturalHeight || tile.image.height;
        if (!Array.isArray(source) || source.length !== 4 || !source.every(Number.isFinite) ||
            !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0 ||
            source[0] > b[0] || source[1] > b[1] || source[2] < b[2] || source[3] < b[3] ||
            source[2] <= source[0] || source[3] <= source[1]) continue;
      }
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
      for (const tile of selected) {
        if (!tile.sourceBounds) ctx.drawImage(tile.image, ...project(tile.bounds));
        else {
          const [sx0, sy0, sx1, sy1] = tile.sourceBounds, [x0, y0, x1, y1] = tile.bounds;
          const width = tile.image.naturalWidth || tile.image.width, height = tile.image.naturalHeight || tile.image.height;
          ctx.drawImage(tile.image, (x0 - sx0) / (sx1 - sx0) * width, (sy1 - y1) / (sy1 - sy0) * height,
            (x1 - x0) / (sx1 - sx0) * width, (y1 - y0) / (sy1 - sy0) * height, ...project(tile.bounds));
        }
      }
    }
    ctx.restore();
  }

  return { draw, drawBase, drawOcean };
});
