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
  function drawCanals(ctx, pixel, fit) {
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

    // Keep the 210 m gameplay geometry intact, but give each tile a minimum
    // 8 CSS-pixel ribbon so the corridor remains legible at Egypt-region zoom.
    const colors = ['#1f7897', '#37a2b9'];
    const ribbonWidth = 8 * pixel;
    canals.forEach((zone, index) => {
      if (!Array.isArray(zone.renderCenterline) || zone.renderCenterline.length < 2) return;
      const points = zone.renderCenterline.map(([x, y]) => MapGeometry.projectedToScreen(fit, x, y));
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.strokeStyle = colors[index % colors.length];
      ctx.lineWidth = ribbonWidth;
      ctx.stroke();
    });

    ctx.restore();
  }
  function drawCanalSeparators(ctx, pixel, fit) {
    const canals = zones.filter(zone => zone.region === 'Canal');
    if (canals.length < 2) return;
    const ribbonWidth = 8 * pixel;
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = '#f6df94';
    ctx.lineWidth = 2 * pixel;
    for (let index = 0; index < canals.length - 1; index++) {
      const previousLine = canals[index].renderCenterline;
      const nextLine = canals[index + 1].renderCenterline;
      if (!previousLine || previousLine.length < 2 || !nextLine || nextLine.length < 2) continue;
      const previous = previousLine.map(([x, y]) => MapGeometry.projectedToScreen(fit, x, y));
      const next = nextLine.map(([x, y]) => MapGeometry.projectedToScreen(fit, x, y));
      const joint = [(previous.at(-1).x + next[0].x) / 2, (previous.at(-1).y + next[0].y) / 2];
      const before = previous.at(-2), after = next[1];
      const dx = after.x - before.x, dy = after.y - before.y;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const half = ribbonWidth / 2;
      const nx = -dy / length * half, ny = dx / length * half;
      ctx.beginPath();
      ctx.moveTo(joint[0] - nx, joint[1] - ny);
      ctx.lineTo(joint[0] + nx, joint[1] + ny);
      ctx.stroke();
    }
    ctx.restore();
  }
  return { load, pick, draw, drawCanals, drawCanalSeparators };
})();
