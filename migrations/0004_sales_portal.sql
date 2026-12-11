-- ============================================================================
-- HALABA City FC — Sales Manager Portal, Scoped Sessions & Paid Order Alerts
-- Non-destructive migration adding dedicated /sales staff authentication
-- (isolated from Club Admin accounts) and persistent paid shop order alert
-- acknowledgments.
-- ============================================================================

CREATE TABLE IF NOT EXISTS sales_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sales_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_notification_acks (
  order_id TEXT PRIMARY KEY,
  tx_ref TEXT NOT NULL UNIQUE,
  acknowledged_by TEXT NOT NULL,
  acknowledged_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sales_sessions_expires
  ON sales_sessions (expires_at);

CREATE INDEX IF NOT EXISTS idx_sales_sessions_account
  ON sales_sessions (account_id);

CREATE INDEX IF NOT EXISTS idx_sales_notification_acks_time
  ON sales_notification_acks (acknowledged_at DESC);
