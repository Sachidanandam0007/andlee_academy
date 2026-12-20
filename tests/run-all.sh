#!/bin/sh
# Full local test run: fresh database, Cloudflare stack, browser journey, attack tests.
#   TEST_PW='<owner password to use in the test>' sh tests/run-all.sh <fixtures-dir> <screenshots-dir>
cd "$(dirname "$0")/.."
pkill -f "wrangler pages dev" 2>/dev/null; pkill -f dev-access.mjs 2>/dev/null; sleep 1
rm -rf .wrangler/state && npx wrangler d1 migrations apply anndlee-cms --local >/dev/null 2>&1
sh tests/run-dev.sh > /tmp/anndlee-wrangler.log 2>&1 &
for i in $(seq 40); do curl -s -o /dev/null http://127.0.0.1:8788/ && break; sleep 1; done
NODE_PATH=$(npm root -g) node tests/e2e-cms.cjs "$1" "$2"; A=$?
npx wrangler d1 execute anndlee-cms --local --command "DELETE FROM login_attempts" >/dev/null 2>&1
node tests/security-api.mjs "$1"; B=$?
pkill -f "wrangler pages dev"; pkill -f dev-access.mjs
exit $((A + B))
