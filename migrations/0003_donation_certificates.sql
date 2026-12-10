-- =============================================================================
-- HALABA City FC — Non-Destructive Donation Appreciation Certificates Migration
-- Target Database: halaba-fc-db
--
-- IMPORTANT SAFETY NOTES:
-- 1. Non-destructive only: creates the donation_certificates table and indexes
--    without modifying, renaming, or deleting any existing club tables or data.
-- 2. Strictly enforces 1-to-1 uniqueness between verified Chapa donation
--    transactions (tx_ref, payment_transaction_id) and generated certificates.
-- 3. Public QR verification joins against payment_transactions WHERE
--    payment_type = 'DONATION' AND status = 'PAID' and never exposes PII.
-- =============================================================================

CREATE TABLE IF NOT EXISTS donation_certificates (
  id TEXT PRIMARY KEY,
  certificate_id TEXT NOT NULL UNIQUE,
  tx_ref TEXT NOT NULL UNIQUE,
  payment_transaction_id TEXT NOT NULL UNIQUE,
  reference_number TEXT,
  donor_name TEXT,
  amount REAL NOT NULL CHECK(amount > 0),
  currency TEXT NOT NULL DEFAULT 'ETB' CHECK(currency = 'ETB'),
  purpose TEXT,
  donation_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_donation_certificates_cert_id
  ON donation_certificates (certificate_id);

CREATE INDEX IF NOT EXISTS idx_donation_certificates_tx_ref
  ON donation_certificates (tx_ref);
