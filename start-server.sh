#!/bin/bash
cd /workspace/QwenRisk9
node server.js > /tmp/server.log 2>&1 &
echo "Server started with PID: $!"
sleep 5
curl -s http://localhost:3000/api/game | head -c 200
