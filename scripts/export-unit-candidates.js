'use strict';

// Emits a reviewable candidate to stdout; never replaces a saved export.
const fs = require('fs');
const path = require('path');
const { buildUnitCandidates } = require('../src/unit-database-validator');

function main(args) {
  if (args.length > 1) throw new Error('Usage: node scripts/export-unit-candidates.js [source-file]');
  const sourcePath = args[0] || path.join(__dirname, '..', 'references', 'military-unit-database.txt');
  const source = fs.readFileSync(sourcePath, 'utf8');
  const units = buildUnitCandidates(source);
  process.stdout.write(`${JSON.stringify({ schemaVersion: 1, status: 'candidate', units }, null, 2)}\n`);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
