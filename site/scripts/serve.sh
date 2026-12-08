#!/bin/sh
# Restart the local production server on port 3010 (used for screenshots).
pid=$(netstat -ano | grep ":3010 " | grep LISTENING | awk '{print $5}' | head -1)
[ -n "$pid" ] && taskkill //F //PID $pid >/dev/null 2>&1
cd "$(dirname "$0")/.." && (npx next start -p 3010 > .next/serve.log 2>&1 &)
sleep 4
