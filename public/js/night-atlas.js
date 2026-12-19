/* Projected detail and city lights. World coordinates enter; the canvas owns the camera. */
(function (root) {
  'use strict';
  const tiles = new Map(), sprites = new Map();
  let frame;
  function tilesFor(left, top, right, bottom) {
    const result = [];
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(16, bottom); y++) {
      for (let x = Math.max(0, Math.floor(left)); x < Math.min(32, right); x++) result.push([x, y]);
    }
    return result;
  }
  function detail(ctx, bounds, fit, view, redraw) {
    if (!bounds || view.scale < 4) return;
    const [west, south, east, north] = bounds;
    const x = fit.x + west * fit.scale, y = fit.y - north * fit.scale;
    const w = (east - west) * fit.scale / 32, h = (north - south) * fit.scale / 16;
    const u = (-view.x / view.scale - x) / w, v = (-view.y / view.scale - y) / h;
    for (const [col, row] of tilesFor(u, v, u + view.width / view.scale / w, v + view.height / view.scale / h)) {
      const key = `${col}-${row}`;
      let image = tiles.get(key);
      if (!image) {
        image = new Image();
        image.onload = () => {
          if (!frame) frame = requestAnimationFrame(() => { frame = null; redraw(); });
        };
        image.src = `/assets/terrain/atlas/${key}.webp`;
      }
      tiles.delete(key); tiles.set(key, image);
      if (tiles.size > 96) tiles.delete(tiles.keys().next().value);
      if (image.naturalWidth) ctx.drawImage(image, x + col*w, y + row*h, w + 0.6/view.scale, h + 0.6/view.scale);
    }
  }

  // Each tier adds irregular neighborhoods along curved arterial streets. Keeping
  // the existing lights fixed prevents the settlement jumping as it grows.
  function plan(id, population) {
    let seed = 7;
    for (const ch of id) seed = Math.imul(seed, 31) + ch.charCodeAt(0);
    function rand() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    const arms = Array.from({ length: 9 }, () => [rand() * Math.PI * 2, .38 + .62 * rand(), rand() - .5]);
    arms[0][1] = 1;
    const lights = [];
    for (let n = 1; n <= Math.min(population, 12); n++) {
      const radius = 2 + n * n * 1.25;
      const inner = n === 1 ? 0 : 2 + (n-1) ** 2 * 1.25;
      for (const [angle, length, bend] of arms) {
        for (let step = 0; step < 3*n; step++) {
          const r = (inner + (radius-inner) * step / (3*n)) * length;
          const a = angle + bend * Math.sin(r*.14) + .13 * (rand()-rand());
          const x = Math.cos(a)*r, y = Math.sin(a)*r;
          lights.push([x, y, .22 + rand()*.49]);
          for (let k = 0; k < n; k++) {
            const spread = 1 + .52*r;
            lights.push([x+(rand()-rand())*spread, y+(rand()-rand())*spread, .15 + rand()*.65]);
          }
        }
      }
    }
    return lights;
  }
  function glow(ctx, radius, colors) {
    const gradient = ctx.createRadialGradient(0,0,0,0,0,radius);
    for (const [stop, color] of colors) gradient.addColorStop(stop, color);
    ctx.fillStyle = gradient; ctx.fillRect(-radius, -radius, 2*radius, 2*radius);
  }
  function sprite(id, population) {
    const key = `${id}:${population}`;
    if (sprites.has(key)) return sprites.get(key);
    const image = document.createElement('canvas');
    image.width = image.height = 256;
    const c = image.getContext('2d');
    c.translate(128,128); c.scale(2,2);
    const n = Math.min(population, 6);
    glow(c, 6+n*n*1.35, [[0,'#ffb54dbc'], [.36,'#ffad392e'], [1,'#ff9b2400']]);
    for (const [x,y,b] of plan(id,n)) {
      c.fillStyle = b > .66 ? '#ffda82' : '#f28f30';
      c.globalAlpha = b;
      c.fillRect(x,y,b+.26,b+.18);
    }
    c.globalAlpha = 1;
    glow(c, 2+n, [[0,'#fffdec'], [.3,'#ffde82'], [.58,'#ffad3444'], [1,'#ffa52400']]);
    sprites.set(key, image);
    if (sprites.size > 180) sprites.delete(sprites.keys().next().value);
    return image;
  }
  // Fixed lots in the light sprite's coordinate system: x, ground y, half-width, height.
  // Append a row for each new tier. Losing population removes the newest lots first.
  const lots = [
    [[-3, 1, 1.5, 2], [2, -1, 1.5, 2.5], [1, 4, 1.5, 2]],
    [[-5, -3, 2, 3], [6, 3, 1.5, 2], [-4, 6, 1.5, 2]],
    [[0, -5, 2, 4], [-9, 2, 2, 3], [7, -4, 2, 3]],
    [[-7, -8, 2, 5], [5, 9, 2, 3], [-12, 8, 2, 2.5]],
    [[-14, -4, 2.5, 6], [12, -9, 2, 4], [-3, 13, 2, 3]],
    [[3, -11, 2.5, 8], [-19, 3, 2, 4], [12, 13, 2, 3]]
  ];
  const skylines = new Map();
  function buildings(population) {
    return lots.slice(0, Math.max(0, population)).flat();
  }
  function skyline(tier) {
    if (skylines.has(tier)) return skylines.get(tier);
    const image = document.createElement('canvas');
    image.width = image.height = 192;
    const c = image.getContext('2d');
    c.translate(96, 96); c.scale(4, 4);
    for (const [x,y,w,h] of buildings(tier).sort((a,b) => a[1]-b[1])) {
      c.save(); c.translate(x,y);
      c.fillStyle = '#09141da6'; c.fillRect(-w, -.5, 2*w+1, 1);
      c.transform(1, .38, 0, 1, 0, 0);
      c.fillStyle = '#624335'; c.fillRect(-w,-h,w,h);
      c.transform(1, -.76, 0, 1, 0, 0);
      c.fillStyle = '#1f2831'; c.fillRect(0,-h,w,h);
      c.fillStyle = '#ffd482';
      for (let floor = 1; floor < h; floor += 1.5) c.fillRect(.4,-floor,w-.85,.55);
      c.transform(1, .38, 0, 1, 0, -h);
      c.beginPath(); c.moveTo(-w,-.38*w); c.lineTo(0,-.76*w);
      c.lineTo(w,-.38*w); c.lineTo(0,0); c.closePath();
      c.fillStyle = h > 3 ? '#c1ab89' : '#c58358'; c.fill();
      c.restore();
    }
    skylines.set(tier,image);
    return image;
  }
  function cityScale(count, zoom) {
    return Math.min(2.2, zoom / 21) * (count > 6 ? Math.min(2, Math.sqrt(count / 6)) : 1);
  }
  function labelGap(count, zoom) {
    const reach = [0,5,8,11,14,17,21][Math.min(6,count)];
    return 6 + reach * cityScale(count, zoom);
  }
  function lights(ctx, view, provinces, paths, anchor, size) {
    if (view.scale < 3) return;
    const half = 64 * size * cityScale(6,view.scale);
    for (const [id,p] of Object.entries(provinces)) {
      if (!p.city || (!p.capital && view.scale < 5)) continue;
      const a = anchor(id);
      if (!a || !paths[id]) continue;
      const x = view.x + a.x * view.scale, y = view.y + a.y * view.scale;
      const margin = 2 * half * view.scale;
      if (x < -margin || x > view.width+margin || y < -margin || y > view.height+margin) continue;
      const count = root.cityPopulation(id,p);
      if (!count) continue;
      const radius = 64 * size * cityScale(count,view.scale);
      ctx.save(); ctx.clip(paths[id], 'evenodd');
      ctx.globalCompositeOperation = 'screen';
      const tier = Math.min(count, lots.length);
      ctx.drawImage(sprite(id,tier), a.x-radius, a.y-radius, radius*2, radius*2);
      if (view.scale > 8) {
        // Fade in at regional zoom without dimming the surrounding street lights.
        const extent = radius * 24/64;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(.9, (view.scale-8)/18);
        ctx.drawImage(skyline(tier), a.x-extent, a.y-extent, extent*2, extent*2);
      }
      ctx.restore();
    }
  }
  // Equal Earth meters, matching the basemap. Only draw labels clear of land.
  const seas = [
    [1346862,7075431,'Gulf of','Bothnia'], [1474219,6649272,'Baltic Sea'],
    [348950,7206213,'Norwegian','Sea'], [283995,6612693,'North Sea'],
    [-3096348,4696070,'North Atlantic'], [-3163709,-2543374,'South Atlantic'],
    [7665414,-1663141,'Indian Ocean'], [14695051,1536193,'Pacific Ocean'],
    [-12945844,-2168140,'Pacific Ocean'], [2833330,5251518,'Black Sea'],
    [1399519,4352308,'Mediterranean Sea']
  ];
  function waterNames(ctx, fit, view, pixel, mask) {
    if (view.scale < 4 || !mask) return;
    const boxes = [];
    ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = '#92c9dc';
    ctx.font = `italic ${14*pixel}px Georgia, serif`;
    for (const [east,north,...lines] of seas) {
      const x = fit.x+east*fit.scale, y = fit.y-north*fit.scale;
      const sx = view.x+x*view.scale, sy = view.y+y*view.scale;
      if (sx < 0 || sx > view.width || sy < 0 || sy > view.height) continue;
      const words = lines.map(line => line.split('').join('\u2009'));
      const width = Math.max(...words.map(line => ctx.measureText(line).width));
      const matrix = ctx.getTransform();
      if ([-.55,0,.55].some(d => ctx.isPointInPath(mask, matrix.a*(x+d*width)+matrix.e, matrix.d*y+matrix.f,'evenodd'))) continue;
      words.forEach((line,i) => ctx.fillText(line,x,y+i*18*pixel));
      const pad = pixel * view.scale;
      const half = width * view.scale / 2 + 5*pad;
      boxes.push({ left:sx-half, right:sx+half, top:sy-15*pad, bottom:sy+(words.length*18-12)*pad });
    }
    ctx.restore();
    return boxes;
  }
  const api = { detail, plan, buildings, labelGap, lights, tilesFor, waterNames };
  if (root) root.NightAtlas = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : null);
