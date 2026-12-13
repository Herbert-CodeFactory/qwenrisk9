/* Optional projected relief tiles; unavailable tiles retain the global fallback. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TerrainTiles = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function feather(coarse, detail, width, height, margin, edges = {}) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
        !Number.isFinite(margin) || margin <= 0 || !coarse || !detail || coarse.length !== width * height * 4 || detail.length !== coarse.length) throw new Error('Invalid terrain tile pixels');
    const result = new Uint8ClampedArray(coarse.length);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (coarse[i + 3] !== 255 || detail[i + 3] !== 255) throw new Error('Transparent terrain tile');
      const weight = Math.min(1, (edges.left === false ? Infinity : x) / margin,
        (edges.top === false ? Infinity : y) / margin,
        (edges.right === false ? Infinity : width - x - 1) / margin,
        (edges.bottom === false ? Infinity : height - y - 1) / margin);
      for (let channel = 0; channel < 3; channel++) result[i + channel] = coarse[i + channel] * (1 - weight) + detail[i + channel] * weight;
      result[i + 3] = 255;
    }
    return result;
  }

  function create(manifest, metadata, fit, makeImage, prepareImage, redraw) {
    const bounds = metadata?.bounds;
    if (!manifest || manifest.version !== 1 || manifest.crs !== 'EPSG:8857' || !Array.isArray(bounds) || bounds.length !== 4 ||
        !bounds.every(Number.isFinite) || bounds[2] <= bounds[0] || bounds[3] <= bounds[1] || !Array.isArray(manifest.bounds) ||
        manifest.bounds.length !== 4 || !manifest.bounds.every((n, i) => Number.isFinite(n) && Math.abs(n - bounds[i]) < 0.01) ||
        manifest.basemapSha256 !== metadata.basemapSha256 ||
        !Array.isArray(manifest.levels) || !manifest.levels.length || !manifest.levels.every(n => Number.isInteger(n) && n >= 0 && n <= 8) ||
        !manifest.tiles || typeof manifest.tiles !== 'object' || Array.isArray(manifest.tiles) ||
        !fit || ![fit.x, fit.y, fit.scale].every(Number.isFinite) || fit.scale <= 0 ||
        [makeImage, prepareImage, redraw].some(fn => typeof fn !== 'function')) throw new Error('Invalid terrain tile manifest');
    const levels = [...new Set(manifest.levels)].sort((a, b) => a - b), cache = new Map();
    const [west, south, east, north] = bounds, maxVisible = 128, maxCache = 256;
    const tileRows = new Map(levels.map(level => [level, new Map()]));
    for (const key of Object.keys(manifest.tiles)) {
      const match = /^(0|[1-9]\d*)\/(0|[1-9]\d*)\/(0|[1-9]\d*)$/.exec(key);
      if (!match) continue;
      const [level, x, y] = match.slice(1).map(Number), rows = tileRows.get(level);
      if (!rows || x >= 8 * 2 ** level || y >= 4 * 2 ** level) continue;
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push(x);
    }
    for (const rows of tileRows.values()) for (const cols of rows.values()) cols.sort((a, b) => a - b);

    function refresh(entry, level, x, y) {
      const ready = (col, row) => cache.get(`${level}/${col}/${row}`)?.status === 'ready';
      const edges = { left: !ready(x - 1, y), right: !ready(x + 1, y),
        top: !ready(x, y - 1), bottom: !ready(x, y + 1) };
      let fallback = null, parentVersion = null;
      for (const parentLevel of levels.filter(n => n < level).sort((a, b) => b - a)) {
        const ratio = 2 ** (level - parentLevel), col = Math.floor(x / ratio), row = Math.floor(y / ratio);
        const key = `${parentLevel}/${col}/${row}`, parent = cache.get(key);
        if (parent?.status !== 'ready') continue;
        refresh(parent, parentLevel, col, row);
        if (parent.status !== 'ready') continue;
        fallback = { image: parent.image, bounds: parent.bounds };
        parentVersion = `${key}:${parent.version}`;
        break;
      }
      const signature = JSON.stringify({ edges, parentVersion });
      if (entry.status === 'ready' && entry.signature === signature) return;
      try {
        const prepared = prepareImage(entry.source, entry.bounds, edges, fallback);
        entry.status = prepared ? 'ready' : 'failed';
        if (prepared) {
          entry.image = prepared === true ? entry.source : prepared;
          entry.version = (entry.version || 0) + 1;
        }
        entry.signature = signature;
      } catch (_) { entry.status = 'failed'; }
    }
    function visible(viewport, width, height, pixelRatio) {
      if (!viewport || ![viewport.x, viewport.y, viewport.scale, width, height, pixelRatio].every(Number.isFinite) ||
          viewport.scale <= 0 || width <= 0 || height <= 0 || pixelRatio <= 0) return [];
      const physicalSize = level => (east - west) / (8 * 2 ** level) * fit.scale * viewport.scale * pixelRatio;
      const eligible = levels.filter(level => physicalSize(level) >= 128);
      if (!eligible.length) return [];
      const level = eligible.find(n => physicalSize(n) <= 256) ?? eligible.at(-1);
      const cols = 8 * 2 ** level, rows = 4 * 2 ** level;
      const dx = (east - west) / cols, dy = (north - south) / rows;
      const left = ((-viewport.x / viewport.scale) - fit.x) / fit.scale;
      const right = (((width - viewport.x) / viewport.scale) - fit.x) / fit.scale;
      const top = (fit.y - (-viewport.y / viewport.scale)) / fit.scale;
      const bottom = (fit.y - ((height - viewport.y) / viewport.scale)) / fit.scale;
      const x0 = Math.max(0, Math.floor((left - west) / dx)), x1 = Math.min(cols - 1, Math.ceil((right - west) / dx) - 1);
      const y0 = Math.max(0, Math.floor((north - top) / dy)), y1 = Math.min(rows - 1, Math.ceil((north - bottom) / dy) - 1);
      const candidates = levels.filter(n => n <= level).sort((a, b) => b - a);
      const visibleCells = new Map();
      for (const candidate of candidates) {
        const ratio = 2 ** (level - candidate), tileIndex = tileRows.get(candidate);
        for (let y = Math.floor(y0 / ratio); y <= Math.floor(y1 / ratio) && visibleCells.size < maxVisible; y++) {
          for (const x of tileIndex.get(y) || []) {
            if (x < Math.floor(x0 / ratio)) continue;
            if (x > Math.floor(x1 / ratio) || visibleCells.size >= maxVisible) break;
            const url = manifest.tiles[`${candidate}/${x}/${y}`];
            if (typeof url !== 'string' || !/^\/assets\/terrain\/tiles\/(?:[\w-]+\/)*[\w-]+\.png$/.test(url)) continue;
            for (let childY = Math.max(y0, y * ratio); childY <= Math.min(y1, (y + 1) * ratio - 1) && visibleCells.size < maxVisible; childY++) {
              for (let childX = Math.max(x0, x * ratio); childX <= Math.min(x1, (x + 1) * ratio - 1) && visibleCells.size < maxVisible; childX++) {
                visibleCells.set(`${childX}/${childY}`, [childX, childY]);
              }
            }
          }
        }
      }
      const result = [];
      for (const [x, y] of visibleCells.values()) {
        const childBounds = [west + x * dx, north - (y + 1) * dy, west + (x + 1) * dx, north - y * dy];
        for (const candidate of candidates) {
          const ratio = 2 ** (level - candidate), col = Math.floor(x / ratio), row = Math.floor(y / ratio);
          const key = `${candidate}/${col}/${row}`, url = manifest.tiles[key];
          if (!Object.prototype.hasOwnProperty.call(manifest.tiles, key) || typeof url !== 'string' ||
              !/^\/assets\/terrain\/tiles\/(?:[\w-]+\/)*[\w-]+\.png$/.test(url)) continue;
          let entry = cache.get(key);
          if (!entry) {
            const image = makeImage(), candidateDx = (east - west) / (8 * 2 ** candidate), candidateDy = (north - south) / (4 * 2 ** candidate);
            entry = { image, source: image, status: 'pending', bounds: [west + col * candidateDx, north - (row + 1) * candidateDy,
              west + (col + 1) * candidateDx, north - row * candidateDy] };
            cache.set(key, entry);
            const current = entry;
            image.onload = () => {
              if (cache.get(key) !== current) return;
              refresh(current, candidate, col, row);
              if (current.status === 'ready') redraw();
            };
            image.onerror = () => { current.status = 'failed'; };
            image.src = url;
          } else { cache.delete(key); cache.set(key, entry); }
          while (cache.size > maxCache) cache.delete(cache.keys().next().value);
          if (entry.status === 'ready') refresh(entry, candidate, col, row);
          if (entry.status === 'ready') {
            const item = { image: entry.image, bounds: childBounds, opaque: true };
            if (candidate !== level) item.sourceBounds = entry.bounds;
            result.push(item);
            break;
          }
        }
      }
      return result;
    }
    return { visible };
  }
  return { create, feather };
});