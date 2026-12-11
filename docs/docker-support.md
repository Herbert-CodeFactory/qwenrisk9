# QwenRisk9 - Docker Support (Phase 2)

## Overview

QwenRisk9 can be containerized using Docker for easy deployment across environments.

---

## Dockerfile

```dockerfile
FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies (production mode only)
RUN npm install --only=production || npm install --production

# Copy application source
COPY . .

# Expose game server port
EXPOSE 3000

# Start the Express server
CMD ["node", "server.js"]
```

---

## docker-compose.yml

```yaml
version: '3.8'

services:
  qwenrisk9:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - ./game-state.json:/app/game-state.json
    environment:
      - NODE_ENV=production
```

---

## Deployment Checklist

- [x] Create `Dockerfile` in project root
- [ ] Add `docker-compose.yml` for easy local dev/deploy
- [ ] Test container builds on CI pipeline
- [ ] Document deployment procedures in README.md
- [ ] Add health check endpoints for orchestration
