/**
 * Military Unit Database Validator (Task 31) - Working Version Using HaveSeenClass Heuristic
 */

'use strict';

const fs = require('fs');

const TARGET_CLASSES = new Set([
  'Soft', 'Hard', 'Fixed', 'Rotary', 'Drone',
  'Surface', 'Sub', 'Missile', 'Building', 'Civilian'
]);

// Inventory source blocks without interpreting or defaulting any unit statistics.
function extractUnitBlocks(source) {
  const heading = /^-{10,}\r?\n([^\r\n]+)\r?\n-{10,}\r?\nClass:\s*([^\r\n]+)\r?$/gm;
  const blocks = [];
  const names = new Set();
  let match;
  while ((match = heading.exec(source)) !== null) {
    const name = match[1].trim();
    if (names.has(name)) throw new Error(`Duplicate unit name: ${name}`);
    names.add(name);
    const rest = source.slice(heading.lastIndex);
    const boundary = /^[-=]{10,}\s*$/m.exec(rest);
    const end = boundary ? heading.lastIndex + boundary.index : source.length;
    blocks.push({ name, class: match[2].trim(), text: source.slice(match.index, end).trim() });
  }
  return blocks;
}

// Parse only explicit top-level scalar fields; preserve ground speed separately.
function parseUnitScalars(block) {
  const fields = {
    Class: 'class', HP: 'hp', Speed: 'speed', 'Ground speed': 'groundSpeed',
    Sight: 'sight', Range: 'range', Radius: 'radius'
  };
  const result = {};
  for (const line of block.text.split(/\r?\n/)) {
    const match = /^(Class|HP|Speed|Ground speed|Sight|Range|Radius):[ \t]*(.*)$/.exec(line);
    if (!match) continue;
    const key = fields[match[1]];
    if (Object.hasOwn(result, key)) throw new Error(`Duplicate field: ${match[1]}`);
    const value = match[2].trim();
    if (key === 'class') {
      if (!value) throw new Error('Empty class');
      result[key] = value;
    } else {
      if (!/^[+-]?\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value))) {
        throw new Error(`Invalid numeric field: ${match[1]}`);
      }
      result[key] = Number(value);
    }
  }
  return result;
}

// Keep explicitly listed combat pairs separate from unspecified zero defaults.
function parseUnitCombat(block) {
  const result = {};
  let inCombat = false;
  let seenCombat = false;
  let noDamage = false;
  let entries = 0;
  for (const line of block.text.split(/\r?\n/)) {
    if (line === 'Combat:') {
      if (seenCombat) throw new Error('Duplicate combat section');
      seenCombat = true;
      inCombat = true;
      continue;
    }
    if (!inCombat) continue;
    if (/^[A-Za-z][^:]*:\s*$/.test(line)) {
      inCombat = false;
      continue;
    }
    const text = line.trim();
    if (!text) continue;
    if (text === 'No direct combat damage.') {
      if (noDamage || entries) throw new Error('Invalid combat section');
      noDamage = true;
      continue;
    }
    const match = /^(Soft|Hard|Fixed|Rotary|Drone|Surface|Sub|Missile|Building|Civilian):\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(text);
    if (!match || noDamage || !Number.isFinite(Number(match[2])) || !Number.isFinite(Number(match[3]))) {
      throw new Error(`Invalid combat entry: ${text}`);
    }
    if (Object.hasOwn(result, match[1])) throw new Error(`Duplicate combat target: ${match[1]}`);
    result[match[1]] = { atk: Number(match[2]), def: Number(match[3]) };
    entries++;
  }
  if (!seenCombat) throw new Error('Missing combat section');
  if (!noDamage && entries === 0) throw new Error('Invalid combat section');
  return result;
}

// Preserve signed percentage points and distinct effects on the same terrain.
function parseUnitTerrain(block) {
  const result = [];
  const seen = new Set();
  let inTerrain = false;
  let seenTerrain = false;
  let neutral = false;
  for (const line of block.text.split(/\r?\n/)) {
    if (line === 'Terrain:') {
      if (seenTerrain) throw new Error('Duplicate terrain section');
      seenTerrain = true;
      inTerrain = true;
      continue;
    }
    if (!inTerrain) continue;
    if (/^[A-Za-z][^:]*:\s*$/.test(line)) {
      inTerrain = false;
      continue;
    }
    const text = line.trim();
    if (!text) continue;
    if (text === 'Neutral') {
      if (neutral || result.length) throw new Error('Invalid terrain section');
      neutral = true;
      continue;
    }
    const match = /^(Urban|Mountain|Jungle|Forest|Desert|Plains|Coastal waters|High seas):\s*([+-]\d+(?:\.\d+)?)%\s+(ATK|DEF|effective maximum HP)$/.exec(text);
    if (!match || neutral || !Number.isFinite(Number(match[2]))) {
      throw new Error(`Invalid terrain entry: ${text}`);
    }
    const key = `${match[1]}:${match[3]}`;
    if (seen.has(key)) throw new Error(`Duplicate terrain modifier: ${key}`);
    seen.add(key);
    result.push({ terrain: match[1], percent: Number(match[2]), stat: match[3] });
  }
  if (!seenTerrain) throw new Error('Missing terrain section');
  if (!neutral && result.length === 0) throw new Error('Invalid terrain section');
  return result;
}

