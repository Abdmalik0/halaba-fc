/**
 * Edge-compatible Sales Manager Authentication & Session Management.
 * Uses WebCrypto PBKDF2-SHA256 + SHA-256 hashed CSPRNG bearer tokens in D1.
 * Strictly isolated from Club Administrator accounts and non-shop permissions.
 */

import { CloudflareEnv, D1Database, cleanString, nowIso } from './d1';

export const SALES_TOKEN_PREFIX = 'halaba_sales_';
export const SALES_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const PBKDF2_ITERATIONS = 100_000;

export interface SalesAccountRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  is_active: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export interface SalesAccountPublic {
  id: string;
  username: string;
  displayName: string;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface SalesSessionIdentity {
  accountId: string;
  username: string;
  displayName: string;
  expiresAt: string;
}

const ensuredSchemaDbs = new WeakSet<D1Database>();

export async function ensureSalesSchema(db: D1Database): Promise<void> {
  if (ensuredSchemaDbs.has(db)) {
    return;
  }

  const statements = [
    `CREATE TABLE IF NOT EXISTS sales_accounts (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS sales_sessions (
      token_hash TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sales_notification_acks (
      order_id TEXT PRIMARY KEY,
      tx_ref TEXT NOT NULL UNIQUE,
      acknowledged_by TEXT NOT NULL,
      acknowledged_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_sales_sessions_expires ON sales_sessions (expires_at)`,
    `CREATE INDEX IF NOT EXISTS idx_sales_sessions_account ON sales_sessions (account_id)`,
    `CREATE INDEX IF NOT EXISTS idx_sales_notification_acks_time ON sales_notification_acks (acknowledged_at DESC)`,
  ];

  for (const sql of statements) {
    await db.prepare(sql).run();
  }

  ensuredSchemaDbs.add(db);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[a-f0-9]+$/i.test(hex) || hex.length % 2 !== 0) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function sha256HexString(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return bytesToHex(new Uint8Array(digest));
}

export function constantTimeEqualStrings(a: string, b: string): boolean {
  if (!a || !b) return false;
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

export function normalizeSalesUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 100) return null;
  if (!/^[a-z0-9._@-]+$/.test(normalized)) return null;
  return normalized;
}

export function validateSalesPasswordStrength(raw: unknown): { ok: boolean; error?: string; password?: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Password is required.' };
  }
  if (raw.length < 8 || raw.length > 128) {
    return { ok: false, error: 'Password must be between 8 and 128 characters.' };
  }
  if (!/[a-zA-Z]/.test(raw) || !/\d/.test(raw)) {
    return { ok: false, error: 'Password must contain at least one letter and one number.' };
  }
  return { ok: true, password: raw };
}

