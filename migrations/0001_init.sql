-- Owner CMS database (Cloudflare D1). Apply with: npx wrangler d1 migrations apply anndlee-cms --remote
CREATE TABLE IF NOT EXISTS admin_users (
  username   TEXT PRIMARY KEY,
  pw_hash    TEXT NOT NULL,      -- PBKDF2-SHA256, 100,000 rounds, unique salt
  pw_salt    TEXT NOT NULL,
  pw_iter    INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,   -- only a SHA-256 of the cookie is stored
  username   TEXT NOT NULL,
  email      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen  INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip         TEXT,
  ua         TEXT
);
CREATE TABLE IF NOT EXISTS login_attempts (
  key           TEXT PRIMARY KEY,
  count         INTEGER NOT NULL,
  first_at      INTEGER NOT NULL,
  blocked_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS content (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,   -- AUTOINCREMENT: version numbers are never reused
  kind       TEXT NOT NULL CHECK (kind IN ('draft', 'published')),
  json       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  email      TEXT NOT NULL,
  note       TEXT
);
CREATE INDEX IF NOT EXISTS content_kind_id ON content (kind, id);
CREATE TABLE IF NOT EXISTS media (
  key        TEXT PRIMARY KEY,
  url        TEXT NOT NULL,
  type       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  name       TEXT,
  created_at INTEGER NOT NULL,
  email      TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     INTEGER NOT NULL,
  email  TEXT,
  action TEXT NOT NULL,
  detail TEXT,
  ip     TEXT
);
