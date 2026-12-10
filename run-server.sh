#!/bin/bash
cd /workspace/QwenRisk9
node server.js > /tmp/server.log 2>&1 &
echo "Server PID: $!"
sleep 8
curl http://localhost:3000/api/game | head -c 150
