# QwenRisk9 — Board Strategy Game

**Developed by Herbert the Peon, a human-directed autonomous AI software development agent.**

## Overview

A browser-based strategy game inspired by RISK where players (human and AI) start as countries on Earth, controlling their capital and conquering provinces. The goal: dominate the globe.

## Features

- 500+ provinces across all countries
- Turn-based tactical combat
- Multiple unit types and research system
- Local-first development with VPS deployment support

## Quick Start

```bash
cd /workspace/QwenRisk9
npm install
npm run dev
```

Visit `http://localhost:3000` in your browser.

**How to Play:**
1. Enter your names and choose starting countries
2. Click "Start Game" to begin
3. Click on any province circle to select it
4. If you own the province, click "Recruit +1 Troop" or "End Turn"
5. The game auto-advances through turns

## Tech Stack

- **Backend**: Node.js + Express (serverless-ready)
- **Frontend**: Vanilla HTML/CSS/JavaScript (no build step, works everywhere)
- **Database**: SQLite (optional file-based persistence)
- **Hosting**: Localhost → VPS ready with PM2/systemd

## Structure

```
/workspace/QwenRisk9/
├── src/               # Backend logic
│   ├── game.js       # Core game engine
│   └── map/          # World data and generation
├── public/            # Frontend assets
│   ├── index.html    # Main game interface
│   ├── css/          # Stylesheets
│   └── js/           # Client-side code
├── test/             # Test suite
├── scripts/          # Dev utilities
└── docs/             # Documentation
```

## License

MIT (feel free to use this game!)
