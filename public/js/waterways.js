// Natural Earth projected coordinates. These paths affect rendering, never routing.
(function (root) {
  'use strict';
  let features, loading, projection;
  function paths(fit, view, pixel, redraw) {
    if (view.scale < 5) return [];
    if (!loading) {
      loading = fetch('/assets/terrain/waterways.json').then(response => {
        if (!response.ok) throw new Error('Waterways unavailable');
        return response.json();
      }).then(data => {
        features = data.map(([bounds,rank,lines]) => ({bounds,rank,lines}));
        requestAnimationFrame(redraw);
      }).catch(() => { features = []; }); // Retain the raster water fallback.
    }
    if (!features) return [];
    if (projection !== fit) {
      for (const f of features) f.path = null;
      projection = fit;
    }
    const left = -view.x/view.scale, top = -view.y/view.scale;
    const right = left + view.width/view.scale, bottom = top + view.height/view.scale;
    const result = [];
    const x = n => fit.x + n*fit.scale, y = n => fit.y - n*fit.scale;
    for (const f of features) {
      const [west,south,east,north] = f.bounds;
      const pad = 300*pixel;
      if (x(east)<left-pad || x(west)>right+pad || y(south)<top-pad || y(north)>bottom+pad) continue;
      if (f.rank > view.scale*.8) continue;
      if (!f.path) {
        const path = new Path2D();
        for (const line of f.lines) {
          path.moveTo(x(line[0]),y(line[1]));
          for (let i=2; i<line.length; i+=2) {
            const u = x(line[i]), v = y(line[i+1]);
            if (f.rank < 0 || i+2 === line.length) path.lineTo(u,v);
            else {
              // Round bends without moving endpoints at tributary junctions.
              path.lineTo(.8*u+.2*x(line[i-2]),.8*v+.2*y(line[i-1]));
              path.quadraticCurveTo(u,v,.8*u+.2*x(line[i+2]),.8*v+.2*y(line[i+3]));
            }
          }
          if (f.rank < 0) path.closePath();
        }
        f.path = path;
      }
      const width = riverWidth(f.rank, view.scale, pixel);
      result.push({path:f.path, lake:f.rank<0, width, left:x(west), right:x(east), top:y(north), bottom:y(south)});
    }
    return result;
  }
  function riverWidth(rank, zoom, pixel) {
    return Math.max(.85, (11-rank)*zoom*.012)*pixel*1.2;
  }
  function paint(c, features, pixel, exclusion = false) {
    c.save(); c.lineJoin = c.lineCap = 'round';
    if (exclusion) c.globalCompositeOperation = 'destination-out';
    // Complete each bank pass before the channels so tributaries join cleanly.
    const passes = exclusion ? [[3,'#000']] : [[1,'#213e46a8'],[0,'#42788b'],[-1.6,'#215369']];
    for (const [extra,color] of passes) {
      c.strokeStyle = color;
      for (const {path,lake,width} of features) {
        if (lake || (extra<0 && width <= 2*pixel)) continue;
        c.lineWidth = width+extra*pixel; c.stroke(path);
      }
    }
    for (const {path,lake} of features) {
      if (!lake) continue;
      c.fillStyle = '#19465e'; c.fill(path,'evenodd');
      c.strokeStyle = exclusion ? '#000' : '#61949e9c'; c.lineWidth = exclusion ? 2*pixel : .7*pixel; c.stroke(path);
    }
    c.restore();
  }
  function draw(ctx,fit,view,pixel,land,redraw) {
    const visible = paths(fit,view,pixel,redraw);
    if (visible.length) {
      ctx.save(); ctx.clip(land,'evenodd'); paint(ctx,visible,pixel); ctx.restore();
    }
    return visible;
  }
  root.Waterways = {draw,paint,riverWidth};
})(window);