export async function hashSalesPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password) as BufferSource,
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derivedBits))}`;
}

export async function verifySalesPassword(password: string, storedHash: string): Promise<boolean> {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;

  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 300_000) return false;

  const salt = hexToBytes(parts[2]);
  const expectedHex = parts[3];
  if (!salt || !expectedHex || expectedHex.length !== 64) return false;

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password) as BufferSource,
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  const computedHex = bytesToHex(new Uint8Array(derivedBits));
  return constantTimeEqualStrings(computedHex, expectedHex);
}

export function generateSalesBearerToken(): string {
  const randomBytes = new Uint8Array(24);
  crypto.getRandomValues(randomBytes);
  return `${SALES_TOKEN_PREFIX}${bytesToHex(randomBytes)}`;
}

export function mapSalesAccountPublic(row: SalesAccountRow): SalesAccountPublic {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    isActive: Number(row.is_active) === 1,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at,
  };
}

export interface SalesLoginResult {
  ok: boolean;
  status: number;
  error?: string;
  token?: string;
  expiresAt?: string;
  account?: {
    id: string;
    username: string;
    displayName: string;
    role: 'SALES';
  };
}

export async function authenticateSalesLogin(
  db: D1Database,
  env: CloudflareEnv | undefined,
  usernameRaw: unknown,
  passwordRaw: unknown
): Promise<SalesLoginResult> {
  const username = normalizeSalesUsername(usernameRaw);
  const password = typeof passwordRaw === 'string' ? passwordRaw : '';

  if (!username || !password) {
    return {
      ok: false,
      status: 400,
      error: 'Valid sales username/email and password are required.',
    };
  }

  await ensureSalesSchema(db);

  const accountRow = await db
    .prepare('SELECT * FROM sales_accounts WHERE LOWER(username) = LOWER(?) LIMIT 1')
    .bind(username)
    .first<SalesAccountRow>();

  let matchedIdentity: { id: string; username: string; displayName: string; fromDb: boolean } | null = null;

  if (accountRow) {
    const valid = await verifySalesPassword(password, accountRow.password_hash);
    if (!valid) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid sales username or password.',
      };
    }
    if (Number(accountRow.is_active) !== 1) {
      return {
        ok: false,
        status: 403,
        error: 'This sales account is currently disabled by club administration.',
      };
    }
    matchedIdentity = {
      id: accountRow.id,
      username: accountRow.username,
      displayName: accountRow.display_name || 'Shop Sales Manager',
      fromDb: true,
    };
  } else {
    const envUsername = normalizeSalesUsername(env?.SALES_LOGIN_EMAIL);
    const envPassword = typeof env?.SALES_LOGIN_PASSWORD === 'string' ? env.SALES_LOGIN_PASSWORD : '';
    if (
      envUsername &&
      envPassword &&
      constantTimeEqualStrings(username, envUsername) &&
      constantTimeEqualStrings(password, envPassword)
    ) {
      matchedIdentity = {
        id: 'env-sales',
        username: envUsername,
        displayName: 'Shop Sales Manager',
        fromDb: false,
      };
    }
  }

  if (!matchedIdentity) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid sales username or password.',
    };
  }

  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + SALES_SESSION_TTL_MS).toISOString();
  const token = generateSalesBearerToken();
  const tokenHash = await sha256HexString(token);

  await db
    .prepare('DELETE FROM sales_sessions WHERE expires_at <= ?')
    .bind(createdAt)
    .run();

  await db
    .prepare(
      `INSERT INTO sales_sessions (token_hash, account_id, username, display_name, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(
      tokenHash,
      matchedIdentity.id,
      matchedIdentity.username,
      matchedIdentity.displayName,
      expiresAt,
      createdAt
    )
    .run();

  if (matchedIdentity.fromDb) {
    await db
      .prepare('UPDATE sales_accounts SET last_login_at = ? WHERE id = ?')
      .bind(createdAt, matchedIdentity.id)
      .run();
  }

  return {
    ok: true,
    status: 200,
    token,
    expiresAt,
    account: {
      id: matchedIdentity.id,
      username: matchedIdentity.username,
      displayName: matchedIdentity.displayName,
      role: 'SALES',
    },
  };
}

export async function authenticateSalesBearerToken(
  db: D1Database,
  token: string
): Promise<{ ok: boolean; status: number; reason?: string; session?: SalesSessionIdentity }> {
  if (!token || !token.startsWith(SALES_TOKEN_PREFIX)) {
    return { ok: false, status: 401, reason: 'Invalid sales session token.' };
  }

  await ensureSalesSchema(db);
  const tokenHash = await sha256HexString(token);
  const sessionRow = await db
    .prepare('SELECT * FROM sales_sessions WHERE token_hash = ? LIMIT 1')
    .bind(tokenHash)
    .first<{
      token_hash: string;
      account_id: string;
      username: string;
      display_name: string;
      expires_at: string;
    }>();

  if (!sessionRow) {
    return { ok: false, status: 401, reason: 'Sales session has expired or been signed out.' };
  }

  const now = nowIso();
  if (sessionRow.expires_at <= now) {
    await db.prepare('DELETE FROM sales_sessions WHERE token_hash = ?').bind(tokenHash).run();
    return { ok: false, status: 401, reason: 'Sales session expired. Please sign in again.' };
  }

  if (sessionRow.account_id !== 'env-sales') {
    const account = await db
      .prepare('SELECT is_active, username, display_name FROM sales_accounts WHERE id = ? LIMIT 1')
      .bind(sessionRow.account_id)
      .first<{ is_active: number; username: string; display_name: string }>();

    if (!account || Number(account.is_active) !== 1) {
      await db.prepare('DELETE FROM sales_sessions WHERE token_hash = ?').bind(tokenHash).run();
      return { ok: false, status: 403, reason: 'Sales account is disabled or removed.' };
    }

    return {
      ok: true,
      status: 200,
      session: {
        accountId: sessionRow.account_id,
        username: account.username,
        displayName: account.display_name,
        expiresAt: sessionRow.expires_at,
      },
    };
  }

  return {
    ok: true,
    status: 200,
    session: {
      accountId: sessionRow.account_id,
      username: sessionRow.username,
      displayName: sessionRow.display_name,
      expiresAt: sessionRow.expires_at,
    },
  };
}

