-- =============================================================================
-- HALABA City FC — Non-Destructive Payment Transactions Migration (Stage 1)
-- Target Database: halaba-fc-db
--
-- IMPORTANT SAFETY NOTES:
-- 1. Non-destructive only: creates the payment_transactions table and indexes
--    without modifying, renaming, or deleting any existing club tables.
-- 2. Never stores Chapa secret keys or raw verification bearer tokens
--    (verify_token_hash stores only the SHA-256 hex digest).
-- =============================================================================

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  tx_ref TEXT NOT NULL UNIQUE,
  payment_type TEXT NOT NULL CHECK(payment_type IN ('SHOP_ORDER', 'DONATION', 'MEMBERSHIP')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'PAID', 'FAILED', 'CANCELLED')),
  expected_amount REAL NOT NULL CHECK(expected_amount > 0),
  paid_amount REAL,
  currency TEXT NOT NULL DEFAULT 'ETB' CHECK(currency = 'ETB'),
  reference_number TEXT UNIQUE,
  verify_token_hash TEXT NOT NULL,
  item_id TEXT,
  quantity INTEGER,
  membership_tier TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  customer_email TEXT,
  purpose TEXT,
  metadata_json TEXT,
  chapa_status TEXT,
  chapa_reference TEXT,
  checkout_url TEXT,
  failure_reason TEXT,
  is_live_mode INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  verified_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_status_created
  ON payment_transactions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_type_created
  ON payment_transactions (payment_type, created_at DESC);
