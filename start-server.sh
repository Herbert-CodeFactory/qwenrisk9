#!/bin/bash
cd /workspace/QwenRisk9
node server.js > /tmp/server.log 2>&1 &
SERVER_PID=$!
echo "✅ Server started with PID: $SERVER_PID"
echo "   Waiting for server to initialize..."
sleep 8
curl -s http://localhost:3000/api/game | head -c 150
echo ""
echo "✅ Check /tmp/server.log for any startup errors"
