/* Presentation-only map layers; no game or diplomatic rules. */
(function (root, factory) {
  const geometry = typeof module !== 'undefined' && module.exports ? require('./map-geometry') : root.MapGeometry;
  const api = factory(geometry);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MapDisplay = api;
})(typeof window !== 'undefined' ? window : null, function (MapGeometry) {
  'use strict';

  const terrain = { plains: '#718974', forest: '#53775e', jungle: '#466d52', desert: '#a8956c',
    mountains: '#877e6d', mountain: '#877e6d', hills: '#828a6d', tundra: '#9da99c', snow: '#b7c1bc', urban: '#8b8b7b' };
  const DIPLOMATIC = Object.freeze({ own: '#7fae80', other: '#a48677', unclaimed: '#a1aaa0' });
  function baseColor(type) { return terrain[String(type || '').toLowerCase()] || terrain.plains; }
  function overlayColor(mode, province, catalog, ownerId) {
    if (mode === 'country') return catalog[province.countryId]?.color || null;
    if (mode !== 'diplomatic') return null;
    const owner = typeof province.ownerId === 'string' ? province.ownerId.split('|')[0] : '';
    const me = typeof ownerId === 'string' ? ownerId.split('|')[0] : '';
    return !owner ? DIPLOMATIC.unclaimed : me && owner === me ? DIPLOMATIC.own : DIPLOMATIC.other;
  }
  function drawPassage(ctx, passage, fit, scale, blocked) {
    if (!Array.isArray(passage.displayEndpoints)) return;
    const points = [passage.displayEndpoints[0], passage.projected, passage.displayEndpoints[1]]
      .map(point => MapGeometry.projectedToScreen(fit, ...point));
    ctx.save();
    ctx.strokeStyle = blocked ? '#ff8178' : '#f5dc8c';
    ctx.lineWidth = 1.5 / scale;
    ctx.setLineDash([2 / scale, 4 / scale]);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.stroke(); ctx.restore();
  }
  return { DIPLOMATIC, baseColor, overlayColor, drawPassage };
});
