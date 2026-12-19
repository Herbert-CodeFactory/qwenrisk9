/* Decorative relief: the same land polygons cast a small screen-space shadow. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MapDepth = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function drawLandShadow(ctx, paths, scale) {
    ctx.save();
    ctx.translate(0, 3 / scale);
    ctx.fillStyle = 'rgba(1, 21, 33, 0.16)';
    for (const path of Object.values(paths)) ctx.fill(path, 'evenodd');
    ctx.restore();
  }

  return { drawLandShadow };
});
