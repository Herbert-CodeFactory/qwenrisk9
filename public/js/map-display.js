/* Presentation-only map layers; no game or diplomatic rules. */
(function (root, factory) {
  const geometry = typeof module !== 'undefined' && module.exports ? require('./map-geometry') : root.MapGeometry;
  const identities = typeof module !== 'undefined' && module.exports ? require('./country-identity') : root.CountryIdentity;
  const api = factory(geometry, identities);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MapDisplay = api;
})(typeof window !== 'undefined' ? window : null, function (MapGeometry, CountryIdentity) {
  'use strict';

  const terrain = { plains: '#718974', forest: '#53775e', jungle: '#466d52', desert: '#a8956c',
    mountains: '#877e6d', mountain: '#877e6d', hills: '#828a6d', tundra: '#9da99c', snow: '#b7c1bc', urban: '#8b8b7b' };
  function baseColor(type) { return terrain[String(type || '').toLowerCase()] || terrain.plains; }
  function overlayColor(mode, province, catalog, owners) {
    if (mode !== 'diplomatic' && mode !== 'country') return null;
    const id = mode === 'diplomatic'
      ? CountryIdentity.countryFor(catalog, province.countryId, province.ownerId, owners)
      : province.countryId;
    return CountryIdentity.paletteFor(catalog, id).primary;
  }
  // Map inks are independent of flags and banners. In color blend mode it is
  // the spread of channels, not the swatch's lightness, that sets saturation.
  const inks = {
    SWE:'#44679b', NOR:'#984b4b', FIN:'#8999bc', DNK:'#bf525e', ISL:'#6d72a9',
    GRL:'#8698ae', LBY:'#906953', MLI:'#986752', NER:'#90855c', TCD:'#676f92',
    SDN:'#926450', MRT:'#588079', MAR:'#a6594c', TUN:'#9f6776', BLR:'#708d68',
    RUS:'#878861', EST:'#429e91', LVA:'#a55773', LTU:'#bf9144', POL:'#ae525f',
    DEU:'#75808e', FRA:'#4669b2', GBR:'#b74d56', IRL:'#43916d', NLD:'#ce773b',
    BEL:'#baa451', ESP:'#c29340', PRT:'#4c936d', ITA:'#489568', CHE:'#b34b49',
    AUT:'#a6758d', CZE:'#7965ab', UKR:'#5779b8', TUR:'#b35741', GRC:'#558eae',
    USA:'#516da2', CAN:'#b3544f', MEX:'#4a8769', BRA:'#549344', ARG:'#5198b5',
    CHL:'#b9545b', PER:'#b98050', COL:'#c59945', EGY:'#c38f4e', ZAF:'#4a9188',
    COD:'#536ba4', NGA:'#47905d', ETH:'#b28541', DZA:'#798f5a', CHN:'#b24f41',
    IND:'#d18342', PAK:'#3a9183', JPN:'#ab5369', KOR:'#5378ad', MNG:'#9677b2',
    AUS:'#bb974c', NZL:'#527d9f', IDN:'#ab564d', THA:'#7968ae', VNM:'#b6813c'
  };
  function politicalInk(mode, province, catalog, owners) {
    if (mode !== 'country' && mode !== 'diplomatic') return null;
    const id = mode === 'country' ? province.countryId :
      CountryIdentity.countryFor(catalog,province.countryId,province.ownerId,owners);
    if (Object.hasOwn(inks,id)) return inks[id];
    const hex = CountryIdentity.paletteFor(catalog,id).primary;
    const rgb = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
    const low = Math.min(...rgb), span = Math.max(...rgb)-low;
    const gain = Math.min(1.3,78/Math.max(1,span));
    return `rgb(${rgb.map(c=>Math.round(75+(c-low)*gain)).join(',')})`;
  }
  // Match perceived brightness without changing flag and unit palettes.
  function landTint(hex) {
    const rgb = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
    const [r,g,b] = rgb;
    // On green terrain a cyan-leaning blue reads as another forest shade.
    // Move that part of the palette toward indigo, leaving purples alone.
    const cool = Math.min(Math.max(0,g-r), Math.max(0,b-g)*1.5);
    const deepBlue = Math.min(1,cool/80) * (1-r/255);
    rgb[0] += (.84 + .31*deepBlue)*cool;
    rgb[2] += 1.15*cool;
    // Give muted national colours some separation but limit strong reds.
    const span = Math.max(...rgb) - Math.min(...rgb);
    const gain = Math.min(1.35 - .55*(r/255), (108 + 64*deepBlue) / Math.max(1,span));
    const light = .3*rgb[0] + .59*rgb[1] + .11*rgb[2];
    const balanced = rgb.map(c => Math.round(Math.max(0,Math.min(255,104 + (c-light)*gain))));
    return `rgb(${balanced.join(',')})`;
  }
  // Match undirected projected segments to preserve each country's own side.
  function buildBorderGroups(features) {
    const edges = new Map();
    const pointKey = point => `${Math.round(point[0])},${Math.round(point[1])}`;
    for (const [id, feature] of Object.entries(features)) {
      const geom = feature.geometry;
      const polygons = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
      for (const polygon of polygons) for (const ring of polygon) {
        for (let i = 1; i < ring.length; i++) {
          const a = ring[i - 1], b = ring[i];
          const keys = [pointKey(a), pointKey(b)].sort();
          if (keys[0] === keys[1]) continue;
          const key = keys.join('|');
          if (!edges.has(key)) edges.set(key, []);
          edges.get(key).push({ id, segment: [a, b] });
        }
      }
    }
    const groups = new Map();
    for (const refs of edges.values()) for (const ref of refs) {
      const other = refs.find(item => item.id !== ref.id);
      const neighbor = other ? other.id : null;
      const key = JSON.stringify([ref.id, neighbor]);
      if (!groups.has(key)) groups.set(key, { id: ref.id, neighbor, segments: [] });
      groups.get(key).segments.push(ref.segment);
    }
    return [...groups.values()];
  }
  // Edge starts are references to the original ring tuples. Never move a
  // shared land edge, its endpoints or a city district intersection.
  function coastCut(ring, i, sea) {
    const prev = ring[i === 0 ? ring.length-2 : i-1], here = ring[i], next = ring[i+1];
    if (!sea.has(prev) || !sea.has(here)) return 0;
    const distance = p => Math.hypot(p[0]-here[0],p[1]-here[1]);
    return Math.min(2400, .32*distance(prev), .32*distance(next));
  }
  function isOuterBorder(provinces, id, neighbor) {
    if (!neighbor || !provinces[neighbor]) return true;
    const owner = typeof provinces[id]?.ownerId === 'string' ? provinces[id].ownerId.split('|')[0] : '';
    const other = typeof provinces[neighbor].ownerId === 'string' ? provinces[neighbor].ownerId.split('|')[0] : '';
    if (!owner && !other && provinces[id]?.countryId && provinces[id].countryId === provinces[neighbor].countryId) return false;
    return !owner || !other || owner !== other;
  }
  function drawPassage(ctx, passage, fit, scale, blocked) {
    if (!Array.isArray(passage.displayEndpoints)) return;
    const route = Array.isArray(passage.displayWaypoints) ? passage.displayWaypoints : [passage.projected];
    const points = [passage.displayEndpoints[0], ...route, passage.displayEndpoints[1]]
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
  return { baseColor, overlayColor, politicalInk, landTint, buildBorderGroups, coastCut, isOuterBorder, drawPassage };
});
