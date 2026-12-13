#!/usr/bin/env node
'use strict';
// Build-time dependency: proj4. Run with NODE_PATH pointing to its installation.
// Output must not exist. Source geometries remain untouched.
const fs = require('fs');
const path = require('path');
const proj4 = require('proj4');
const { projectedAnchor } = require('../public/js/map-geometry');
const output = process.argv[2];
if (!output) throw new Error('Provide a new output path');
const input = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/world-basemap-8857.json'), 'utf8'));
if (input.crs !== 'EPSG:8857' || !Array.isArray(input.features)) throw new Error('Invalid map asset');
const anchors = {};
for (const feature of input.features) {
  const point = projectedAnchor(feature.geometry);
  if (!point || Object.prototype.hasOwnProperty.call(anchors, feature.code)) throw new Error(`Invalid marker anchor: ${feature.code}`);
  const [lon, lat] = proj4('+proj=eqearth +datum=WGS84 +units=m +no_defs', 'WGS84', point);
  if (![lon, lat].every(Number.isFinite) || Math.abs(lon) > 180.00001 || Math.abs(lat) > 90.00001) throw new Error(`Invalid transformed point: ${feature.code}`);
  anchors[feature.code] = [lon, lat];
}
fs.writeFileSync(output, JSON.stringify({ version: 1, source: 'world-basemap-8857.json', crs: 'EPSG:4326', anchors }) + '\n', { flag: 'wx' });
console.log(`Wrote ${Object.keys(anchors).length} anchors`);