// Preserve capability statements as source text without assigning gameplay semantics.
function parseUnitCapabilities(block) {
  const result = [];
  let inCapabilities = false;
  let seenCapabilities = false;
  for (const line of block.text.split(/\r?\n/)) {
    if (line === 'Capabilities:') {
      if (seenCapabilities) throw new Error('Duplicate capabilities section');
      seenCapabilities = true;
      inCapabilities = true;
      continue;
    }
    if (!inCapabilities) continue;
    if (/^[A-Za-z][^:]*:\s*$/.test(line)) {
      inCapabilities = false;
      continue;
    }
    if (!line.trim()) continue;
    if (!/^[ \t]+\S/.test(line)) throw new Error(`Invalid capability: ${line}`);
    result.push(line.trim());
  }
  if (!seenCapabilities) throw new Error('Missing capabilities section');
  if (!result.length) throw new Error('Empty capabilities section');
  return result;
}

// Assemble a non-authoritative in-memory candidate without writing an export.
function buildUnitCandidates(source) {
  const blocks = extractUnitBlocks(source);
  if (blocks.length !== 43) throw new Error('Expected 43 source units');
  return blocks.map(block => {
    const attributes = parseUnitScalars(block);
    const speed = attributes.speed ?? attributes.groundSpeed;
    const invalidDistance = ['sight', 'range', 'radius'].some(key =>
      attributes[key] !== undefined && (!Number.isFinite(attributes[key]) || attributes[key] < 0));
    const invalidSpeed = ['speed', 'groundSpeed'].some(key =>
      attributes[key] !== undefined && (!Number.isFinite(attributes[key]) || attributes[key] <= 0));
    if (!TARGET_CLASSES.has(attributes.class) || !Number.isFinite(attributes.hp) || attributes.hp <= 0 ||
        !Number.isFinite(speed) || invalidSpeed || !Number.isFinite(attributes.sight) || invalidDistance) {
      throw new Error(`Missing or invalid base attributes: ${block.name}`);
    }
    return {
      name: block.name,
      attributes,
      combat: parseUnitCombat(block),
      terrain: parseUnitTerrain(block),
      capabilities: parseUnitCapabilities(block),
      sourceText: block.text
    };
  });
}

// Helper: parse single field line
function parseFieldLine(line, unit) {
  if (line.startsWith('Class:')) {
    const match = line.match(/Class:\s*(\w+)/);
    if (match) unit.class = match[1];
  } else if (line.startsWith('HP:')) {
    const match = line.match(/HP:\s*([+-]?\d+\.?\d*)/);
    if (match) unit.hp = parseFloat(match[1]);
  } else if (line.startsWith('Speed:') || line.startsWith('Ground speed:')) {
    const match = line.match(/(?:Speed|Ground speed):\s*([+-]?\d+\.?\d+)/);
    if (match) unit.speed = parseFloat(match[1]);
  } else if (line.startsWith('Sight:')) {
    const match = line.match(/Sight:\s*(\d+)/);
    if (match) unit.sight = parseInt(match[1]);
  } else if (line.startsWith('Range:')) {
    const match = line.match(/Range:\s*(\d+)/);
    if (match) unit.range = parseInt(match[1]);
  } else if (line.startsWith('Radius:')) {
    const match = line.match(/Radius:\s*([+-]?\d+\.?\d+)/);
    if (match) unit.radius = parseFloat(match[1]);
  }
}

// Helper: save current unit to output
function saveUnitIfActive(currentBlock, units) {
  if (currentBlock && currentBlock.name) {
    units[currentBlock.name] = currentBlock.fields;
    return true;
  }
  return false;
}

