import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = process.env.DATA_DIR || (process.env.NODE_ENV === 'production' ? join(root, '.data') : join(root, 'data'))
const file = join(dataDir, 'amigo.sqlite')
mkdirSync(dataDir, { recursive: true })

export const db = new DatabaseSync(file)
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    session_token TEXT,
    active_participant_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    event_date TEXT,
    budget_cents INTEGER NOT NULL,
    currency TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    drawn_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS participants (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES events(id),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    is_organizer INTEGER NOT NULL DEFAULT 0,
    confirmed_at TEXT,
    invite_token TEXT NOT NULL UNIQUE,
    session_token TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(event_id, email)
  );

  CREATE TABLE IF NOT EXISTS exclusions (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES events(id),
    a_id TEXT NOT NULL,
    b_id TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS assignments (
    event_id TEXT NOT NULL,
    giver_id TEXT NOT NULL,
    receiver_id TEXT NOT NULL,
    PRIMARY KEY (event_id, giver_id)
  );

  CREATE TABLE IF NOT EXISTS options (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    title TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS gifts (
    id TEXT PRIMARY KEY,
    option_id TEXT NOT NULL REFERENCES options(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    image_url TEXT,
    product_url TEXT,
    note TEXT NOT NULL DEFAULT '',
    limited INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    event_id TEXT,
    to_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    link TEXT,
    status TEXT NOT NULL,
    error TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_accounts_session ON accounts(session_token);
  CREATE INDEX IF NOT EXISTS idx_participants_event ON participants(event_id);
  CREATE INDEX IF NOT EXISTS idx_participants_session ON participants(session_token);
  CREATE INDEX IF NOT EXISTS idx_options_owner ON options(owner_id);
  CREATE INDEX IF NOT EXISTS idx_gifts_option ON gifts(option_id);
`)

const participantColumns = db.prepare('PRAGMA table_info(participants)').all()
if (!participantColumns.some((column) => column.name === 'pin_hash')) {
  db.exec('ALTER TABLE participants ADD COLUMN pin_hash TEXT')
}

const giftColumns = db.prepare('PRAGMA table_info(gifts)').all()
if (!giftColumns.some((column) => column.name === 'limited')) {
  db.exec('ALTER TABLE gifts ADD COLUMN limited INTEGER NOT NULL DEFAULT 0')
}

export function tx(work) {
  db.exec('BEGIN')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    try { db.exec('ROLLBACK') } catch { /* already closed */ }
    throw error
  }
}
