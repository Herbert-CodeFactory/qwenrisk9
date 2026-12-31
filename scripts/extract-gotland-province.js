#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const proj4 = require('proj4');

const SOURCE_ID = 'SWE_kalmara';
const GOTLAND_ID = 'SWE_gotland';
const ISLAND_SEEDS = [[18.3, 57.6], [19.08, 57.88]];
const ANCHOR = ISLAND_SEEDS[0];
const PROJECTION = '+proj=eqearth +datum=WGS84 +units=m +no_defs';

function project(coordinate) {
  const result = proj4('WGS84', PROJECTION, coordinate);
  if (!result.every(Number.isFinite)) throw new Error('Invalid Gotland projection');
  return result;
}

function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function componentIndex(geometry, coordinate) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const point = project(coordinate);
  const matches = [];
  polygons.forEach((rings, index) => {
    if (pointInRing(point, rings[0]) && !rings.slice(1).some(ring => pointInRing(point, ring))) matches.push(index);
  });
  if (matches.length > 1) throw new Error(`Expected one Gotland component at ${coordinate}, found ${matches.length}`);
  return matches.length ? matches[0] : -1;
}

function requiredComponentIndex(geometry, coordinate) {
  const index = componentIndex(geometry, coordinate);
  if (index < 0) throw new Error(`No Gotland source component at ${coordinate}`);
  return index;
}

function geometryFromParts(parts) {
  if (!parts.length) throw new Error('Gotland extraction would leave an empty geometry');
  return parts.length === 1
    ? { type: 'Polygon', coordinates: parts[0] }
    : { type: 'MultiPolygon', coordinates: parts };
}

function extractGotland(collection, districts) {
  const gotlandFeature = collection.features.find(feature => feature.code === GOTLAND_ID);
  const gotlandDistrict = districts[GOTLAND_ID];
  if (gotlandFeature || gotlandDistrict) {
    if (!gotlandFeature || !gotlandDistrict) throw new Error('Gotland geometry and district metadata are out of sync');
    const islandIndices = ISLAND_SEEDS.map(seed => componentIndex(gotlandFeature.geometry, seed));
    if (islandIndices.some(index => index < 0) || new Set(islandIndices).size !== ISLAND_SEEDS.length) {
      throw new Error('Gotland geometry must contain distinct Gotland and Fårö components');
    }
    const parentFeature = collection.features.find(feature => feature.code === SOURCE_ID);
    if (parentFeature && ISLAND_SEEDS.some(seed => componentIndex(parentFeature.geometry, seed) >= 0)) {
      throw new Error('Gotland components remain in the source district');
    }
    return { collection, districts, changed: false };
  }

  const parentFeature = collection.features.find(feature => feature.code === SOURCE_ID);
  if (!parentFeature || !districts[SOURCE_ID]) throw new Error(`Missing source district ${SOURCE_ID}`);
  if (collection.features.some(feature => /^SWE_gotland\d+$/.test(feature.code))) {
    throw new Error('Gotland subdivision IDs found; rebuild the base with the single-Gotland builder');
  }

  const geometry = parentFeature.geometry;
  if (!['Polygon', 'MultiPolygon'].includes(geometry.type)) throw new Error('Unsupported Gotland source geometry');
  const parts = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const islandIndices = [...new Set(ISLAND_SEEDS.map(seed => requiredComponentIndex(geometry, seed)))].sort((a, b) => a - b);
  if (islandIndices.length !== ISLAND_SEEDS.length) throw new Error('Gotland and Fårö must be distinct source components');

  const gotlandParts = parts.filter((_, index) => islandIndices.includes(index));
  const remainingParts = parts.filter((_, index) => !islandIndices.includes(index));
  const projectedAnchor = project(ANCHOR);
  const gotlandFeatureOutput = {
    code: GOTLAND_ID,
    geometry: geometryFromParts(gotlandParts),
    center: projectedAnchor
  };
  const updatedParent = {
    ...parentFeature,
    geometry: geometryFromParts(remainingParts)
  };
  const gotlandDistrictOutput = {
    countryId: 'SWE',
    city: null,
    neighbors: [],
    anchor: [...ANCHOR],
    name: 'Gotland',
    nameSource: {
      dataset: 'User-approved geographic name',
      reference: 'Gotland',
      match: 'designated-island-geometry',
      witness: projectedAnchor,
      coverage: 1
    }
  };

  const features = [];
  for (const feature of collection.features) {
    if (feature.code !== SOURCE_ID) {
      features.push(feature);
      continue;
    }
    features.push(updatedParent, gotlandFeatureOutput);
  }
  return {
    collection: { ...collection, features },
    districts: { ...districts, [GOTLAND_ID]: gotlandDistrictOutput },
    changed: true,
    parentFeature: updatedParent,
    gotlandFeature: gotlandFeatureOutput,
    gotlandDistrict: gotlandDistrictOutput
  };
}

