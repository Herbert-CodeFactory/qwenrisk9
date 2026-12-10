let gameState;

function loadGameState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      gameState = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      console.log('Loaded existing game state');
    } else {
      initializeNewGame();
    }
  } catch (e) {
    console.error('Error loading state:', e.message);
    initializeNewGame();
  }
}

function saveGameState() {
  fs.writeFileSync(STATE_FILE, JSON.stringify(gameState, null, 2));
  console.log('Game state saved');
}

function initializeNewGame() {
  gameState = {
    id: 'GAME_' + Date.now().toString(36).toUpperCase(),
    turn: 0,
    day: 1,
    gameState: 'setup', // setup -> idle -> combat
    provinces: {},
    players: [],
    aiOpponents: [],
    settings: { spawnRate: 1, maxTroopsPerDay: 5, combatModifier: 0.8 }
  };
  generateInitialMap();
  saveGameState();
}
