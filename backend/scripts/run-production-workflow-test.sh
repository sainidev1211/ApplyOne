#!/usr/bin/env bash
# Local integration runner only; no production credentials or network endpoints.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${APPLYONE_TEST_MONGOD:?Specify an installed official mongod executable}"
test -x "$APPLYONE_TEST_MONGOD"
root="$(cd .. && pwd)"
mkdir -p "$root/.local-test"
testdir="$(mktemp -d "$root/.local-test/workflow-fixture.XXXXXX")"
mkdir "$testdir/mongo"
export DATABASE_URL='postgresql://postgres@127.0.0.1:55432/postgres?connection_limit=1'
export WORKFLOW_TEST_MONGO_URI='mongodb://127.0.0.1:27018'
export LEDGER_TEST_MONGO_URI="$WORKFLOW_TEST_MONGO_URI"
export APPLYONE_CONTROLLED_WORKFLOW_TEST=true
export FIXTURE_TEST_DIRECTORY="$testdir"
pids=()
cleanup(){ for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done; wait || true; }
trap cleanup EXIT
# Refuse to use a pre-existing listening server. Both processes use fresh directories.
node -e 'const net=require("net");Promise.all([27018,55432].map(port=>new Promise((resolve,reject)=>{const server=net.createServer();server.once("error",reject);server.listen(port,"127.0.0.1",()=>server.close(resolve));}))).catch(()=>process.exit(1));'
"$APPLYONE_TEST_MONGOD" --dbpath "$testdir/mongo" --bind_ip 127.0.0.1 --port 27018 --nounixsocket --setParameter diagnosticDataCollectionEnabled=false --logpath "$testdir/mongo.log" >/dev/null 2>&1 & pids+=("$!")
node --input-type=module - > "$testdir/sql.log" 2>&1 <<'JS' &
import {PGlite} from '@electric-sql/pglite';import {PGLiteSocketServer} from '@electric-sql/pglite-socket';
const db=await PGlite.create(process.env.FIXTURE_TEST_DIRECTORY+'/postgres');const server=new PGLiteSocketServer({db,port:55432,host:'127.0.0.1',maxConnections:4});
await server.start();console.log('Fixture SQL server ready.');
async function stop(){await server.stop();await db.close();process.exit(0);}process.on('SIGINT',stop);process.on('SIGTERM',stop);
JS
pids+=("$!")
for n in $(seq 1 40); do if node -e 'const net=require("net");Promise.all([27018,55432].map(port=>new Promise((resolve,reject)=>{const s=net.connect(port,"127.0.0.1",()=>{s.destroy();resolve()});s.on("error",reject)}))).catch(()=>process.exit(1))'; then break; fi; sleep 1; done
# Actual schema deployed to the fresh isolated SQL directory.
node_modules/.bin/prisma db push
npm run build
if [[ "${WORKFLOW_PROFILE_ONLY:-false}" != true ]]; then
  node scripts/test-headless-worker.cjs
  node scripts/test-worker-lease-mongo.cjs
  node scripts/test-automation-ledger-mongo.cjs
  node scripts/test-company-identity-mongo.cjs
  node scripts/test-agent-entitlement-mongo.cjs
  node scripts/test-agent-mongo.cjs
  node scripts/test-production-workflow.cjs
  node scripts/test-workflow-process-restart.cjs
  node scripts/test-operational-sheets-recovery-mongo.cjs
fi

# Test the real HTTP application, isolated signup/profile and role authorization.
export MONGODB_URI="$WORKFLOW_TEST_MONGO_URI/applyone_http_fixture"
export JWT_SECRET="$(openssl rand -hex 48)"
export PORT=3003 NODE_ENV=development LOCAL_ONLY=true LOCAL_GOOGLE_ENABLED=false
export FRONTEND_URL=http://127.0.0.1:3000 BACKEND_PUBLIC_URL=http://127.0.0.1:3003
export GOOGLE_CLIENT_ID= REDIS_URL= RESEND_API_KEY= GROQ_API_KEY= ENABLE_NEW_CHECKOUT=false
export OPERATIONAL_SHEETS_ENABLED=false GREENHOUSE_AUTHORIZED_BOARDS=
node dist/src/main.js > "$testdir/http-api.log" 2>&1 & pids+=("$!")
for n in $(seq 1 30); do if curl -fsS http://127.0.0.1:3003/health/ready >/dev/null 2>&1; then break; fi; sleep 1; done
curl -fsS http://127.0.0.1:3003/health/ready >/dev/null || { tail -30 "$testdir/http-api.log"; exit 1; }
node scripts/test-profile-http.cjs
if [[ "${WORKFLOW_UI_TEST:-false}" == true ]]; then
  (cd .. && APPLYONE_ISOLATED_UI_TEST=true node scripts/test-automation-onboarding.cjs)
fi
