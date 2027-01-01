FROM node:20-alpine

WORKDIR /app

# Copy package files first (better layer caching)
COPY package*.json ./

# Install dependencies (production mode only for smaller image)
RUN npm install --only=production || npm install --production

# Copy application source
COPY . .
RUN npm run build:map-assets

# Expose game server port
EXPOSE 3000

# Run the Express server
CMD ["node", "server.js"]
