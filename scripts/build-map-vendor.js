const fs = require('node:fs');
const path = require('node:path');

const packageJsonPath = require.resolve('earcut/package.json');
const packageRoot = path.dirname(packageJsonPath);
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
const outputDirectory = path.resolve(__dirname, '../public/js/vendor');
const bundlePath = path.join(outputDirectory, 'earcut.min.js');
const licensePath = path.join(outputDirectory, 'EARCUT-LICENSE.txt');
const source = fs.readFileSync(path.join(packageRoot, 'dist/earcut.min.js'), 'utf8').replace(/\r?\n+$/, '');
const license = fs.readFileSync(path.join(packageRoot, 'LICENSE'), 'utf8');

fs.mkdirSync(outputDirectory, { recursive: true });
fs.writeFileSync(bundlePath, `/*! earcut v${packageJson.version}; see EARCUT-LICENSE.txt */\n${source}\n`);
fs.writeFileSync(licensePath, license);
console.log(`Built ${path.relative(path.resolve(__dirname, '..'), bundlePath)} from earcut ${packageJson.version}`);
