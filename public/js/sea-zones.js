// Water remains separate from the infantry graph and land economy.
window.SeaZones = (() => {
  let zones = [];
  async function load(fit, makePath, redraw) {
    const response = await fetch('/assets/sea-zones.json');
    if (!response.ok) return;
    const data = await response.json();
    if (fit !== previewFit) return;
    zones = data.map(zone => ({ ...zone, path: makePath(zone.geometry, zone.id) }));
    redraw();
  }
  function pick(screen) {
    const point = MapViewport.screenToWorld(viewport, screen.x, screen.y);
    const xy = MapGeometry.screenToProjected(previewFit, point.x, point.y);
    return zones.find(z => intersects(z.id, point.x, point.y, point.x, point.y) &&
      MapGeometry.geometryContains(z.geometry, xy.x, xy.y)) || null;
  }
  function draw(ctx, view, pixel, selected, borders) {
    if (!zones.length) return;
    const { x, y, width, height, scale } = view;
    ctx.save();
    ctx.strokeStyle = '#9dc6d542';
    ctx.lineWidth = .65 * pixel;
    ctx.setLineDash([5 * pixel, 6 * pixel]);
    for (const zone of zones) {
      if (!intersects(zone.id, -x/scale, -y/scale, (width-x)/scale, (height-y)/scale)) continue;
      if (zone === selected) {
        ctx.save();
        ctx.fillStyle = '#59b8ec35'; ctx.fill(zone.path, 'evenodd');
        ctx.setLineDash([]); ctx.strokeStyle = '#efd292'; ctx.lineWidth = 1.3 * pixel;
        ctx.stroke(zone.path); ctx.restore();
      } else if (borders && scale >= 5) ctx.stroke(zone.path);
    }
    ctx.restore();
  }
  function drawCanals(ctx, pixel) {
    const canals = zones.filter(zone => zone.region === 'Canal');
    if (!canals.length) return;
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.fillStyle = '#267f9a';
    ctx.strokeStyle = '#d5f0e2d9';
    ctx.lineWidth = 1.2 * pixel;
    for (const zone of canals) {
      ctx.fill(zone.path, 'evenodd');
      ctx.stroke(zone.path);
    }
    ctx.restore();
  }
  return { load, pick, draw, drawCanals };
})();