export async function revokeSalesBearerToken(db: D1Database, token: string): Promise<void> {
  if (!token || !token.startsWith(SALES_TOKEN_PREFIX)) return;
  await ensureSalesSchema(db);
  const tokenHash = await sha256HexString(token);
  await db.prepare('DELETE FROM sales_sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export async function listSalesAccountsForAdmin(
  db: D1Database,
  env?: CloudflareEnv
): Promise<{ accounts: SalesAccountPublic[]; envFallbackConfigured: boolean; envFallbackUsername: string | null }> {
  await ensureSalesSchema(db);
  const res = await db
    .prepare('SELECT * FROM sales_accounts ORDER BY updated_at DESC LIMIT 20')
    .all<SalesAccountRow>();

  const envUsername = normalizeSalesUsername(env?.SALES_LOGIN_EMAIL);
  const envConfigured = Boolean(
    envUsername &&
      typeof env?.SALES_LOGIN_PASSWORD === 'string' &&
      env.SALES_LOGIN_PASSWORD.length >= 8
  );

  return {
    accounts: (res.results || []).map(mapSalesAccountPublic),
    envFallbackConfigured: envConfigured,
    envFallbackUsername: envConfigured ? envUsername : null,
  };
}

export async function upsertSalesAccountByAdmin(
  db: D1Database,
  actorEmail: string,
  input: Record<string, unknown>
): Promise<SalesAccountPublic> {
  await ensureSalesSchema(db);

  const username = normalizeSalesUsername(input.username ?? input.email);
  if (!username) {
    throw new Error('Sales username or email must be 3-100 safe characters (letters, numbers, . _ @ -).');
  }

  const displayName = cleanString(input.displayName, 80) || 'Shop Sales Manager';
  const isActive = input.isActive === undefined ? true : Boolean(input.isActive);
  const requestedId = cleanString(input.id, 128);
  const rawPassword = typeof input.password === 'string' ? input.password : '';
  const now = nowIso();

  let existing: SalesAccountRow | null = null;
  if (requestedId) {
    existing = await db
      .prepare('SELECT * FROM sales_accounts WHERE id = ? LIMIT 1')
      .bind(requestedId)
      .first<SalesAccountRow>();
  }
  if (!existing) {
    existing = await db
      .prepare('SELECT * FROM sales_accounts WHERE LOWER(username) = LOWER(?) LIMIT 1')
      .bind(username)
      .first<SalesAccountRow>();
  }

  if (existing) {
    let nextPasswordHash = existing.password_hash;
    let shouldRevokeSessions = !isActive;

    if (rawPassword.length > 0) {
      const pwCheck = validateSalesPasswordStrength(rawPassword);
      if (!pwCheck.ok || !pwCheck.password) {
        throw new Error(pwCheck.error || 'Weak password.');
      }
      nextPasswordHash = await hashSalesPassword(pwCheck.password);
      shouldRevokeSessions = true;
    }

    await db
      .prepare(
        `UPDATE sales_accounts
         SET username = ?, display_name = ?, password_hash = ?, is_active = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(username, displayName, nextPasswordHash, isActive ? 1 : 0, now, existing.id)
      .run();

    if (shouldRevokeSessions) {
      await db.prepare('DELETE FROM sales_sessions WHERE account_id = ?').bind(existing.id).run();
    }

    const updated = await db
      .prepare('SELECT * FROM sales_accounts WHERE id = ? LIMIT 1')
      .bind(existing.id)
      .first<SalesAccountRow>();

    return mapSalesAccountPublic(updated || existing);
  }

  const pwCheck = validateSalesPasswordStrength(rawPassword);
  if (!pwCheck.ok || !pwCheck.password) {
    throw new Error(pwCheck.error || 'A strong password (8+ chars with letters and numbers) is required.');
  }

  const id = `sales-${crypto.randomUUID()}`;
  const passwordHash = await hashSalesPassword(pwCheck.password);

  await db
    .prepare(
      `INSERT INTO sales_accounts (
        id, username, display_name, password_hash, is_active, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, username, displayName, passwordHash, isActive ? 1 : 0, actorEmail || 'admin', now, now)
    .run();

  const created = await db
    .prepare('SELECT * FROM sales_accounts WHERE id = ? LIMIT 1')
    .bind(id)
    .first<SalesAccountRow>();

  if (!created) {
    throw new Error('Failed to create sales account.');
  }
  return mapSalesAccountPublic(created);
}

export async function deleteSalesAccountByAdmin(db: D1Database, accountId: string): Promise<boolean> {
  await ensureSalesSchema(db);
  const id = cleanString(accountId, 128);
  if (!id) return false;
  await db.prepare('DELETE FROM sales_sessions WHERE account_id = ?').bind(id).run();
  const res = await db.prepare('DELETE FROM sales_accounts WHERE id = ?').bind(id).run();
  return Number(res.meta?.changes ?? 0) > 0;
}
