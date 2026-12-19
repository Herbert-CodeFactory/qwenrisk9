/* Marker layout uses the existing map projection and camera coordinates. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.UnitMarkers = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function timedWaypoints(movement, project) {
    const source = movement && movement.waypoints;
    if (!Array.isArray(source) || source.length < 2 || typeof project !== 'function' ||
        source[0]?.at !== movement.startedAt || source[source.length - 1]?.at !== movement.arrivesAt) return null;
    const points = [];
    for (const point of source) {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isSafeInteger(point.at) ||
          (points.length && point.at <= points[points.length - 1].at)) return null;
      const p = project(point);
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
      points.push({ x: p.x, y: p.y, at: point.at });
    }
    return points;
  }

  function layoutMarkers(units, getAnchor, viewport, now, logicalPerCssPixel, projectWaypoint, getWaypoint) {
    const groups = new Map();
    const factor = Number.isFinite(logicalPerCssPixel) && logicalPerCssPixel > 0 ? logicalPerCssPixel : 1;
    for (const unit of units || []) {
      if (!unit || !unit.id || !unit.provinceId || (typeof unit.hp === 'number' && unit.hp <= 0)) continue;
      const start = getAnchor(unit.provinceId);
      if (!start) continue;
      let x = start.x, y = start.y;
      const moving = unit.status === 'moving' && unit.movement;
      if (moving) {
        const end = getAnchor(unit.movement.to);
        const path = timedWaypoints(unit.movement, projectWaypoint);
        if (path) {
          let index = 1;
          while (index < path.length - 1 && now >= path[index].at) index++;
          const a = path[index - 1], b = path[index];
          const fraction = Math.max(0, Math.min(1, (now - a.at) / (b.at - a.at)));
          x = a.x + (b.x - a.x) * fraction;
          y = a.y + (b.y - a.y) * fraction;
        } else if (end && unit.movement.waypoints === undefined) {
          const duration = unit.movement.arrivesAt - unit.movement.startedAt;
          const fraction = duration > 0 ? Math.max(0, Math.min(1, (now - unit.movement.startedAt) / duration)) : 1;
          const waypoint = getWaypoint?.(unit.movement.from, unit.movement.to);
          if (waypoint) {
            const first = Math.hypot(waypoint.x - start.x, waypoint.y - start.y);
            const second = Math.hypot(end.x - waypoint.x, end.y - waypoint.y);
            const split = first + second > 0 ? first / (first + second) : 0;
            const from = fraction < split ? start : waypoint;
            const to = fraction < split ? waypoint : end;
            const progress = fraction < split ? fraction / split : (fraction - split) / (1 - split || 1);
            x = from.x + (to.x - from.x) * progress;
            y = from.y + (to.y - from.y) * progress;
          } else {
            x += (end.x - x) * fraction;
            y += (end.y - y) * fraction;
          }
        }
      }
      const key = JSON.stringify([unit.provinceId, unit.ownerId, moving ? unit.id : null]);
      if (!groups.has(key)) groups.set(key, { provinceId: unit.provinceId, ownerId: unit.ownerId, moving: !!moving, x: viewport.x + x * viewport.scale, y: viewport.y + y * viewport.scale, unitIds: [], typeIds: [] });
      groups.get(key).unitIds.push(unit.id);
      const type = unit.typeId || unit.type || 'unknown';
      if (!groups.get(key).typeIds.includes(type)) groups.get(key).typeIds.push(type);
    }
    const markers = Array.from(groups.values());
    for (const marker of markers) marker.unitIds.sort();
    const stationary = new Map();
    for (const marker of markers) {
      if (marker.moving) continue;
      if (!stationary.has(marker.provinceId)) stationary.set(marker.provinceId, []);
      stationary.get(marker.provinceId).push(marker);
    }
    for (const stack of stationary.values()) {
      stack.sort((a, b) => String(a.ownerId).localeCompare(String(b.ownerId)));
      stack.forEach((marker, index) => { marker.x += (index - (stack.length - 1) / 2) * 40 * factor; });
    }
    for (const marker of markers) {
      marker.left = marker.x - 18 * factor;
      marker.right = marker.x + 18 * factor;
      marker.top = marker.y - 40 * factor;
      marker.bottom = marker.y + 5 * factor;
    }
    return markers;
  }

  function hitMarker(markers, x, y) {
    for (let i = markers.length - 1; i >= 0; i--) {
      const marker = markers[i];
      if (x >= marker.left && x <= marker.right && y >= marker.top && y <= marker.bottom) return marker;
    }
    return null;
  }

  function markersInRect(markers, start, end) {
    const left = Math.min(start.x, end.x), right = Math.max(start.x, end.x);
    const top = Math.min(start.y, end.y), bottom = Math.max(start.y, end.y);
    return markers.filter(marker => marker.right >= left && marker.left <= right && marker.bottom >= top && marker.top <= bottom);
  }

  function movementPath(marker, unit, getAnchor, viewport, now, projectWaypoint, getWaypoint) {
    if (!marker || !unit || unit.status !== 'moving' || !unit.movement) return [];
    const path = timedWaypoints(unit.movement, projectWaypoint);
    if (!path && unit.movement.waypoints !== undefined) return [];
    const destinations = path ? [] :
      [unit.movement.to, ...(Array.isArray(unit.movement.remaining) ? unit.movement.remaining : [])];
    const points = [{ x: marker.x, y: marker.y }];
    if (path) {
      for (const point of path) {
        if (point.at > now) points.push({ x: viewport.x + point.x * viewport.scale, y: viewport.y + point.y * viewport.scale });
      }
      let previous = path[path.length - 1];
      const remaining = Array.isArray(unit.movement.remaining) ? unit.movement.remaining : [];
      const future = unit.movement.remainingWaypoints;
      if (Array.isArray(future) && future.length === remaining.length) for (const leg of future) {
        if (!Array.isArray(leg) || !leg.length) break;
        const projected = timedWaypoints({ waypoints: leg, startedAt: previous.at, arrivesAt: leg[leg.length - 1]?.at }, projectWaypoint);
        if (!projected || projected[0].x !== previous.x || projected[0].y !== previous.y) break;
        for (const point of projected.slice(1)) points.push({ x: viewport.x + point.x * viewport.scale, y: viewport.y + point.y * viewport.scale });
        previous = projected[projected.length - 1];
      }
    }
    let from = unit.movement.from;
    for (const id of destinations) {
      const anchor = getAnchor(id);
      if (!anchor) break;
      const waypoint = getWaypoint?.(from, id);
      if (waypoint && (from !== unit.movement.from || Math.hypot(marker.x - (viewport.x + anchor.x * viewport.scale), marker.y - (viewport.y + anchor.y * viewport.scale)) > Math.hypot(waypoint.x - anchor.x, waypoint.y - anchor.y) * viewport.scale)) {
        points.push({ x: viewport.x + waypoint.x * viewport.scale, y: viewport.y + waypoint.y * viewport.scale });
      }
      from = id;
      points.push({ x: viewport.x + anchor.x * viewport.scale, y: viewport.y + anchor.y * viewport.scale });
    }
    return points.length > 1 ? points : [];
  }

  function drawBanner(ctx, marker, scale, friendly) {
    const x = marker.x, y = marker.y, s = scale;
    ctx.save();
    ctx.strokeStyle = '#d9e3da'; ctx.lineWidth = s;
    ctx.beginPath(); ctx.moveTo(x, y - 10 * s); ctx.lineTo(x, y - 25 * s); ctx.stroke();
    ctx.fillStyle = friendly ? '#365d50' : '#704a43';
    ctx.fillRect(x - 17 * s, y - 39 * s, 34 * s, 14 * s);
    ctx.strokeStyle = '#d9e3da'; ctx.strokeRect(x - 17 * s, y - 39 * s, 34 * s, 14 * s);
    if (marker.typeIds.length === 1 && marker.typeIds[0] === 'infantry') {
      ctx.beginPath();
      ctx.moveTo(x - 12 * s, y - 36 * s); ctx.lineTo(x - 3 * s, y - 28 * s);
      ctx.moveTo(x - 3 * s, y - 36 * s); ctx.lineTo(x - 12 * s, y - 28 * s); ctx.stroke();
    } else {
      ctx.fillStyle = '#f2f4eb'; ctx.font = `bold ${9 * s}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', x - 8 * s, y - 32 * s);
    }
    ctx.fillStyle = '#f2f4eb'; ctx.font = `bold ${10 * s}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(marker.unitIds.length), x + 8 * s, y - 32 * s);
    ctx.restore();
  }

  return { layoutMarkers, hitMarker, markersInRect, movementPath, drawBanner };
});