function findObjectEnd(text, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index++) {
    const character = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === '{') depth++;
    else if (character === '}' && --depth === 0) return index + 1;
  }
  throw new Error('Unterminated JSON object in source asset');
}

function replaceFeatureSource(source, code, replacement, addition) {
  const token = new RegExp(`"code"\\s*:\\s*${JSON.stringify(code)}`);
  const match = token.exec(source);
  if (!match) throw new Error(`Could not locate feature ${code} in source asset`);
  const start = source.lastIndexOf('{', match.index);
  const end = findObjectEnd(source, start);
  const current = JSON.parse(source.slice(start, end));
  if (current.code !== code) throw new Error(`Unexpected feature wrapper for ${code}`);
  return source.slice(0, start) + JSON.stringify(replacement) + ',' + JSON.stringify(addition) + source.slice(end);
}

function appendDistrictSource(source, id, district) {
  if (new RegExp(`"${id}"\\s*:`).test(source)) throw new Error(`District ${id} already exists in source asset`);
  const rootEnd = source.lastIndexOf('}');
  if (rootEnd < 0) throw new Error('Invalid district metadata source');
  const before = source.slice(0, rootEnd).trimEnd();
  const separator = before.endsWith('{') ? '' : ',';
  const value = JSON.stringify(district, null, 2).replace(/\n/g, '\n  ');
  return `${before}${separator}\n  ${JSON.stringify(id)}: ${value}\n${source.slice(rootEnd)}`;
}

function writeNewFile(file, content) {
  fs.writeFileSync(file, content, { encoding: 'utf8', flag: 'wx' });
}

function main() {
  const [inputArg, outputArg] = process.argv.slice(2);
  if (!inputArg || !outputArg) {
    throw new Error('Usage: node scripts/extract-gotland-province.js <input-assets-dir> <new-output-dir>');
  }
  const inputDir = path.resolve(inputArg);
  const outputDir = path.resolve(outputArg);
  const provincePath = path.join(inputDir, 'provinces-8857.json');
  const districtPath = path.join(inputDir, 'city-districts.json');
  const provinceSource = fs.readFileSync(provincePath, 'utf8');
  const districtSource = fs.readFileSync(districtPath, 'utf8');
  const collection = JSON.parse(provinceSource);
  const districts = JSON.parse(districtSource);
  const result = extractGotland(collection, districts);

  fs.mkdirSync(outputDir, { recursive: true });
  const nextProvinceSource = result.changed
    ? replaceFeatureSource(provinceSource, SOURCE_ID, result.parentFeature, result.gotlandFeature)
    : provinceSource;
  const nextDistrictSource = result.changed
    ? appendDistrictSource(districtSource, GOTLAND_ID, result.gotlandDistrict)
    : districtSource;
  writeNewFile(path.join(outputDir, 'provinces-8857.json'), nextProvinceSource);
  writeNewFile(path.join(outputDir, 'city-districts.json'), nextDistrictSource);
  console.log(`${result.changed ? 'Extracted' : 'Validated'} one Gotland province in ${outputDir}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { extractGotland };
