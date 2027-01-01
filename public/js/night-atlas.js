/* Projected detail and city lights. World coordinates enter; the canvas owns the camera. */
(function (root) {
  'use strict';
  const tiles = new Map(), sprites = new Map();
  const study = root?.location?.search?.split(/[?&]/).includes('atlas=study');
  const baseline = root?.location?.search?.split(/[?&]/).includes('atlas=lc100');
  let classified = !!root?.fetch && !study && !root.location?.search?.split(/[?&]/).includes('atlas=legacy');
  const studyCache = new Map();
  const studyFootprints = new WeakMap();
  function studyTiles(left, top, right, bottom) {
    const result = [];
    for (const [x,y] of [[65,4],[64,8],[63,18],[39,31]]) {
      for (let j = Math.max(y, Math.floor(top)); j < Math.min(y+4, bottom); j++) {
        for (let i = Math.max(x, Math.floor(left)); i < Math.min(x+6, right); i++) result.push([i,j]);
      }
    }
    return result;
  }
  let frame;
  function tilesFor(left, top, right, bottom) {
    const result = [];
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(16, bottom); y++) {
      for (let x = Math.max(0, Math.floor(left)); x < Math.min(32, right); x++) result.push([x, y]);
    }
    return result;
  }
  // Use green as a luminance proxy; leave alpha and the outer texel ring intact.
  function sharpen(data, width) {
    const stride = 4*width;
    const source = data.slice();
    for (let row = stride; row < data.length-stride; row += stride) {
      for (let i = row+4; i < row+stride-4; i += 4) {
        const g = i+1;
        const average = (source[g-4]+source[g+4]+source[g-stride]+source[g+stride]) / 4;
        const delta = Math.max(-6, Math.min(6, (source[g]-average)*.26));
        data[i] += delta; data[g] += delta; data[i+2] += delta;
      }
    }
  }
  const crisp = new Map();
  // Inland water is baked into the atlas but is not cut out of every province.
  function waterRuns(data,width,rect) {
    for (let row = 0; row < data.length; row += width*4) {
      let start = -1;
      for (let x = 0; x <= width; x++) {
        const i = row + x*4;
        if (x < width && data[i+2] > data[i+1]+10 && data[i+2] > data[i]+28) {
          if (start < 0) start = x;
        } else if (start >= 0) {
          rect(start,row/(width*4),x-start,1);
          start = -1;
        }
      }
    }
  }
  // The atlas already has baked hillshade. Roll off the clipped extremes
  // separately from the green midtones; don't remap blue inland water.
  function grade(data) {
    for (let i=0; i<data.length; i+=4) {
      const r = data[i], g = data[i+1], b = data[i+2];
      if (b > g+10 && b > r+28) continue;
      const shadow = Math.max(0, 40-g);
      const snow = Math.max(0, g-125);
      const vegetation = Math.min(1, Math.max(0, (g-r-11)/23));
      // Separate open and wooded greens by hue. Bright sunlit slopes alone
      // should not turn into yellow fields or amplify the baked ridges.
      const meadow = vegetation * Math.min(1, Math.max(0, (r - .33*g)/28));
      const forest = vegetation - meadow;
      // The baked atlas compresses wooded land into similar greens across
      // continents. Use the remaining channel variation, not country IDs.
      const canopy = forest * Math.max(-1, Math.min(1, (g-r-42)/9));
      const dry = Math.min(1, Math.max(0, (r-g+12)/16)) * Math.min(1, Math.max(0, (g-b-3)/12));
      const sand = Math.min(1, Math.max(0, (r-g-4)/13)) * Math.min(1, Math.max(0, (r-b-6)/18));
      const shade = Math.max(-12, Math.min(12, (60-g)*.25)) * forest
        + Math.max(-10, Math.min(10, (85-g)*.32)) * meadow;
      data[i] = r + .21*shadow - .59*snow + 56*meadow + 21*forest - 12*canopy + 33*dry + 16*sand + shade;
      data[i+1] = g + .35*shadow - .56*snow + 9*meadow - 2*forest + 8*dry + 6*sand + shade;
      data[i+2] = b + .53*shadow - .52*snow - 9*vegetation + 5*canopy - 16*dry - 14*sand + shade;
    }
  }
  function sharpened(key, image) {
    if (crisp.has(key)) {
      const cached = crisp.get(key);
      crisp.delete(key); crisp.set(key, cached);
      return cached;
    }
    const tile = document.createElement('canvas');
    tile.width = image.naturalWidth; tile.height = image.naturalHeight;
    const c = tile.getContext('2d');
    c.drawImage(image,0,0);
    const pixels = c.getImageData(0,0,tile.width,tile.height);
    const water = new Path2D();
    waterRuns(pixels.data,tile.width,water.rect.bind(water));
    sharpen(pixels.data,tile.width);
    grade(pixels.data);
    c.putImageData(pixels,0,0);
    const entry = {tile,water};
    crisp.set(key,entry);
    // At 12x the padded viewport can span five columns and four rows.
    if (crisp.size > 24) crisp.delete(crisp.keys().next().value);
    return entry;
  }
  function closeWeight(zoom) {
    const t = Math.max(0, Math.min(1, (zoom-19)/28));
    return t*t*(3-2*t);
  }
  // Crossfade fixed world-space scales rather than stretching one grain layer.
  function detailBands(zoom) {
    const level = Math.max(0, Math.min(2, Math.log2(zoom/15)));
    const strength = (.12 - .095*closeWeight(zoom)) * Math.max(0, Math.min(1, (zoom-5)/12));
    return [1024, 2464, 5824].map((density,i) => ({
      density, opacity: strength * Math.max(0, 1-Math.abs(level-i))
    })).filter(band => band.opacity > 0);
  }
  let surface, pattern;
  function ground(ctx, bounds, fit, view, redraw, mask, water) {
    if (classified || !mask || !bounds || view.scale <= 5) return;
    if (!surface) {
      surface = new Image();
      surface.onload = () => requestAnimationFrame(redraw);
      surface.src = '/assets/terrain/surface.webp';
    }
    if (!surface.complete || !surface.naturalWidth) return;
    pattern ||= ctx.createPattern(surface,'repeat');
    const [west,south,east,north] = bounds;
    const w = (east-west)*fit.scale, h = (north-south)*fit.scale;
    ctx.save(); ctx.clip(mask,'evenodd');
    if (water) ctx.clip(water,'evenodd');
    const outsideStudy = studyFootprints.get(water);
    if (outsideStudy) ctx.clip(outsideStudy,'evenodd');
    ctx.translate(fit.x+west*fit.scale,fit.y-north*fit.scale);
    ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = pattern;
    for (const { density,opacity } of detailBands(view.scale)) {
      const step = w/(32*density);
      ctx.save(); ctx.scale(step,step); ctx.globalAlpha = opacity;
      ctx.fillRect(0,0,w/step,h/step); ctx.restore();
    }
    ctx.restore();
  }
  const waterTiles = new WeakMap();
  const closeTiles = new Map();
  function loadTile(cache, folder, key, limit, redraw) {
    let image = cache.get(key);
    if (!image) {
      image = new Image();
      image.onload = () => {
        if (!frame) frame = requestAnimationFrame(() => { frame = null; redraw(); });
      };
      image.src = `/assets/terrain/${folder}/${key}.webp`;
    }
    cache.delete(key); cache.set(key, image);
    if (cache.size > limit) cache.delete(cache.keys().next().value);
    return image.complete && image.naturalWidth ? image : null;
  }
  function tileEdge(origin, step, index, scale, offset) {
    return (Math.round((origin + index*step)*scale + offset) - offset) / scale;
  }
  // Width in backing pixels includes camera scale, canvas fit and DPR.
  function displayLevels(width) {
    function fade(start,end) {
      const t = Math.max(0, Math.min(1,(width-start)/(end-start)));
      return t*t*(3-2*t);
    }
    return [fade(2400,5000),fade(7000,12500),fade(26500,43000)];
  }
  function worldLevel(zoom) {
    const t = Math.max(0, Math.min(1,(zoom-7)/5));
    return [t*t*(3-2*t),closeWeight(zoom)];
  }
  function worldTiles(rows,left,top,right,bottom,step) {
    const result = [];
    for (let j=Math.max(0,Math.floor(top)); j<Math.min(rows.length/step,bottom); j++) {
      for (let i=Math.max(0,Math.floor(left)); i<Math.min(rows[0].length/step,right); i++) {
        for (let k=j*step; k<Math.min(rows.length,(j+1)*step); k++) {
          if (rows[k].slice(i*step,(i+1)*step).includes('1')) {
            result.push([i,j]); break;
          }
        }
      }
    }
    return result;
  }
  const worldCache = new Map();
  let coverage, overview;
  function world(ctx, bounds, fit, view, redraw, land, quick) {
    const fail = () => {
      if (!classified) return;
      classified = false; worldCache.clear(); overview = null; redraw();
    };
    const ready = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = null; redraw(); });
    };
    const image = key => {
      const img = new Image();
      img.decoding = 'async'; img.onload = ready; img.onerror = fail;
      img.src = `/assets/terrain/lc100/${key}.webp`;
      return img;
    };
    if (!overview) {
      overview = image(baseline ? 'world' : 'overview');
      root.fetch('/assets/terrain/lc100/coverage.json').then(r => r.json()).then(rows => {
        if (!Array.isArray(rows) || rows.length!==64 || !rows.every(row=>/^[01]{128}$/.test(row))) return fail();
        coverage = rows; ready();
      }).catch(fail);
    }
    const [west,south,east,north] = bounds;
    const x = fit.x+west*fit.scale, y = fit.y-north*fit.scale;
    const w = (east-west)*fit.scale/32, h = (north-south)*fit.scale/16;
    const m = ctx.getTransform();
    const ex = i => tileEdge(x,w,i,m.a,m.e), ey = j => tileEdge(y,h,j,m.d,m.f);
    const u = (-view.x/view.scale-x)/w, v = (-view.y/view.scale-y)/h;
    const endU = u+view.width/view.scale/w, endV = v+view.height/view.scale/h;
    const [strategic,mid,fine] = baseline ? [0,...worldLevel(view.scale)] : displayLevels(w*32*m.a);
    const dry = !quick && view.scale>=12 ? new Path2D() : null;
    if (dry) {
      dry.rect(x,y,w*32,h*16); waterTiles.set(dry,[]);
    }
    ctx.save();
    if (land) ctx.clip(land,'evenodd');
    ctx.globalAlpha = 1;
    if (!baseline) ctx.imageSmoothingQuality = 'medium';
    if (overview.naturalWidth) ctx.drawImage(overview,x,y,w*32,h*16);
    // Pin the visible set through the whole pass: never evict a pending visible
    // request and reload it on each onload when crossing a zoom threshold.
    const visible = new Set();
    function tile(key) {
      visible.add(key);
      const entry = worldCache.get(key) || {img:image(key)};
      worldCache.delete(key); worldCache.set(key,entry);
      return entry.img.naturalWidth ? entry : null;
    }
    function level(folder, factor, alpha) {
      const placement = folder === 'mid' || folder === 'regional';
      if (!coverage || (!alpha && !(placement && dry))) return;
      ctx.globalAlpha = alpha;
      const cells = worldTiles(coverage,u*factor,v*factor,endU*factor,endV*factor,4/factor);
      for (const [i,j] of cells) {
        const key = `${i}-${j}`;
        const entry = alpha && tile(`${folder}/${key}`);
        if (entry) {
          const dx=ex(i/factor), dy=ey(j/factor);
          ctx.drawImage(entry.img,dx,dy,ex((i+1)/factor)-dx,ey((j+1)/factor)-dy);
        }
        if (!placement || !dry) continue;
        const lot = tile(`lots/${key}`);
        if (!lot) continue;
        if (!lot.water) {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 640;
          const c = canvas.getContext('2d');
          c.drawImage(lot.img,0,0);
          const pixels = c.getImageData(0,0,640,640).data;
          // Lossless blue is the original water bit. Red retains the slope.
          for (let k=0;k<pixels.length;k+=4) pixels[k]=pixels[k+1]=0;
          lot.water = new Path2D();
          waterRuns(pixels,640,lot.water.rect.bind(lot.water));
        }
        const left=x+i*w, top=y+j*h, transform={a:w/640,d:h/640,e:left,f:top};
        dry.addPath(lot.water,transform);
        waterTiles.get(dry).push({key:'lc'+key,left,top,right:left+w,bottom:top+h,
          water:lot.water,transform,fine:closeWeight(view.scale) ? lot.img : null});
      }
    }
    if (mid < 1) level('strategic',.5,strategic);
    level(baseline ? 'mid' : 'regional',1,mid);
    if (!quick) level('fine',4,fine);
    for (const key of worldCache.keys()) {
      if (worldCache.size<=32) break;
      if (!visible.has(key)) worldCache.delete(key);
    }
    ctx.restore();
    return dry;
  }
  function detail(ctx, bounds, fit, view, redraw, land, quick = false) {
    if (bounds && classified) return world(ctx,bounds,fit,view,redraw,land,quick);
    if (!bounds || view.scale < 4) return;
    const [west, south, east, north] = bounds;
    const x = fit.x + west * fit.scale, y = fit.y - north * fit.scale;
    const w = (east - west) * fit.scale / 32, h = (north - south) * fit.scale / 16;
    const u = (-view.x / view.scale - x) / w, v = (-view.y / view.scale - y) / h;
    const dry = !quick && view.scale >= 12 ? new Path2D() : null;
    if (dry) {
      dry.rect(x,y,w*32,h*16);
      waterTiles.set(dry, []);
    }
    ctx.save();
    // Let Natural Earth supply broad land colours. The atlas already has
    // high-contrast baked relief, so introduce it gradually above world zoom.
    if (land) ctx.clip(land,'evenodd');
    ctx.globalAlpha = quick ? .78 : .74 * Math.min(1, (view.scale-4)/5);
    // Both sides of a translucent tile join must end at one device pixel
    // boundary. Overdraw darkens a strip; fractional gaps expose the base.
    const matrix = ctx.getTransform();
    const edgeX = col => tileEdge(x,w,col,matrix.a,matrix.e);
    const edgeY = row => tileEdge(y,h,row,matrix.d,matrix.f);
    const weight = quick ? 0 : closeWeight(view.scale);
    const close = [];
    for (const [col, row] of tilesFor(u, v, u + view.width / view.scale / w, v + view.height / view.scale / h)) {
      const key = `${col}-${row}`;
      const image = loadTile(tiles,'atlas',key,128,redraw);
      const fine = weight && loadTile(closeTiles,'close',key,16,redraw);
      if (!image) continue;
      const entry = dry && sharpened(key,image);
      const left = x+col*w, top = y+row*h;
      if (dry) {
        const transform = {a:w/image.naturalWidth,d:h/image.naturalHeight,e:left,f:top};
        dry.addPath(entry.water,transform);
        waterTiles.get(dry).push({key,left,top,right:left+w,bottom:top+h,water:entry.water,transform,fine});
      }
      const dx = edgeX(col), dy = edgeY(row);
      const rect = [dx,dy,edgeX(col+1)-dx,edgeY(row+1)-dy];
      ctx.drawImage(entry ? entry.tile : image, ...rect);
      if (fine) close.push({fine,rect});
    }
    // Clip only after assembling all the water paths. The bottom quarter-size
    // quadrants contain slope data and must never appear as terrain.
    if (close.length) {
      ctx.save();
      ctx.clip(dry,'evenodd'); ctx.globalAlpha = .94*weight;
      ctx.imageSmoothingQuality = 'high';
      for (const {fine,rect} of close) ctx.drawImage(fine,0,0,1280,1280,...rect);
      ctx.restore();
    }
    // Review only: retain the original water and settlement inputs, not the
    // RGB grading pass. Draw before country fills, borders and city lights.
    if (study && dry && view.scale > 18) {
      ctx.clip(dry,'evenodd');
      ctx.globalAlpha = .97 * Math.min(1, (view.scale-18)/9);
      ctx.imageSmoothingQuality = 'high';
      const visible = studyTiles(4*u,4*v,4*(u+view.width/view.scale/w),4*(v+view.height/view.scale/h));
      const outside = new Path2D();
      outside.rect(x,y,w*32,h*16);
      for (const [i,j] of visible) {
        const tile = loadTile(studyCache,'biome-study',`${i}-${j}`,48,redraw);
        if (!tile) continue;
        const left = edgeX(i/4), top = edgeY(j/4);
        const width = edgeX((i+1)/4)-left, height = edgeY((j+1)/4)-top;
        ctx.drawImage(tile,left,top,width,height);
        outside.rect(left,top,width,height);
      }
      studyFootprints.set(dry,outside);
    }
    ctx.restore();
    return dry;
  }

  // Each tier adds irregular neighborhoods along curved arterial streets. Keeping
  // the existing lights fixed prevents the settlement jumping as it grows.
  function plan(id, population, streets) {
    let seed = 7;
    for (const ch of id) seed = Math.imul(seed, 31) + ch.charCodeAt(0);
    function rand() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    const arms = Array.from({ length: 9 }, () => [rand() * Math.PI * 2, .38 + .62 * rand(), rand() - .5]);
    arms[0][1] = 1;
    const lights = [];
    for (let n = 1; n <= Math.min(population, 12); n++) {
      const radius = 1 + n*3 + n*n*.77;
      const inner = n === 1 ? 0 : 1 + (n-1)*3 + (n-1)**2*.77;
      for (const [i, [angle, length, bend]] of arms.entries()) {
        const street = streets && n > 1 ? [streets[(n-2)*arms.length+i].at(-1)] : [];
        if (streets) streets.push(street);
        for (let step = 0; step < 3*n; step++) {
          const r = (inner + (radius-inner) * step / (3*n)) * length;
          const a = angle + bend * Math.sin(r*.14) + .13 * (rand()-rand());
          const x = Math.cos(a)*r, y = Math.sin(a)*r;
          if (streets && (step%3 === 0 || step === 3*n-1)) street.push([x,y]);
          lights.push([x, y, .22 + rand()*.49]);
          for (let k = 0; k < n; k++) {
            const spread = 1 + .38*r;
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
    const streets = [];
    const lights = plan(id,n,streets);
    glow(c, 5+n*n*.95, [[0,'#ffac375c'], [.36,'#ff972912'], [1,'#ff9b2400']]);
    c.beginPath();
    for (const road of streets) {
      c.moveTo(...road[0]);
      for (let i=1; i<road.length; i++) c.lineTo(...road[i]);
    }
    c.lineWidth = 1.25; c.strokeStyle = '#312720aa'; c.stroke();
    c.lineWidth = .48; c.strokeStyle = '#ffd578dd'; c.stroke();
    for (const [x,y,b] of lights) {
      c.fillStyle = b > .66 ? '#ffe99a' : '#e57921';
      c.globalAlpha = b > .66 ? .96 : b*.58;
      c.fillRect(x,y,b+.32,b+.11);
    }
    c.globalAlpha = 1;
    glow(c, 2+n*.85, [[0,'#fff5cf'], [.35,'#ffde82e0'], [.62,'#ffad3433'], [1,'#ffa52400']]);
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
  // Orthographic projection: two street axes on the ground, z straight up.
  function projectLot([x,y,w,h]) {
    const angle = .62 + .18*Math.sin(x*5+y);
    const a = Math.cos(angle), b = Math.sin(angle);
    const point = (u,v,z) => [x+a*u-b*v, y+.62*(b*u+a*v)-z];
    const r = w*.82, d = w*.62;
    const corners = z => [[-r,-d],[r,-d],[r,d],[-r,d]].map(([u,v]) => point(u,v,z));
    const base = corners(0), eaves = corners(h);
    const peak = h + (h <= 4 ? .68*w : 0);
    return { base, eaves, ridge: [point(-r,0,peak),point(r,0,peak)],
      shadow: base.map(([u,v]) => [u+h*.83,v+h*.52]), h, w, x, y, point };
  }
  function face(c, color, ...vertices) {
    c.beginPath(); c.moveTo(...vertices[0]);
    for (const p of vertices.slice(1)) c.lineTo(...p);
    c.closePath(); c.fillStyle = color; c.fill();
  }
  function drawHouse(c, { base, eaves, ridge, point, h, w, x, y }) {
    const [back,right,front,left] = eaves;
    const wall = c.createLinearGradient(x,y-h,x,y);
    wall.addColorStop(0,'#69584a'); wall.addColorStop(.24,'#c39d78'); wall.addColorStop(1,'#59493a');
    face(c,wall,base[3],base[2],front,left);
    face(c,'#253038',base[2],base[1],right,ridge[1],front);
    // Alternate lit and dark windows along both wall planes.
    for (let floor = .5; floor < h-.4; floor += 1.15) {
      for (let i = -1; i <= 1; i++) {
        const u = i*w*.46, v = i*w*.35;
        const lit = Math.sin(x+floor*7+i*2+y) > -.28;
        const color = lit ? '#ffd486' : '#26343d';
        const pane = (s,t) => point(s,w*.62,t);
        face(c,color,pane(u-.2,floor),pane(u+.2,floor),pane(u+.2,floor+.56),pane(u-.2,floor+.56));
        if (i !== 0) {
          const side = (s,t) => point(w*.82,s,t);
          face(c,lit ? '#ffb858' : '#121e28',side(v-.2,floor),side(v+.2,floor),side(v+.2,floor+.55),side(v-.2,floor+.55));
        }
      }
    }
    if (h <= 4) {
      face(c,'#b59270',back,right,ridge[1],ridge[0]);
      face(c,x%3 ? '#864632' : '#485567',ridge[0],ridge[1],front,left);
      c.strokeStyle = '#ffe1a3'; c.lineWidth = .16;
      c.beginPath(); c.moveTo(...ridge[0]); c.lineTo(...ridge[1]); c.stroke();
    } else {
      face(c,'#b4ac96',...eaves);
      face(c,'#58636a',...eaves.map(([u,v]) => [x+(u-x)*.76,y-h+(v-y+h)*.76]));
      face(c,'#c6c3b0',point(-.8,-.4,h+.4),point(.35,-.4,h+.4),point(.35,.5,h+.4),point(-.8,.5,h+.4));
    }
  }
  // Test the entire projected silhouette, not just the building's ground point.
  // Place older lots first so a population decrease never reshuffles the town.
  function settleLots(lots, dry, slope = () => 0) {
    const placed = [];
    for (const [x,y,w,h] of lots) {
      const fits = (u,v) => {
        const span = w*1.04;
        // The ridge rises .68w above an eave whose far corner also recedes.
        const left = u-span, top = v-h-w*1.1, right = u+span, bottom = v+w*.65;
        if (left < -30 || right > 30 || top < -30 || bottom > 30 || !dry(left,top,right,bottom)) return false;
        if (slope(u,v) > 105 || slope(u-w,v) > 150 || slope(u+w,v) > 150) return false;
        return !placed.some(([a,b,r]) => Math.hypot(u-a,(v-b)*1.25) < (w+r)*.96);
      };
      search: for (let radius=0; radius<=36; radius+=2) {
        const steps = Math.max(1,3*radius);
        for (let i=0; i<steps; i++) {
          const angle = 2*Math.PI*i/steps;
          const u = x+Math.round(radius*Math.cos(angle)), v = y+Math.round(radius*Math.sin(angle));
          if (fits(u,v)) { placed.push([u,v,w,h]); break search; }
        }
      }
    }
    return placed;
  }
  function skyline(layout) {
    const key = JSON.stringify(layout);
    if (skylines.has(key)) return skylines.get(key);
    const image = document.createElement('canvas');
    image.width = image.height = 512;
    const c = image.getContext('2d');
    c.translate(256,256); c.scale(8,8);
    const models = layout.map(projectLot);
    // Connect each new lot to its nearest older neighbor. Keep streets and
    // contact shadows below the entire block, not painted over other roofs.
    for (const [i,lot] of models.entries()) {
      const {x,y,w} = lot;
      const distance = p => Math.hypot(p.x-x,p.y-y);
      const near = models.slice(0,i).sort((a,b) => distance(a)-distance(b))[0];
      if (near) {
        c.beginPath(); c.moveTo(x,y); c.lineTo(near.x,near.y);
        c.strokeStyle = '#3a3028a8'; c.lineWidth = .86; c.stroke();
        c.strokeStyle = '#ffd68b90'; c.lineWidth = .22; c.stroke();
      }
      c.save(); c.translate(x,y); c.scale(1,.66);
      glow(c,w*2.7,[[0,'#130f0be6'],[.46,'#392c21b0'],[.7,'#f195332a'],[1,'#ffc36100']]);
      c.restore();
    }
    c.save(); c.shadowColor = '#07131eb0'; c.shadowBlur = 10;
    for (const {base,shadow} of models) {
      face(c,'#08152363',base[0],base[1],shadow[1],shadow[2],shadow[3],base[3]);
    }
    c.restore();
    for (const model of models.sort((a,b) => a.y-b.y)) drawHouse(c,model);
    skylines.set(key,image);
    if (skylines.size > 24) skylines.delete(skylines.keys().next().value);
    return image;
  }
  // Sample only the part of the projected slope grid under this town. Each
  // quadrant is packed in the strip below the colour image and its gutter.
  function localSlopes(local,a,radius) {
    if (!local?.some(t => t.fine)) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const c = canvas.getContext('2d');
    c.translate(128,128); c.scale(128/radius,128/radius); c.translate(-a.x,-a.y);
    for (const {fine,left,top,right,bottom} of local) {
      if (!fine) continue;
      const w = (right-left)/2, h = (bottom-top)/2;
      for (let k=0; k<4; k++) {
        const packed = fine.naturalWidth === 640;
        c.drawImage(fine,packed ? (k%2)*320 : k*320,packed ? Math.floor(k/2)*320 : 1296,
          320,320,left+(k%2)*w,top+Math.floor(k/2)*h,w,h);
      }
    }
    return c.getImageData(0,0,256,256).data;
  }
  // Follow the bank or valley floor where possible. Score both sides of
  // each street so the winner is not a one-sided spur into open country.
  function streetAxis(x,y,dry,slope) {
    let best = -1, angle = 0;
    for (let k=0; k<8; k++) {
      const a = k*Math.PI/8 + .12*Math.sin(x+y);
      let score = .4*Math.cos(2*a-x+y);
      for (const side of [-1,1]) {
        for (let d=2; d<=10; d+=2) {
          const u = x+side*d*Math.cos(a), v = y+side*d*Math.sin(a);
          if (!dry(u-1,v-1,u+1,v+1) || slope(u,v)>110) break;
          score += (1-slope(u,v)/150)/d;
        }
      }
      if (score>best) { best=score; angle=a; }
    }
    return angle;
  }
  // Fill the gaps around the landmark buildings with low, dim frontage.
  // Build outwards from settled lots, not the (possibly submerged) anchor.
  function frontage(c, layout, dry, slope) {
    c.save(); c.translate(128,128); c.scale(2,2);
    for (const [i,[x,y]] of layout.entries()) {
      c.save(); c.translate(x,y); c.scale(1,.74);
      glow(c,8,[[0,'#534334cb'],[.55,'#735d454d'],[1,'#65513800']]); c.restore();
      const angle = streetAxis(x,y,dry,slope);
      const dx = Math.cos(angle), dy = Math.sin(angle);
      for (const side of [-1,1]) {
        let last = [x,y];
        const length = 2+Math.abs((i+side*x+y)%3);
        for (let k=1; k<=length; k++) {
          const u = x+side*dx*k*2.35, v = y+side*dy*k*2.35;
          if (!dry(u-1,v-1,u+1,v+1) || slope(u,v)>110) break;
          c.beginPath(); c.moveTo(...last); c.lineTo(u,v);
          c.strokeStyle = '#392d2480'; c.lineWidth = 2.8; c.stroke();
          c.strokeStyle = '#ebbd7799'; c.lineWidth = .32; c.stroke();
          last = [u,v];
          for (const edge of [-1,1]) {
            if (k===length && (i+side*edge)%3) continue;
            const px = u-edge*dy*1.65, py = v+edge*dx*1.65;
            if (!dry(px-1.4,py-1.4,px+1.4,py+1.4) || slope(px,py)>105) continue;
            c.save(); c.translate(px,py); c.rotate(angle);
            c.fillStyle = '#161e21cb'; c.fillRect(-.65,-.35,1.9,1.35);
            c.fillStyle = (i+k+edge)%3 ? '#966e50' : '#697072'; c.fillRect(-.9,-.65,1.7,1.1);
            c.fillStyle = '#e6bb86'; c.fillRect(-.9,-.65,1.7,.32); c.restore();
          }
        }
      }
    }
    c.restore();
  }
  const districts = new Map();
  function neighborhood(id,tier,a,radius,path,pixel,dryLand,waterways) {
    const nearby = waterways.filter(f => f.right >= a.x-radius && f.left <= a.x+radius &&
      f.bottom >= a.y-radius && f.top <= a.y+radius);
    // Only the water tiles touching this neighborhood can affect its lots.
    const local = waterTiles.get(dryLand)?.filter(t => t.right >= a.x-radius && t.left <= a.x+radius &&
      t.bottom >= a.y-radius && t.top <= a.y+radius);
    const key = [tier,radius,pixel,local?.map(t => t.key+Number(!!t.fine)),nearby.length].join(':');
    const cached = districts.get(id);
    if (cached?.key === key && cached.path === path) return cached;
    // Sample in city-local coordinates, independent of camera translation and DPR.
    const mask = document.createElement('canvas');
    mask.width = mask.height = 256;
    const c = mask.getContext('2d');
    c.save(); c.translate(128,128); c.scale(128/radius,128/radius); c.translate(-a.x,-a.y);
    c.save();
    if (local?.length) {
      const maskPath = new Path2D();
      maskPath.rect(a.x-radius,a.y-radius,2*radius,2*radius);
      for (const tile of local) maskPath.addPath(tile.water,tile.transform);
      c.clip(maskPath,'evenodd');
    }
    c.fill(path,'evenodd');
    c.restore();
    if (nearby.length) root.Waterways.paint(c,nearby,pixel,true);
    c.restore();
    const alpha = c.getImageData(0,0,256,256).data;
    const dry = (left,top,right,bottom) => {
      const endX = Math.ceil(129+right*2), endY = Math.ceil(129+bottom*2);
      for (let y=Math.floor(127+top*2); y<endY; y++) {
        for (let x=Math.floor(127+left*2); x<endX; x++) {
          if (alpha[(y*256+x)*4+3] !== 255) return false;
        }
      }
      return true;
    };
    const grades = localSlopes(local,a,radius);
    const slope = (x,y) => grades?.[4*((128+Math.round(y*2))*256+128+Math.round(x*2))] || 0;
    const lots = buildings(tier);
    const layout = settleLots(grades ? lots.map(([x,y,w,h])=>[x,y,w*.88,h*.72]) : lots,dry,slope);
    const lights = document.createElement('canvas');
    lights.width = lights.height = 256;
    const l = lights.getContext('2d');
    if (grades) {
      frontage(l,layout,dry,slope);
      l.globalAlpha = .73;
    }
    l.drawImage(sprite(id,tier),0,0);
    if (grades) {
      const illumination = l.getImageData(0,0,256,256);
      for (let i=0; i<grades.length; i+=4) {
        const distance = Math.hypot((i/4)%256-128,Math.floor(i/1024)-128);
        const outskirts = Math.max(.18,Math.min(1,(tier*15-distance)/28));
        illumination.data[i+3] *= outskirts*Math.max(0,Math.min(1,(160-grades[i])/80));
      }
      l.putImageData(illumination,0,0);
    }
    l.globalAlpha = 1; l.globalCompositeOperation = 'destination-in'; l.drawImage(mask,0,0);
    const result = {key,path,lights,layout,mask};
    districts.set(id,result);
    if (districts.size > 64) districts.delete(districts.keys().next().value);
    return result;
  }
  const CITY_VISUAL_SCALE = 1.2;
  function cityScale(count, zoom) {
    const scale = zoom <= 18 ? zoom/20 : .9 + Math.min(32,zoom-18)*.04 + Math.max(0,zoom-50)*.019;
    return 1.3 * CITY_VISUAL_SCALE * scale * (count > 6 ? Math.min(1.45, Math.sqrt(count / 6)) : 1);
  }
  function labelGap(count, zoom) {
    const reach = [0,5,9,13,18,24,32][Math.min(6,count)];
    return 6 + reach * cityScale(count, zoom);
  }
  function lights(ctx, view, provinces, paths, anchor, size, dryLand, waterways = []) {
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
      if (view.scale < 6) {
        ctx.beginPath(); ctx.arc(a.x,a.y,(.85 + Math.min(count,6)*.43)*size*CITY_VISUAL_SCALE,0,Math.PI*2);
        ctx.fillStyle = '#ffdb91da'; ctx.fill(); ctx.restore();
        continue;
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = .96;
      const tier = Math.min(count, lots.length);
      const town = view.scale > 8 && neighborhood(id,tier,a,radius,paths[id],size,dryLand,waterways);
      ctx.drawImage(town ? town.lights : sprite(id,tier), a.x-radius, a.y-radius, radius*2, radius*2);
      if (view.scale > 8) {
        // Fade in at regional zoom without dimming the surrounding street lights.
        const extent = radius / 2;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(.86, (view.scale-8)/30);
        ctx.imageSmoothingQuality = 'high';
        if (!town.block) {
          town.block = document.createElement('canvas');
          const resolution = extent/size > 64 ? 512 : 160;
          town.block.width = town.block.height = resolution;
          const block = town.block.getContext('2d');
          block.imageSmoothingQuality = 'high';
          block.drawImage(skyline(town.layout),0,0,resolution,resolution);
          block.globalCompositeOperation = 'destination-in';
          block.drawImage(town.mask,64,64,128,128,0,0,resolution,resolution);
          town.mask = null;
        }
        ctx.drawImage(town.block, a.x-extent, a.y-extent, extent*2, extent*2);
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
  const api = { detail, studyTiles, worldLevel, worldTiles, ground, detailBands, closeWeight, streetAxis, waterRuns, plan, buildings, settleLots, projectLot, sharpen, grade, tileEdge, cityScale, labelGap, lights, tilesFor, waterNames };
  api.hasWorld = () => !!(classified && overview?.naturalWidth);
  api.displayLevels = displayLevels;
  api.revised = () => classified && !baseline;
  if (root) root.NightAtlas = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : null);
