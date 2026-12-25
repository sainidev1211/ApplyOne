#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
runtime="$root/.runtime-local"
test -f "$runtime/backend.env" && test -f "$runtime/local-admin.json" && test -d "$runtime/postgres" || { echo 'Clean local runtime has not been initialized. See MAC_RUNTIME_README.md.'; exit 1; }
test -d "$root/.local-dev/mongo" && test -f "$root/backend/dist/src/main.js" && test -f "$root/backend/dist/src/agent-worker.js" && test -f "$root/dist-real/index.html" || { echo 'Local build or database files missing. See MAC_RUNTIME_README.md.'; exit 1; }
for port in 27018 55433 3002 3000 3001; do
  if lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null; then
    echo "Port $port is already listening. No service was stopped or started; use the running server or stop it yourself first."
    exit 1
  fi
done
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM
mongod --dbpath "$root/.local-dev/mongo" --bind_ip 127.0.0.1 --port 27018 --logpath "$runtime/mongo.log" > "$runtime/mongo-run.log" 2>&1 & pids+=("$!")
(cd backend && exec env APPLYONE_CLEAN_RUNTIME=true node scripts/local-pg.mjs) > "$runtime/postgres-run.log" 2>&1 & pids+=("$!")
for attempt in {1..20}; do
  if lsof -nP -iTCP:27018 -sTCP:LISTEN >/dev/null && lsof -nP -iTCP:55433 -sTCP:LISTEN >/dev/null; then break; fi
  sleep 1
done
lsof -nP -iTCP:27018 -sTCP:LISTEN >/dev/null
lsof -nP -iTCP:55433 -sTCP:LISTEN >/dev/null
(cd backend && exec env APPLYONE_AUTOMATION_MODE=external node --env-file="$runtime/backend.env" dist/src/main.js) > "$runtime/api.log" 2>&1 & pids+=("$!")
(cd backend && exec env APPLYONE_AUTOMATION_MODE=external node --env-file="$runtime/backend.env" dist/src/agent-worker.js) > "$runtime/automation-agent.log" 2>&1 & pids+=("$!")
node --env-file="$runtime/backend.env" scripts/serve-local-real.cjs > "$runtime/frontend.log" 2>&1 & pids+=("$!")
for attempt in {1..30}; do
  if curl -fsS http://127.0.0.1:3002/health >/dev/null; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:3002/health >/dev/null
printf '%s\n' 'Applicant: http://localhost:3000/' 'Internships: http://localhost:3000/jobs?type=INTERNSHIP' 'Admin: http://localhost:3001/portal-access/login' 'Independent automation agent: headless server-side process; no website or browser required.' 'Press Ctrl+C to stop these services gracefully.'
while :; do
  for pid in "${pids[@]}"; do kill -0 "$pid" 2>/dev/null || { echo 'A service exited. Review your private runtime logs.'; exit 1; }; done
  sleep 3
done
