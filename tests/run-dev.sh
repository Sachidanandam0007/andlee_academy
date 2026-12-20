#!/bin/sh
# Local full-stack run (Pages + Functions + D1 + R2) with the test Access key server.
cd "$(dirname "$0")/.."
node tests/dev-access.mjs serve > /tmp/dev-access.log 2>&1 &
MEDIA_URL=https://media.anndlee-test.in node tools/build.mjs >/dev/null 2>&1
exec npx wrangler pages dev dist --port 8788 --ip 127.0.0.1 \
  --binding DEV_MODE=1 --binding ACCESS_CERTS_URL=http://127.0.0.1:8899/certs \
  --binding ACCESS_TEAM_DOMAIN=devteam.cloudflareaccess.com --binding ACCESS_AUD=test-aud \
  --binding OWNER_EMAILS=owner1@example.test,owner2@example.test \
  --binding MEDIA_URL=https://media.anndlee-test.in --binding ADMIN_USERNAME=admin
