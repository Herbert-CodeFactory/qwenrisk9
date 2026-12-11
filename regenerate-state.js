// Script to regenerate game state with fresh GeoJSON data
const fs = require('fs');
const path = require('path');

const GameEnginePath = path.join(__dirname, 'src/game.js');

// Import using dynamic require
delete require.cache[require.resolve('./src/game.js')];
const GameEngine = require('./src/game.js');

const engine = new GameEngine();
const state = engine.createInitialGameState();

console.log(`\n🎮 Generated game state: ${Object.keys(state.provinces).length} provinces\n`);
console.log('Sample countries:', Object.values(state.provinces)
  .slice(0, 10)
  .map(p => p.country)
  .filter((v,i,a)=>a.indexOf(v)==i)
  .join(', ')
);

// Write state to file for server restart
fs.writeFileSync('game-state.json', JSON.stringify(state));
console.log('\n✅ Saved to game-state.json');
