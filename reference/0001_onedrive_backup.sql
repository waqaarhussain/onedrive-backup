CREATE TABLE IF NOT EXISTS budget_backup_connections (
  user_id TEXT PRIMARY KEY NOT NULL,
  connection_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  refresh TEXT,
  backup_key TEXT NOT NULL,
  salt TEXT NOT NULL,
  folder_id TEXT NOT NULL,
  last_saved TEXT,
  last_revision INTEGER,
  error TEXT,
  lease TEXT,
  lease_until INTEGER
);
CREATE TABLE IF NOT EXISTS budget_backup_queue (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  envelope TEXT NOT NULL,
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS budget_backup_queue_user_revision ON budget_backup_queue(user_id, revision);