function parseDatabase(filePath) {
  const lines = fs.readFileSync(filePath, 'utf8').split('\n');
  
  const units = {};
  let currentBlock = null;
  let haveSeenClass = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    if (!line) continue;
    
    // Category separator - save any pending unit, reset state
    if (line.startsWith('============================================================')) {
      saveUnitIfActive(currentBlock, units);
      currentBlock = null;
      haveSeenClass = false;
      continue;
    }
    
    // Skip numbered category headers like "01. INFANTRY"
    if (/^\d/.test(line)) {
      continue;
    }
    
    // Dash separator - after first dash (before Class:), accumulate fields
    // When we've seen Class:, the NEXT dash is end-of-unit marker
    if (line.startsWith('------------------------------------------------------------')) {
      if (!haveSeenClass && currentBlock) {
        // Field-start dash after unit name, don't save yet
      } else if (haveSeenClass && currentBlock) {
        // End-of-unit marker (after Class: field was parsed), save it
        saveUnitIfActive(currentBlock, units);
        currentBlock = null;
        haveSeenClass = false;
      }
      continue;
    }
    
    if (currentBlock) {
      // We're in a unit block - parse field data
      if (line.startsWith('Class:')) {
        parseFieldLine(line, currentBlock.fields);
        haveSeenClass = true;
      } else if (!line.startsWith('Capabilities:') && !line.startsWith('Role:') && 
                 !line.startsWith('Combat:') && !line.startsWith('Terrain:') &&
                 !line.startsWith('Weakness:')) {
        parseFieldLine(line, currentBlock.fields);
      }
    } else {
      // Not in a unit block - look for unit name
      const unitNameMatch = line.match(/^([A-Z][A-Z\s-]+\w+)\s*-?$/);
      if (unitNameMatch) {
        currentBlock = { 
          name: unitNameMatch[1].trim(), 
          fields: {},
          originalHP: 0
        };
      }
    }
  }
  
  // Save final incomplete unit at EOF
  saveUnitIfActive(currentBlock, units);
  
  return units;
}

function validateUnits(units) {
  const errors = [];
  if (Object.keys(units).length === 0) {
    errors.push('Unit database contains no units');
  }
  
  for (const [name, unit] of Object.entries(units)) {
    if (!unit || !TARGET_CLASSES.has(unit.class)) {
      errors.push(`Unit "${name}" missing or unknown class`);
    }
    if (!unit || !Number.isFinite(unit.hp) || unit.hp <= 0) {
      errors.push(`Unit "${name}" has missing or invalid HP`);
    }
    if (!unit || !Number.isFinite(unit.speed) || unit.speed <= 0) {
      errors.push(`Unit "${name}" has missing or invalid speed`);
    }
  }
  
  return { valid: errors.length === 0, errors };
}

function main() {
  const filePath = 'references/military-unit-database.txt';
  
  if (!fs.existsSync(filePath)) {
    console.error(`Error: Database file not found at ${filePath}`);
    process.exit(1);
  }
  
  try {
    const sourceBlocks = extractUnitBlocks(fs.readFileSync(filePath, 'utf8'));
    const units = parseDatabase(filePath);
    const parsedNames = Object.keys(units);
    const sourceNames = new Set(sourceBlocks.map(block => block.name));
    if (sourceBlocks.length !== 43 || parsedNames.length !== sourceBlocks.length ||
        parsedNames.some(name => !sourceNames.has(name))) {
      console.error('Unit database validation failed; export was not written. Source and parsed units must match all 43 entries.');
      process.exitCode = 1;
      return;
    }
    
    // Validate and export
    for (const [name, unit] of Object.entries(units)) {
      if (!unit.class) unit.class = 'Unknown';
      if (!unit.hp) unit.hp = 0;
      if (!unit.speed) unit.speed = 0;
      
      units[name].originalHP = unit.hp || 0;
    }
    
    const validationResult = validateUnits(units);
    if (!validationResult.valid) {
      console.error('Unit database validation failed; export was not written.');
      console.error(validationResult.errors.join('\n'));
      process.exitCode = 1;
      return;
    }

    const jsonExport = JSON.stringify(units, null, 2);
    fs.writeFileSync('unit-definitions.json', jsonExport);
    
    console.log(`\nValidated ${Object.keys(units).length} units exported to: unit-definitions.json`);
    
    console.log('\nUnit Database Validation Report');
    console.log('================================');
    console.log(`Status: ${validationResult.valid ? 'VALID' : 'INVALID'}\n`);
    console.log(`Valid units parsed: ${Object.keys(units).length}\n`);
    
    if (validationResult.errors.length > 0) {
      console.log(validationResult.errors.slice(0, 20).join('\n'));
      console.log(`... and ${validationResult.errors.length - 20} more errors\n`);
    } else {
      console.log('All units validated successfully!\n');
    }
    
  } catch (err) {
    console.error('Validation error:', err.message);
    process.exit(1);
  }
}

if (require.main === module) main();

// Export functions for testing
module.exports = {
  extractUnitBlocks,
  parseUnitScalars,
  parseUnitCombat,
  parseUnitTerrain,
  parseUnitCapabilities,
  buildUnitCandidates,
  parseDatabase,
  validateUnits,
  saveUnitIfActive
};
