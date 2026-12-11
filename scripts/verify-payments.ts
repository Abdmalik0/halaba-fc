/**
 * HALABA City FC — Stage 1 Chapa Payment Backend Verification Suite
 *
 * Uses Node's built-in SQLite (`node:sqlite`), the actual `migrations/0002_payment_transactions.sql`,
 * WebCrypto RS256 test JWTs, mocked Chapa/Firestore HTTP responses, and the real
 * Cloudflare Pages Functions handlers to test all 13 security & reliability scenarios.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  CloudflareEnv,
  D1Database,
  D1PreparedStatement,
  D1Result,
  PagesContext,
  clearSchemaCache,
} from '../cf-lib/d1';
import { clearRateLimitBuckets } from '../cf-lib/rateLimit';
import {
  CERTIFICATE_ID_REGEX,
  MEMBERSHIP_TIER_PRICES,
  ensureDonationCertificateForRow,
  verifyChapaPayment,
} from '../cf-lib/payments';
import { onRequestPost as initPaymentPost } from '../functions/api/initialize-payment/index';
import { onRequestPost as verifyPaymentPost } from '../functions/api/verify-payment/index';
import {
  onRequestGet as verifyPaymentGet,
  onRequestPost as verifyPaymentCallbackPost,
} from '../functions/api/verify-payment/[tx_ref]';
import { onRequestGet as paymentStatusGet } from '../functions/api/payment-status/[tx_ref]';
import { onRequestGet as donationCertificateGet } from '../functions/api/donation-certificate/[certificate_id]';
import { onRequestPost as productsPost } from '../functions/api/products/index';
import {
  onRequestPut as productPut,
  onRequestDelete as productDelete,
} from '../functions/api/products/[id]';
import { onRequestPost as matchesPost } from '../functions/api/matches/index';
import { onRequestGet as shopOrdersGet } from '../functions/api/shop-orders/index';
import { onRequestPatch as shopOrderPatch } from '../functions/api/shop-orders/[id]';
import { onRequestGet as donationsGet } from '../functions/api/donations/index';
import { onRequestGet as membershipPaymentsGet } from '../functions/api/membership-payments/index';
import {
  onRequestGet as salesAccountGet,
  onRequestPut as salesAccountPut,
  onRequestDelete as salesAccountDelete,
} from '../functions/api/sales/account';
import { onRequestPost as salesLoginPost } from '../functions/api/sales/auth/login';
import { onRequestGet as salesMeGet } from '../functions/api/sales/auth/me';
import { onRequestPost as salesLogoutPost } from '../functions/api/sales/auth/logout';
import { onRequestGet as salesNotificationsGet } from '../functions/api/sales/notifications/index';
import { onRequestPost as salesNotificationsAckPost } from '../functions/api/sales/notifications/ack';
import { onRequestPost as adminClearRecordsPost } from '../functions/api/admin/clear-records';

class PaymentTestSqliteD1Database implements D1Database {
  sqlite: DatabaseSync;

  constructor(options?: { withProductsTable?: boolean }) {
    this.sqlite = new DatabaseSync(':memory:');

    // Execute non-destructive payment & certificate migration SQL directly
    const migrationSql = fs.readFileSync(
      path.resolve('migrations/0002_payment_transactions.sql'),
      'utf8'
    );
    this.sqlite.exec(migrationSql);

    const certMigrationSql = fs.readFileSync(
      path.resolve('migrations/0003_donation_certificates.sql'),
      'utf8'
    );
    this.sqlite.exec(certMigrationSql);

    // Existing matches table for unauthorized access regression check
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        competition TEXT NOT NULL,
        competition_name TEXT NOT NULL,
        match_date TEXT NOT NULL,
        kickoff_time TEXT,
        venue TEXT,
        home_team_json TEXT NOT NULL,
        away_team_json TEXT NOT NULL,
        status TEXT NOT NULL,
        score_json TEXT,
        halftime_score_json TEXT,
        round TEXT,
        attendance TEXT,
        referee TEXT,
        live_minute INTEGER,
        live_period TEXT,
        live_events_json TEXT,
        scorers_json TEXT,
        summary TEXT,
        created_at TEXT,
        updated_at TEXT
      );
    `);

    if (options?.withProductsTable) {
      this.sqlite.exec(`
        CREATE TABLE IF NOT EXISTS products (
          id TEXT PRIMARY KEY,
          name_json TEXT,
          description_json TEXT,
          price REAL,
          image_url TEXT,
          available_sizes_json TEXT,
          category TEXT,
          in_stock INTEGER DEFAULT 1,
          featured INTEGER DEFAULT 0,
          created_at TEXT,
          updated_at TEXT
        );
      `);
    }
  }

  prepare(query: string): D1PreparedStatement {
    const sqlite = this.sqlite;
    const makeStmt = (boundValues: unknown[]): D1PreparedStatement => ({
      bind: (...values: unknown[]) => makeStmt(values),
      first: async <T = Record<string, unknown>>(colName?: string): Promise<T | null> => {
        const compiled = sqlite.prepare(query);
        const row = compiled.get(...(boundValues as any[])) as Record<string, unknown> | undefined;
        if (!row) return null;
        if (colName) return (row[colName] as T) ?? null;
        return row as T;
      },
      run: async <T = Record<string, unknown>>(): Promise<D1Result<T>> => {
        const compiled = sqlite.prepare(query);
        const info = compiled.run(...(boundValues as any[]));
        return {
          success: true,
          results: [],
          meta: {
            changes: Number(info.changes),
            last_row_id: Number(info.lastInsertRowid),
          },
        };
      },
      all: async <T = Record<string, unknown>>(): Promise<D1Result<T>> => {
        const compiled = sqlite.prepare(query);
        const rows = compiled.all(...(boundValues as any[])) as T[];
        return {
          success: true,
          results: rows,
          meta: { changes: 0 },
        };
      },
    });
    return makeStmt([]);
  }
}

const TEST_PROJECT_ID = 'halabafc';
const TEST_KEY_ID = 'payment-test-kid-1';
const TEST_CHAPA_SECRET = 'CHASECK_TEST-mockedTestSecretKeyForUnitTestsOnly0001';

function toBase64Url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function generateTestKeyPairAndJwk() {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );
  const pubJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as Record<string, unknown>;
  return {
    privateKey: pair.privateKey,
    jwksResponse: {
      keys: [{ ...pubJwk, kid: TEST_KEY_ID, alg: 'RS256', use: 'sig', kty: 'RSA' }],
    },
  };
}

async function signTestJwt(
  privateKey: CryptoKey,
  claims: Record<string, unknown>,
  kid = TEST_KEY_ID
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullClaims = {
    iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
    aud: TEST_PROJECT_ID,
    iat: nowSec - 10,
    auth_time: nowSec - 10,
    exp: nowSec + 3600,
    sub: 'test-user-1',
    email: 'admin@halabafc.et',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
    ...claims,
  };
  const headerB64 = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const payloadB64 = toBase64Url(JSON.stringify(fullClaims));
  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, signingInput);
  return `${headerB64}.${payloadB64}.${toBase64Url(new Uint8Array(signature))}`;
}

function makeEnv(db: D1Database, overrides?: Partial<CloudflareEnv>): CloudflareEnv {
  return {
    DB: db,
    FIREBASE_PROJECT_ID: TEST_PROJECT_ID,
    ADMIN_EMAILS: 'admin@halabafc.et',
    CHAPA_SECRET_KEY: TEST_CHAPA_SECRET,
    PUBLIC_BASE_URL: 'https://halaba-fc.pages.dev',
    ...overrides,
  };
}

function makeCtx<TParams extends Record<string, string> = Record<string, string>>(
  request: Request,
  db: D1Database,
  params: TParams = {} as TParams,
  envOverrides?: Partial<CloudflareEnv>
): PagesContext<TParams> {
  return {
    request,
    env: makeEnv(db, envOverrides),
    params,
  };
}

async function runTests() {
  const { privateKey, jwksResponse } = await generateTestKeyPairAndJwk();
  const adminToken = await signTestJwt(privateKey, {
    sub: 'admin-uid-1',
    email: 'admin@halabafc.et',
  });
  const nonAdminToken = await signTestJwt(privateKey, {
    sub: 'fan-uid-2',
    email: 'regularfan@example.com',
  });

  const originalFetch = globalThis.fetch;
  let fetchHandler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = async () =>
    new Response('Not mocked', { status: 500 });

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('https://www.googleapis.com/service_accounts/v1/jwk/')) {
      return new Response(JSON.stringify(jwksResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
      });
    }
    return fetchHandler(input, init);
  };

  let passed = 0;
  let total = 0;

  async function test(name: string, fn: () => Promise<void>) {
    total++;
    clearRateLimitBuckets();
    clearSchemaCache();
    await fn();
    passed++;
    console.log(`\x1b[32mPASS\x1b[0m [${total}] ${name}`);
  }

  try {
    // 1. Valid initialization (Shop, Donation, Membership)
    await test('1. Valid initialization for Membership (200/500/1000 ETB), Donation, and Shop (D1 & Firestore)', async () => {
      const db = new PaymentTestSqliteD1Database({ withProductsTable: true });
      db.sqlite
        .prepare(
          `INSERT INTO products (id, name_json, description_json, price, image_url, available_sizes_json, category, in_stock, featured, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'jersey-home-2026',
          JSON.stringify({ en: 'Halaba Home Jersey 2026' }),
          JSON.stringify({ en: 'Official Match Kit' }),
          801,
          '/images/jersey.webp',
          JSON.stringify(['S', 'M', 'L']),
          'JERSEY',
          1,
          1,
          '2026-01-01T00:00:00Z',
          '2026-01-01T00:00:00Z'
        );

      const capturedChapaPayloads: any[] = [];
      let pendingSeenBeforeChapaReturn = false;

      fetchHandler = async (input, init) => {
        const url = String(input);
        assert.equal(url, 'https://api.chapa.co/v1/transaction/initialize');
        const authHeader = (init?.headers as Record<string, string>)?.Authorization;
        assert.equal(authHeader, `Bearer ${TEST_CHAPA_SECRET}`);
        const payload = JSON.parse(String(init?.body || '{}'));
        capturedChapaPayloads.push(payload);

        // Verify D1 PENDING record already exists BEFORE Chapa responds
        const row = db.sqlite
          .prepare('SELECT status, expected_amount, currency FROM payment_transactions WHERE tx_ref = ?')
          .get(payload.tx_ref) as any;
        assert.ok(row);
        assert.equal(row.status, 'PENDING');
        assert.equal(row.currency, 'ETB');
        pendingSeenBeforeChapaReturn = true;

        return new Response(
          JSON.stringify({
            status: 'success',
            message: 'Hosted Link',
            data: { checkout_url: `https://checkout.chapa.co/checkout/payment/${payload.tx_ref}` },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      // Membership tiers: SUPPORTER=200, STANDARD=500, PREMIUM=1000
      for (const [tier, expected] of Object.entries(MEMBERSHIP_TIER_PRICES)) {
        const res = await initPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'MEMBERSHIP',
                tier,
                fullName: 'Abebe Kebede',
                phone: '0911223344',
                email: 'abebe@example.com',
                tx_ref: 'client-supplied-ref-must-be-ignored',
              }),
            }),
            db
          )
        );
        assert.equal(res.status, 200);
        const bodyText = await res.text();
        assert.equal(bodyText.includes(TEST_CHAPA_SECRET), false);
        const data = JSON.parse(bodyText);
        assert.equal(data.success, true);
        assert.equal(data.expectedAmount, expected);
        assert.equal(data.currency, 'ETB');
        assert.equal(data.isSandbox, false);
        assert.ok(data.tx_ref.startsWith('halaba-mem-'));
        assert.notEqual(data.tx_ref, 'client-supplied-ref-must-be-ignored');
        assert.ok(data.verify_token);
        assert.ok(data.checkout_url.startsWith('https://checkout.chapa.co/'));
      }
      assert.equal(pendingSeenBeforeChapaReturn, true);

      // Donation: server validates ETB amount
      const donRes = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'DONATION',
              amount: 1250,
              fullName: 'Sara Tesfaye',
              phone: '+251911556677',
              donationDetails: { purpose: 'Youth Academy' },
            }),
          }),
          db
        )
      );
      assert.equal(donRes.status, 200);
      const donData = (await donRes.json()) as any;
      assert.equal(donData.expectedAmount, 1250);
      assert.ok(donData.tx_ref.startsWith('halaba-donate-'));

      // Shop order (D1): quantity = 3 * 801 = 2403 ETB (server calculates even if amount omitted)
      const shopD1Res = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'SHOP_ORDER',
              fullName: 'Dawit Hailu',
              phone: '0922334455',
              shopOrderDetails: {
                itemId: 'jersey-home-2026',
                quantity: 3,
                size: 'L',
                streetAddress: 'Main Rd 12',
                city: 'Halaba Kulito',
              },
            }),
          }),
          db
        )
      );
      assert.equal(shopD1Res.status, 200);
      const shopD1Data = (await shopD1Res.json()) as any;
      assert.equal(shopD1Data.expectedAmount, 2403);
      assert.equal(capturedChapaPayloads.at(-1).amount, '2403');

      // Shop order (Firestore fallback when D1 products table does not exist)
      const dbNoProducts = new PaymentTestSqliteD1Database({ withProductsTable: false });
      fetchHandler = async (input, init) => {
        const url = String(input);
        if (url.includes('firestore.googleapis.com') && url.endsWith('/products/scarf-berbere-pride')) {
          return new Response(
            JSON.stringify({
              fields: {
                name: { mapValue: { fields: { en: { stringValue: 'Berbere Pride Scarf' } } } },
                price: { integerValue: '650' },
                inStock: { booleanValue: true },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url === 'https://api.chapa.co/v1/transaction/initialize') {
          const payload = JSON.parse(String(init?.body || '{}'));
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { checkout_url: `https://checkout.chapa.co/checkout/payment/${payload.tx_ref}` },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('Not found', { status: 404 });
      };

      const shopFsRes = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'SHOP_ORDER',
              fullName: 'Mekdes Alemu',
              phone: '0933445566',
              shopOrderDetails: { itemId: 'scarf-berbere-pride', quantity: 2 },
            }),
          }),
          dbNoProducts
        )
      );
      assert.equal(shopFsRes.status, 200);
      const shopFsData = (await shopFsRes.json()) as any;
      assert.equal(shopFsData.expectedAmount, 1300);
    });

    // 2. Invalid payment type
    await test('2. Rejects invalid payment types and client-supplied PAID status', async () => {
      const db = new PaymentTestSqliteD1Database();
      for (const badType of ['ADMIN_FREE', 'TICKET', '', null, 123]) {
        const res = await initPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: badType,
                status: 'PAID',
                amount: 500,
                fullName: 'Abebe Kebede',
                phone: '0911223344',
              }),
            }),
            db
          )
        );
        assert.equal(res.status, 400);
      }

      // Non-ETB currency rejected at initialization
      const usdRes = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'DONATION',
              currency: 'USD',
              amount: 100,
              fullName: 'Abebe Kebede',
              phone: '0911223344',
            }),
          }),
          db
        )
      );
      assert.equal(usdRes.status, 400);
    });

    // 3. Invalid amount
    await test('3. Rejects invalid amounts and tampered client totals for Membership & Shop', async () => {
      const db = new PaymentTestSqliteD1Database({ withProductsTable: true });
      db.sqlite
        .prepare(
          `INSERT INTO products (id, name_json, price, in_stock) VALUES ('jersey-1', '{"en":"Home"}', 801, 1)`
        )
        .run();

      const badCases = [
        { type: 'DONATION', amount: 0 },
        { type: 'DONATION', amount: -50 },
        { type: 'DONATION', amount: 'not-a-number' },
        { type: 'DONATION', amount: 2_000_000 },
        { type: 'DONATION', amount: 10.005 },
        { type: 'MEMBERSHIP', tier: 'PREMIUM', amount: 1 },
        { type: 'MEMBERSHIP', tier: 'SUPPORTER', amount: 199 },
        { type: 'SHOP_ORDER', shopOrderDetails: { itemId: 'jersey-1', quantity: 2 }, amount: 801 },
        { type: 'SHOP_ORDER', shopOrderDetails: { itemId: 'jersey-1', quantity: 0 } },
        { type: 'SHOP_ORDER', shopOrderDetails: { itemId: 'jersey-1', quantity: 1.5 } },
      ];

      for (const payload of badCases) {
        const res = await initPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fullName: 'Abebe Kebede',
                phone: '0911223344',
                ...payload,
              }),
            }),
            db
          )
        );
        assert.equal(res.status, 400, `Expected 400 for payload ${JSON.stringify(payload)}`);
      }

      const countRow = db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM payment_transactions').get() as any;
      assert.equal(countRow.cnt, 0);
    });

    // 4. Unknown product
    await test('4. Rejects unknown, out-of-stock, and unconfigured Shop products without trusting browser price', async () => {
      const db = new PaymentTestSqliteD1Database({ withProductsTable: true });
      db.sqlite
        .prepare(
          `INSERT INTO products (id, name_json, price, in_stock) VALUES ('sold-out-jersey', '{"en":"Sold Out"}', 900, 0)`
        )
        .run();

      // Unknown product ID in D1 -> 404
      const unknownRes = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'SHOP_ORDER',
              amount: 10,
              fullName: 'Abebe Kebede',
              phone: '0911223344',
              shopOrderDetails: { itemId: 'non-existent-item', quantity: 1 },
            }),
          }),
          db
        )
      );
      assert.equal(unknownRes.status, 404);

      // Out-of-stock product in D1 -> 400
      const oosRes = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'SHOP_ORDER',
              amount: 900,
              fullName: 'Abebe Kebede',
              phone: '0911223344',
              shopOrderDetails: { itemId: 'sold-out-jersey', quantity: 1 },
            }),
          }),
          db
        )
      );
      assert.equal(oosRes.status, 400);

      // No D1 products table + unseeded Firestore catalog -> 503 (never falls back to client price)
      const dbNoProd = new PaymentTestSqliteD1Database({ withProductsTable: false });
      fetchHandler = async () =>
        new Response(JSON.stringify({ documents: [] }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      // First call 404 on item, second call list returns empty
      let callCount = 0;
      fetchHandler = async () => {
        callCount++;
        if (callCount === 1) {
          return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      };
      const unseededRes = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'SHOP_ORDER',
              amount: 801,
              fullName: 'Abebe Kebede',
              phone: '0911223344',
              shopOrderDetails: { itemId: 'jersey-home-2026', quantity: 1 },
            }),
          }),
          dbNoProd
        )
      );
      assert.equal(unseededRes.status, 503);
    });

    // 5. Invalid membership tier
    await test('5. Rejects invalid membership tier', async () => {
      const db = new PaymentTestSqliteD1Database();
      const res = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'MEMBERSHIP',
              tier: 'ULTRA_VIP',
              amount: 200,
              fullName: 'Abebe Kebede',
              phone: '0911223344',
            }),
          }),
          db
        )
      );
      assert.equal(res.status, 400);
    });

    // 6. Chapa API failure (no silent sandbox fallback!)
    await test('6. Returns 502 on Chapa initialize failure or untrusted checkout URL (never silent sandbox)', async () => {
      const db = new PaymentTestSqliteD1Database();

      // Case A: Chapa returns HTTP 500
      fetchHandler = async () =>
        new Response(JSON.stringify({ status: 'failed', message: 'Upstream gateway timeout' }), {
          status: 500,
        });

      const fail500 = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'MEMBERSHIP',
              tier: 'STANDARD',
              fullName: 'Abebe Kebede',
              phone: '0911223344',
            }),
          }),
          db
        )
      );
      assert.equal(fail500.status, 502);
      const body500 = (await fail500.json()) as any;
      assert.equal(body500.success, false);
      assert.equal(body500.isSandbox, undefined);
      assert.equal(body500.checkout_url, undefined);

      // Case B: Chapa returns untrusted phishing checkout domain
      fetchHandler = async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: { checkout_url: 'https://evil-phishing.example/pay' },
          }),
          { status: 200 }
        );

      const badUrlRes = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'DONATION',
              amount: 500,
              fullName: 'Abebe Kebede',
              phone: '0911223344',
            }),
          }),
          db
        )
      );
      assert.equal(badUrlRes.status, 502);

      // Verify D1 stored both failed attempts as FAILED (never PAID)
      const rows = db.sqlite.prepare('SELECT status FROM payment_transactions').all() as any[];
      assert.equal(rows.length, 2);
      assert.ok(rows.every((r) => r.status === 'FAILED'));
    });

    // Helper to seed initialized PENDING transaction cleanly
    async function seedPendingTx(
      db: PaymentTestSqliteD1Database,
      bodyPayload: Record<string, unknown>
    ) {
      fetchHandler = async (input, init) => {
        const url = String(input);
        if (url === 'https://api.chapa.co/v1/transaction/initialize') {
          const p = JSON.parse(String(init?.body || '{}'));
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { checkout_url: `https://checkout.chapa.co/checkout/payment/${p.tx_ref}` },
            }),
            { status: 200 }
          );
        }
        return new Response('Unhandled', { status: 500 });
      };

      const res = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyPayload),
          }),
          db
        )
      );
      assert.equal(res.status, 200);
      return (await res.json()) as { tx_ref: string; verify_token: string; expectedAmount: number };
    }

    // 7. Incorrect tx_ref
    await test('7. Rejects unknown tx_ref and Chapa verification tx_ref mismatch', async () => {
      const db = new PaymentTestSqliteD1Database();
      const missingRes = await verifyPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/verify-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tx_ref: 'halaba-mem-nonexistent-12345' }),
          }),
          db
        )
      );
      assert.equal(missingRes.status, 404);

      const seeded = await seedPendingTx(db, {
        type: 'MEMBERSHIP',
        tier: 'STANDARD',
        fullName: 'Abebe Kebede',
        phone: '0911223344',
      });

      fetchHandler = async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              status: 'success',
              tx_ref: 'halaba-mem-DIFFERENT-REF-999',
              amount: '500',
              currency: 'ETB',
            },
          }),
          { status: 200 }
        );

      const mismatchRes = await verifyPaymentGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/verify-payment/${seeded.tx_ref}`),
          db,
          { tx_ref: seeded.tx_ref }
        )
      );
      assert.equal(mismatchRes.status, 422);

      const dbRow = db.sqlite
        .prepare('SELECT status FROM payment_transactions WHERE tx_ref = ?')
        .get(seeded.tx_ref) as any;
      assert.equal(dbRow.status, 'PENDING');
    });

    // 8. Incorrect amount
    await test('8. Rejects Chapa verification response with mismatched paid amount', async () => {
      const db = new PaymentTestSqliteD1Database();
      const seeded = await seedPendingTx(db, {
        type: 'MEMBERSHIP',
        tier: 'PREMIUM',
        fullName: 'Abebe Kebede',
        phone: '0911223344',
      });

      fetchHandler = async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              status: 'success',
              tx_ref: seeded.tx_ref,
              amount: '200', // Expected 1000 ETB!
              currency: 'ETB',
            },
          }),
          { status: 200 }
        );

      const res = await verifyPaymentGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/verify-payment/${seeded.tx_ref}`),
          db,
          { tx_ref: seeded.tx_ref }
        )
      );
      assert.equal(res.status, 422);

      const dbRow = db.sqlite
        .prepare('SELECT status, paid_amount FROM payment_transactions WHERE tx_ref = ?')
        .get(seeded.tx_ref) as any;
      assert.equal(dbRow.status, 'PENDING');
      assert.equal(dbRow.paid_amount, null);
    });

    // 9. Incorrect currency
    await test('9. Rejects Chapa verification response with non-ETB currency', async () => {
      const db = new PaymentTestSqliteD1Database();
      const seeded = await seedPendingTx(db, {
        type: 'DONATION',
        amount: 500,
        fullName: 'Abebe Kebede',
        phone: '0911223344',
      });

      fetchHandler = async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              status: 'success',
              tx_ref: seeded.tx_ref,
              amount: '500',
              currency: 'USD',
            },
          }),
          { status: 200 }
        );

      const res = await verifyPaymentGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/verify-payment/${seeded.tx_ref}`),
          db,
          { tx_ref: seeded.tx_ref }
        )
      );
      assert.equal(res.status, 422);

      const dbRow = db.sqlite
        .prepare('SELECT status FROM payment_transactions WHERE tx_ref = ?')
        .get(seeded.tx_ref) as any;
      assert.equal(dbRow.status, 'PENDING');
    });

    // 10. Failed / cancelled verification
    await test('10. Handles failed and cancelled Chapa verification statuses accurately', async () => {
      const db = new PaymentTestSqliteD1Database();
      const txFail = await seedPendingTx(db, {
        type: 'DONATION',
        amount: 300,
        fullName: 'Fan One',
        phone: '0911111111',
      });
      const txCancel = await seedPendingTx(db, {
        type: 'DONATION',
        amount: 400,
        fullName: 'Fan Two',
        phone: '0922222222',
      });

      fetchHandler = async (input) => {
        const url = String(input);
        if (url.includes(txFail.tx_ref)) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { status: 'failed', tx_ref: txFail.tx_ref, amount: '300', currency: 'ETB' },
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            status: 'success',
            data: { status: 'cancelled', tx_ref: txCancel.tx_ref, amount: '400', currency: 'ETB' },
          }),
          { status: 200 }
        );
      };

      const resFail = await verifyPaymentGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/verify-payment/${txFail.tx_ref}`),
          db,
          { tx_ref: txFail.tx_ref }
        )
      );
      assert.equal(resFail.status, 200);
      const dataFail = (await resFail.json()) as any;
      assert.equal(dataFail.verified, false);
      assert.equal(dataFail.status, 'FAILED');

      const resCancel = await verifyPaymentGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/verify-payment/${txCancel.tx_ref}`),
          db,
          { tx_ref: txCancel.tx_ref }
        )
      );
      assert.equal(resCancel.status, 200);
      const dataCancel = (await resCancel.json()) as any;
      assert.equal(dataCancel.verified, false);
      assert.equal(dataCancel.status, 'CANCELLED');

      // Payment status endpoint reflects non-PII status cleanly
      const statusCancelRes = await paymentStatusGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/payment-status/${txCancel.tx_ref}`),
          db,
          { tx_ref: txCancel.tx_ref }
        )
      );
      assert.equal(statusCancelRes.status, 200);
      const statusCancel = (await statusCancelRes.json()) as any;
      assert.equal(statusCancel.status, 'CANCELLED');
      assert.equal(statusCancel.referenceNumber, null);
    });

    // 11. Repeated verification (idempotent)
    await test('11. Repeated verification & callbacks are idempotent without calling Chapa twice or creating duplicates', async () => {
      const db = new PaymentTestSqliteD1Database();
      const seeded = await seedPendingTx(db, {
        type: 'MEMBERSHIP',
        tier: 'SUPPORTER',
        fullName: 'Abebe Kebede',
        phone: '0911223344',
      });

      let chapaVerifyCalls = 0;
      fetchHandler = async () => {
        chapaVerifyCalls++;
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              status: 'success',
              tx_ref: seeded.tx_ref,
              amount: '200',
              currency: 'ETB',
              reference: 'AP8392019',
            },
          }),
          { status: 200 }
        );
      };

      const firstRes = await verifyPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/verify-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tx_ref: seeded.tx_ref, verify_token: seeded.verify_token }),
          }),
          db
        )
      );
      assert.equal(firstRes.status, 200);
      const firstData = (await firstRes.json()) as any;
      assert.equal(firstData.verified, true);
      assert.equal(firstData.alreadyVerified, false);
      assert.ok(firstData.referenceNumber);
      assert.equal(chapaVerifyCalls, 1);

      // Repeated POST callback & GET verification should NOT hit Chapa again and return identical referenceNumber
      const secondRes = await verifyPaymentCallbackPost(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/verify-payment/${seeded.tx_ref}`, {
            method: 'POST',
            headers: { 'X-Verify-Token': seeded.verify_token },
          }),
          db,
          { tx_ref: seeded.tx_ref }
        )
      );
      assert.equal(secondRes.status, 200);
      const secondData = (await secondRes.json()) as any;
      assert.equal(secondData.verified, true);
      assert.equal(secondData.alreadyVerified, true);
      assert.equal(secondData.referenceNumber, firstData.referenceNumber);
      assert.equal(chapaVerifyCalls, 1);
    });

    // 12. Concurrent verification
    await test('12. Concurrent verification performs atomic transition with single referenceNumber', async () => {
      const db = new PaymentTestSqliteD1Database();
      const seeded = await seedPendingTx(db, {
        type: 'DONATION',
        amount: 750,
        fullName: 'Concurrent Donor',
        phone: '0911998877',
      });

      const slowVerifyFetch: typeof fetch = async () => {
        await new Promise((r) => setTimeout(r, 15));
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              status: 'success',
              tx_ref: seeded.tx_ref,
              amount: '750',
              currency: 'ETB',
              reference: 'CONC1234',
            },
          }),
          { status: 200 }
        );
      };

      const reqA = new Request(`https://halaba-fc.pages.dev/api/verify-payment/${seeded.tx_ref}`, {
        headers: { 'X-Verify-Token': seeded.verify_token },
      });
      const reqB = new Request(`https://halaba-fc.pages.dev/api/verify-payment/${seeded.tx_ref}`, {
        headers: { 'X-Verify-Token': seeded.verify_token },
      });

      const [resA, resB] = await Promise.all([
        verifyChapaPayment(reqA, makeEnv(db), db, seeded.tx_ref, { fetcher: slowVerifyFetch }),
        verifyChapaPayment(reqB, makeEnv(db), db, seeded.tx_ref, { fetcher: slowVerifyFetch }),
      ]);

      assert.equal(resA.payload.verified, true);
      assert.equal(resB.payload.verified, true);
      assert.equal(resA.payload.referenceNumber, resB.payload.referenceNumber);
      // Strictly one writer wins the atomic conditional UPDATE; the other detects alreadyVerified=true
      const alreadyFlags = [resA.payload.alreadyVerified, resB.payload.alreadyVerified].sort();
      assert.deepEqual(alreadyFlags, [false, true]);
    });

    // 13. Unauthorized access to protected endpoints & PII masking
    await test('13. Enforces PII protection on verification/status endpoints and blocks unauthorized admin endpoints', async () => {
      const db = new PaymentTestSqliteD1Database({ withProductsTable: true });
      const seeded = await seedPendingTx(db, {
        type: 'MEMBERSHIP',
        tier: 'STANDARD',
        fullName: 'Secret Supporter',
        phone: '0911000011',
        email: 'private-fan@example.com',
      });

      fetchHandler = async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              status: 'success',
              tx_ref: seeded.tx_ref,
              amount: '500',
              currency: 'ETB',
            },
          }),
          { status: 200 }
        );

      // Unauthenticated / wrong verify_token caller gets only non-PII verification confirmation
      const unauthVerify = await verifyPaymentGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/verify-payment/${seeded.tx_ref}`, {
            headers: { 'X-Verify-Token': 'wrong-token-attempt' },
          }),
          db,
          { tx_ref: seeded.tx_ref }
        )
      );
      assert.equal(unauthVerify.status, 200);
      const unauthBody = (await unauthVerify.json()) as any;
      assert.equal(unauthBody.verified, true);
      assert.equal(unauthBody.member, undefined);
      assert.equal(JSON.stringify(unauthBody).includes('private-fan@example.com'), false);
      assert.equal(JSON.stringify(unauthBody).includes('0911000011'), false);

      // Status endpoint never leaks PII or verify_token_hash
      const statusRes = await paymentStatusGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/payment-status/${seeded.tx_ref}`),
          db,
          { tx_ref: seeded.tx_ref }
        )
      );
      assert.equal(statusRes.status, 200);
      const statusText = await statusRes.text();
      assert.equal(statusText.includes('private-fan@example.com'), false);
      assert.equal(statusText.includes('verify_token'), false);
      assert.equal(statusText.includes(TEST_CHAPA_SECRET), false);

      // Authorized club admin Bearer JWT receives full receipt details
      const adminVerify = await verifyPaymentGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/verify-payment/${seeded.tx_ref}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
          db,
          { tx_ref: seeded.tx_ref }
        )
      );
      assert.equal(adminVerify.status, 200);
      const adminVerifyBody = (await adminVerify.json()) as any;
      assert.equal(adminVerifyBody.member.email, 'private-fan@example.com');

      // Protected endpoints reject missing & non-admin tokens
      const unauthProducts = await productsPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: 'p1', name: { en: 'Hack' }, price: 1 }),
          }),
          db
        )
      );
      assert.equal(unauthProducts.status, 401);

      const nonAdminMatches = await matchesPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/matches', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${nonAdminToken}`,
            },
            body: JSON.stringify({ id: 'm1', date: '2026-12-10' }),
          }),
          db
        )
      );
      assert.equal(nonAdminMatches.status, 403);
    });

    // 14. Stage 2 Admin shop orders, donations, and membership ledgers + fulfillment
    await test('14. Stage 2 admin ledgers list durable shop orders, donations, memberships and enforce PAID->DELIVERED', async () => {
      const db = new PaymentTestSqliteD1Database({ withProductsTable: true });
      const now = new Date().toISOString();

      db.sqlite
        .prepare(
          `INSERT INTO products (id, name_json, description_json, price, image_url, available_sizes_json, category, in_stock, featured, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'home-jersey-26',
          JSON.stringify({ en: 'Home Jersey 26/27' }),
          JSON.stringify({ en: 'Official kit' }),
          1800,
          'https://halabacityfc.com/home.jpg',
          JSON.stringify(['M', 'L', 'XL']),
          'JERSEY',
          1,
          1,
          now,
          now
        );
      db.sqlite
        .prepare(
          `INSERT INTO products (id, name_json, description_json, price, image_url, available_sizes_json, category, in_stock, featured, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'away-jersey-26',
          JSON.stringify({ en: 'Away Jersey 26/27' }),
          JSON.stringify({ en: 'Official away kit' }),
          1800,
          'https://halabacityfc.com/away.jpg',
          JSON.stringify(['M', 'L', 'XL']),
          'JERSEY',
          1,
          0,
          now,
          now
        );

      // Seed PAID, PENDING, FAILED shop orders; PAID & CANCELLED donations; PAID membership
      const paidShop = await seedPendingTx(db, {
        type: 'SHOP_ORDER',
        fullName: 'Abebe Shop Buyer',
        phone: '0911122334',
        shopOrderDetails: {
          itemId: 'home-jersey-26',
          itemName: 'Home Jersey 26/27',
          size: 'L',
          quantity: 2,
          streetAddress: 'Stadium Rd 4',
          city: 'Halaba Kulito',
        },
      });
      const pendingShop = await seedPendingTx(db, {
        type: 'SHOP_ORDER',
        fullName: 'Pending Shop Buyer',
        phone: '0922233445',
        shopOrderDetails: {
          itemId: 'away-jersey-26',
          itemName: 'Away Jersey 26/27',
          size: 'M',
          quantity: 1,
        },
      });
      const failedShop = await seedPendingTx(db, {
        type: 'SHOP_ORDER',
        fullName: 'Failed Shop Buyer',
        phone: '0933344556',
        shopOrderDetails: {
          itemId: 'away-jersey-26',
          quantity: 1,
        },
      });
      const paidDonation = await seedPendingTx(db, {
        type: 'DONATION',
        amount: 1000,
        fullName: 'Generous Supporter',
        phone: '0944455667',
        donationDetails: { purpose: 'Youth Academy Equipment' },
      });
      const cancelledDonation = await seedPendingTx(db, {
        type: 'DONATION',
        amount: 250,
        fullName: 'Cancelled Donor',
        phone: '0955566778',
      });
      const paidMember = await seedPendingTx(db, {
        type: 'MEMBERSHIP',
        tier: 'PREMIUM',
        fullName: 'Premium Fan',
        phone: '0966677889',
      });

      db.sqlite
        .prepare(
          `UPDATE payment_transactions
           SET status = 'PAID', paid_amount = expected_amount, reference_number = ?, verified_at = ?, updated_at = ?
           WHERE tx_ref = ?`
        )
        .run('HCFC-ORD-1001', now, now, paidShop.tx_ref);
      db.sqlite
        .prepare(
          `UPDATE payment_transactions
           SET status = 'FAILED', failure_reason = 'declined', updated_at = ?
           WHERE tx_ref = ?`
        )
        .run(now, failedShop.tx_ref);
      db.sqlite
        .prepare(
          `UPDATE payment_transactions
           SET status = 'PAID', paid_amount = expected_amount, reference_number = ?, verified_at = ?, updated_at = ?
           WHERE tx_ref = ?`
        )
        .run('HCFC-DON-2001', now, now, paidDonation.tx_ref);
      db.sqlite
        .prepare(
          `UPDATE payment_transactions
           SET status = 'CANCELLED', updated_at = ?
           WHERE tx_ref = ?`
        )
        .run(now, cancelledDonation.tx_ref);
      db.sqlite
        .prepare(
          `UPDATE payment_transactions
           SET status = 'PAID', paid_amount = expected_amount, reference_number = ?, verified_at = ?, updated_at = ?
           WHERE tx_ref = ?`
        )
        .run('HCFC-2026-M3001', now, now, paidMember.tx_ref);

      const ordersRes = await shopOrdersGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/shop-orders', {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
          db
        )
      );
      assert.equal(ordersRes.status, 200);
      const ordersPayload = (await ordersRes.json()) as any;
      assert.equal(ordersPayload.count, 3);
      const paidOrdRow = ordersPayload.orders.find((o: any) => o.tx_ref === paidShop.tx_ref);
      const pendingOrdRow = ordersPayload.orders.find((o: any) => o.tx_ref === pendingShop.tx_ref);
      const failedOrdRow = ordersPayload.orders.find((o: any) => o.tx_ref === failedShop.tx_ref);
      assert.equal(paidOrdRow.status, 'PAID');
      assert.equal(paidOrdRow.quantity, 2);
      assert.equal(paidOrdRow.orderNumber, 'HCFC-ORD-1001');
      assert.equal(pendingOrdRow.status, 'PENDING');
      assert.equal(failedOrdRow.status, 'FAILED');

      // Cannot mark PENDING or FAILED shop orders as DELIVERED (409 Conflict)
      const pendingDeliverRes = await shopOrderPatch(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/shop-orders/${pendingOrdRow.id}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ status: 'DELIVERED' }),
          }),
          db,
          { id: pendingOrdRow.id }
        )
      );
      assert.equal(pendingDeliverRes.status, 409);

      const failedDeliverRes = await shopOrderPatch(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/shop-orders/${failedOrdRow.id}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ status: 'DELIVERED' }),
          }),
          db,
          { id: failedOrdRow.id }
        )
      );
      assert.equal(failedDeliverRes.status, 409);

      // PAID shop order transitions cleanly to DELIVERED
      const paidDeliverRes = await shopOrderPatch(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/shop-orders/${paidOrdRow.id}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ status: 'DELIVERED' }),
          }),
          db,
          { id: paidOrdRow.id }
        )
      );
      assert.equal(paidDeliverRes.status, 200);
      const paidDeliverBody = (await paidDeliverRes.json()) as any;
      assert.equal(paidDeliverBody.order.status, 'DELIVERED');

      // Donations ledger
      const donationsRes = await donationsGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/donations', {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
          db
        )
      );
      assert.equal(donationsRes.status, 200);
      const donationsBody = (await donationsRes.json()) as any;
      assert.equal(donationsBody.count, 2);
      assert.equal(
        donationsBody.donations.find((d: any) => d.tx_ref === paidDonation.tx_ref).status,
        'COMPLETED'
      );
      assert.equal(
        donationsBody.donations.find((d: any) => d.tx_ref === cancelledDonation.tx_ref).status,
        'CANCELLED'
      );

      // Membership payments ledger
      const memPayRes = await membershipPaymentsGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/membership-payments', {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
          db
        )
      );
      assert.equal(memPayRes.status, 200);
      const memPayBody = (await memPayRes.json()) as any;
      assert.equal(memPayBody.count, 1);
      assert.equal(memPayBody.payments[0].paymentStatus, 'PAID');
      assert.equal(memPayBody.payments[0].referenceNumber, 'HCFC-2026-M3001');
      assert.equal(memPayBody.payments[0].tier, 'PREMIUM');
    });

    // 15. Stage 2 admin ledger endpoints enforce RBAC & secret redaction
    await test('15. Stage 2 admin shop-orders, donations, and membership-payments block unauthenticated and non-admin callers', async () => {
      const db = new PaymentTestSqliteD1Database();

      for (const routeCall of [
        () =>
          shopOrdersGet(
            makeCtx(new Request('https://halaba-fc.pages.dev/api/shop-orders'), db)
          ),
        () =>
          donationsGet(
            makeCtx(new Request('https://halaba-fc.pages.dev/api/donations'), db)
          ),
        () =>
          membershipPaymentsGet(
            makeCtx(new Request('https://halaba-fc.pages.dev/api/membership-payments'), db)
          ),
        () =>
          shopOrderPatch(
            makeCtx(
              new Request('https://halaba-fc.pages.dev/api/shop-orders/ord_1', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: 'DELIVERED' }),
              }),
              db,
              { id: 'ord_1' }
            )
          ),
      ]) {
        const unauthRes = await routeCall();
        assert.equal(unauthRes.status, 401);
      }

      const nonAdminOrders = await shopOrdersGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/shop-orders', {
            headers: { Authorization: `Bearer ${nonAdminToken}` },
          }),
          db
        )
      );
      assert.equal(nonAdminOrders.status, 403);

      const nonAdminDonations = await donationsGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/donations', {
            headers: { Authorization: `Bearer ${nonAdminToken}` },
          }),
          db
        )
      );
      assert.equal(nonAdminDonations.status, 403);

      const nonAdminMemPayments = await membershipPaymentsGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/membership-payments', {
            headers: { Authorization: `Bearer ${nonAdminToken}` },
          }),
          db
        )
      );
      assert.equal(nonAdminMemPayments.status, 403);

      const nonAdminOrderPatch = await shopOrderPatch(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/shop-orders/ord_1', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${nonAdminToken}`,
            },
            body: JSON.stringify({ status: 'DELIVERED' }),
          }),
          db,
          { id: 'ord_1' }
        )
      );
      assert.equal(nonAdminOrderPatch.status, 403);
    });

    // 16. Automatic Donation Appreciation Certificate issued ONLY on verified PAID donations
    await test('16. Donation certificate issued automatically ONLY for verified PAID donations (never PENDING/FAILED/CANCELLED/SHOP/MEMBERSHIP)', async () => {
      const db = new PaymentTestSqliteD1Database({ withProductsTable: true });
      db.sqlite
        .prepare(
          `INSERT INTO products (id, name_json, description_json, price, image_url, available_sizes_json, category, in_stock, featured, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'item-home-jersey-26',
          JSON.stringify({ en: 'Halaba Home Jersey' }),
          JSON.stringify({ en: 'Official jersey' }),
          1499,
          '/images/halaba-crest-260.webp',
          JSON.stringify(['M', 'L']),
          'JERSEY',
          1,
          1,
          '2026-12-01T00:00:00Z',
          '2026-12-01T00:00:00Z'
        );
      let chapaResultStatus = 'success';
      let chapaAmount = 1500;

      fetchHandler = async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/transaction/initialize')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { checkout_url: 'https://checkout.chapa.co/checkout/payment/cert-test' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/transaction/verify/')) {
          const tx = url.split('/').pop();
          return new Response(
            JSON.stringify({
              status: chapaResultStatus === 'success' ? 'success' : 'failed',
              data: {
                status: chapaResultStatus,
                tx_ref: tx,
                amount: chapaAmount,
                currency: 'ETB',
                reference: `chapa-cert-${tx}`,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('Unhandled', { status: 404 });
      };

      const initDonation = async (fullName: string, amount: number, purpose: string) => {
        const res = await initPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'DONATION',
                amount,
                fullName,
                phone: '0911223344',
                email: 'private.donor@example.com',
                purpose,
              }),
            }),
            db
          )
        );
        assert.equal(res.status, 200);
        return (await res.json()) as any;
      };

      // A. PENDING donation has no certificate
      const pendingDon = await initDonation('Pending Donor', 750, 'Youth Academy');
      const certCountBefore = db.sqlite
        .prepare('SELECT COUNT(*) as cnt FROM donation_certificates WHERE tx_ref = ?')
        .get(pendingDon.tx_ref) as { cnt: number };
      assert.equal(certCountBefore.cnt, 0);

      // B. FAILED donation generates no certificate
      const failedDon = await initDonation('Failed Donor', 900, 'Stadium Improvement');
      chapaResultStatus = 'failed';
      chapaAmount = 900;
      const failedVerify = await verifyPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/verify-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tx_ref: failedDon.tx_ref,
              verify_token: failedDon.verify_token,
            }),
          }),
          db
        )
      );
      const failedPayload = (await failedVerify.json()) as any;
      assert.equal(failedPayload.status, 'FAILED');
      assert.equal(failedPayload.certificateId, undefined);

      // C. Verified PAID donation automatically generates one certificate
      const paidDon = await initDonation('Abebe Kebede', 1500, 'Youth Academy Support');
      chapaResultStatus = 'success';
      chapaAmount = 1500;
      const paidVerify = await verifyPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/verify-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tx_ref: paidDon.tx_ref,
              verify_token: paidDon.verify_token,
            }),
          }),
          db
        )
      );
      assert.equal(paidVerify.status, 200);
      const paidPayload = (await paidVerify.json()) as any;
      assert.equal(paidPayload.verified, true);
      assert.equal(paidPayload.status, 'PAID');
      assert.ok(CERTIFICATE_ID_REGEX.test(paidPayload.certificateId || ''));
      assert.equal(
        paidPayload.certificateUrl,
        `https://halabacitysc.com/verify-certificate?id=${encodeURIComponent(paidPayload.certificateId)}`
      );
      assert.equal(paidPayload.donation.certificateId, paidPayload.certificateId);
      assert.equal(paidPayload.donation.certificateUrl, paidPayload.certificateUrl);

      // Admin ledger includes issued certificateId
      const adminDonRes = await donationsGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/donations', {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
          db
        )
      );
      const adminDonBody = (await adminDonRes.json()) as any;
      const loggedPaidDon = adminDonBody.donations.find((d: any) => d.tx_ref === paidDon.tx_ref);
      assert.equal(loggedPaidDon.certificateId, paidPayload.certificateId);

      // D. SHOP_ORDER and MEMBERSHIP never issue donation certificates
      const paidShop = await (
        await initPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'SHOP_ORDER',
                itemId: 'item-home-jersey-26',
                quantity: 1,
                size: 'L',
                fullName: 'Shop Fan',
                phone: '0911223344',
              }),
            }),
            db
          )
        )
      ).json() as any;
      chapaAmount = 1499;
      const verifyShopRes = await (
        await verifyPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tx_ref: paidShop.tx_ref,
                verify_token: paidShop.verify_token,
              }),
            }),
            db
          )
        )
      ).json() as any;
      assert.equal(verifyShopRes.verified, true);
      assert.equal(verifyShopRes.certificateId, undefined);

      const paidMembership = await (
        await initPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'MEMBERSHIP',
                tier: 'STANDARD',
                fullName: 'Member Fan',
                phone: '0911223344',
              }),
            }),
            db
          )
        )
      ).json() as any;
      chapaAmount = 500;
      const verifyMembershipRes = await (
        await verifyPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tx_ref: paidMembership.tx_ref,
                verify_token: paidMembership.verify_token,
              }),
            }),
            db
          )
        )
      ).json() as any;
      assert.equal(verifyMembershipRes.verified, true);
      assert.equal(verifyMembershipRes.certificateId, undefined);

      const totalCerts = db.sqlite
        .prepare('SELECT COUNT(*) as cnt FROM donation_certificates')
        .get() as { cnt: number };
      assert.equal(totalCerts.cnt, 1);
    });

    // 17. Strictly one certificate per verified donation under repeated & concurrent callbacks
    await test('17. Repeated verification & concurrent calls generate strictly one Donation Certificate', async () => {
      const db = new PaymentTestSqliteD1Database();
      let chapaCalls = 0;

      fetchHandler = async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/transaction/initialize')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { checkout_url: 'https://checkout.chapa.co/checkout/payment/idem-cert' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/transaction/verify/')) {
          chapaCalls++;
          const tx = url.split('/').pop();
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                status: 'success',
                tx_ref: tx,
                amount: 2500,
                currency: 'ETB',
                reference: `chapa-idem-${tx}`,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('Unhandled', { status: 404 });
      };

      const initRes = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'DONATION',
              amount: 2500,
              fullName: 'Selamawit Tesfaye',
              phone: '0922334455',
              purpose: 'First Team Support',
            }),
          }),
          db
        )
      );
      const initPayload = (await initRes.json()) as any;

      const results = await Promise.all([
        verifyPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tx_ref: initPayload.tx_ref,
                verify_token: initPayload.verify_token,
              }),
            }),
            db
          )
        ),
        verifyPaymentCallbackPost(
          makeCtx(
            new Request(`https://halaba-fc.pages.dev/api/verify-payment/${initPayload.tx_ref}`, {
              method: 'POST',
            }),
            db,
            { tx_ref: initPayload.tx_ref }
          )
        ),
        verifyPaymentGet(
          makeCtx(
            new Request(`https://halaba-fc.pages.dev/api/verify-payment/${initPayload.tx_ref}`),
            db,
            { tx_ref: initPayload.tx_ref }
          )
        ),
      ]);

      const payloads = await Promise.all(results.map((r) => r.json() as Promise<any>));
      const certIds = new Set(payloads.map((p) => p.certificateId).filter(Boolean));
      assert.equal(certIds.size, 1);
      const singleCertId = Array.from(certIds)[0];

      // Also verify direct helper idempotency
      const txRow = db.sqlite
        .prepare('SELECT * FROM payment_transactions WHERE tx_ref = ?')
        .get(initPayload.tx_ref) as any;
      const ensuredAgain = await ensureDonationCertificateForRow(db, txRow);
      assert.equal(ensuredAgain?.certificate_id, singleCertId);

      const certRows = db.sqlite
        .prepare('SELECT COUNT(*) as cnt FROM donation_certificates WHERE tx_ref = ?')
        .get(initPayload.tx_ref) as { cnt: number };
      assert.equal(certRows.cnt, 1);
      assert.ok(chapaCalls >= 1);
    });

    // 18. Public QR verification endpoint validates real certificates, rejects fakes, and leaks ZERO PII
    await test('18. Public QR verification endpoint validates genuine certificates, rejects invalid/unpaid IDs, and hides all donor PII & secrets', async () => {
      const db = new PaymentTestSqliteD1Database();
      fetchHandler = async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/transaction/initialize')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { checkout_url: 'https://checkout.chapa.co/checkout/payment/qr-verify' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/transaction/verify/')) {
          const tx = url.split('/').pop();
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                status: 'success',
                tx_ref: tx,
                amount: 1000,
                currency: 'ETB',
                reference: `chapa-qr-${tx}`,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('Unhandled', { status: 404 });
      };

      const initRes = await initPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/initialize-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'DONATION',
              amount: 1000,
              fullName: 'SecretDonor Name',
              phone: '0988776655',
              email: 'secret.donor@halaba.test',
              purpose: 'Stadium & Fan Facility Improvement',
            }),
          }),
          db
        )
      );
      const initPayload = (await initRes.json()) as any;
      const verifyPayload = (await (
        await verifyPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tx_ref: initPayload.tx_ref,
                verify_token: initPayload.verify_token,
              }),
            }),
            db
          )
        )
      ).json()) as any;

      const certId = verifyPayload.certificateId as string;
      const certRes = await donationCertificateGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/donation-certificate/${certId}`),
          db,
          { certificate_id: certId }
        )
      );
      assert.equal(certRes.status, 200);
      const certRaw = await certRes.text();
      const certJson = JSON.parse(certRaw);
      assert.equal(certJson.valid, true);
      assert.equal(certJson.certificateId, certId);
      assert.equal(certJson.amount, 1000);
      assert.equal(certJson.currency, 'ETB');
      assert.equal(certJson.purpose, 'Stadium & Fan Facility Improvement');
      assert.ok(typeof certJson.donationDate === 'string' && certJson.donationDate.length > 0);

      // Must NEVER leak donor name, phone, email, tx_ref, verify_token, or secrets
      assert.ok(!certRaw.includes('0988776655'));
      assert.ok(!certRaw.includes('secret.donor@halaba.test'));
      assert.ok(!certRaw.includes('SecretDonor'));
      assert.ok(!certRaw.includes(initPayload.tx_ref));
      assert.ok(!certRaw.includes(initPayload.verify_token));
      assert.ok(!certRaw.includes(TEST_CHAPA_SECRET));

      // Reject invalid format (400)
      const badFormatRes = await donationCertificateGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/donation-certificate/INVALID-ID'),
          db,
          { certificate_id: 'INVALID-ID' }
        )
      );
      assert.equal(badFormatRes.status, 400);

      // Reject non-existent certificate ID (404)
      const missingRes = await donationCertificateGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/donation-certificate/HCFC-CERT-DEADBEEF0001'),
          db,
          { certificate_id: 'HCFC-CERT-DEADBEEF0001' }
        )
      );
      assert.equal(missingRes.status, 404);

      // Reject forged certificate row joined to an UNPAID transaction
      db.sqlite
        .prepare(
          `UPDATE payment_transactions SET status = 'PENDING' WHERE tx_ref = ?`
        )
        .run(initPayload.tx_ref);
      const unpaidCertRes = await donationCertificateGet(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/donation-certificate/${certId}`),
          db,
          { certificate_id: certId }
        )
      );
      assert.equal(unpaidCertRes.status, 404);
    });

    // 19. JPEG image export and QR verification dependencies are available for Thank-You Card rendering
    await test('19. html-to-image toJpeg and qrcode.react QRCodeSVG exports are available', async () => {
      const { toJpeg } = await import('html-to-image');
      const qrMod = await import('qrcode.react');
      assert.equal(typeof toJpeg, 'function');
      assert.ok(Boolean(qrMod.QRCodeSVG));
    });

    // 20. Sales Portal credentials, strict RBAC isolation, and positive pricing (> 0)
    await test('20. Sales portal login enforces strict Shop-only RBAC, blocks admin endpoints with 403, and allows >0 ETB pricing', async () => {
      const db = new PaymentTestSqliteD1Database({ withProductsTable: true });

      // Non-admin & unauthenticated callers cannot configure sales account
      const unauthAccountGet = await salesAccountGet(
        makeCtx(new Request('https://halaba-fc.pages.dev/api/sales/account'), db)
      );
      assert.equal(unauthAccountGet.status, 401);

      const nonAdminAccountPut = await salesAccountPut(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/account', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${nonAdminToken}`,
            },
            body: JSON.stringify({
              username: 'sales@halabacitysc.com',
              password: 'SalesPass2026!',
            }),
          }),
          db
        )
      );
      assert.equal(nonAdminAccountPut.status, 403);

      // Admin creates sales credentials
      const createAccountRes = await salesAccountPut(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/account', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({
              username: 'sales@halabacitysc.com',
              displayName: 'Berberewochu Sales Desk',
              password: 'SalesPass2026!',
              isActive: true,
            }),
          }),
          db
        )
      );
      assert.equal(createAccountRes.status, 200);
      const createdAccountJson = (await createAccountRes.json()) as any;
      assert.equal(createdAccountJson.account.username, 'sales@halabacitysc.com');

      // Wrong password rejected with 401
      const wrongLoginRes = await salesLoginPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: 'sales@halabacitysc.com',
              password: 'WrongPassword123',
            }),
          }),
          db
        )
      );
      assert.equal(wrongLoginRes.status, 401);

      // Valid sales login issues halaba_sales_ token
      const loginRes = await salesLoginPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: 'sales@halabacitysc.com',
              password: 'SalesPass2026!',
            }),
          }),
          db
        )
      );
      assert.equal(loginRes.status, 200);
      const loginJson = (await loginRes.json()) as any;
      const salesToken = loginJson.token as string;
      assert.ok(salesToken.startsWith('halaba_sales_'));
      assert.equal(loginJson.account.role, 'SALES');

      // /api/sales/auth/me validates active sales token
      const meRes = await salesMeGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/auth/me', {
            headers: { Authorization: `Bearer ${salesToken}` },
          }),
          db
        )
      );
      assert.equal(meRes.status, 200);
      const meJson = (await meRes.json()) as any;
      assert.equal(meJson.authenticated, true);
      assert.equal(meJson.account.username, 'sales@halabacitysc.com');

      // Sales token CAN publish, update price (> 0 ETB, rejects 0 ETB), and delete products
      const zeroPriceRes = await productsPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/products', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${salesToken}`,
            },
            body: JSON.stringify({
              name: { en: 'Free Promo Item' },
              price: 0,
            }),
          }),
          db
        )
      );
      assert.equal(zeroPriceRes.status, 400);

      const smallPriceRes = await productsPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/products', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${salesToken}`,
            },
            body: JSON.stringify({
              id: 'sales-wristband',
              name: { en: 'Club Wristband' },
              price: 12.5,
            }),
          }),
          db
        )
      );
      assert.equal(smallPriceRes.status, 201);
      const createdProd = (await smallPriceRes.json()) as any;
      assert.equal(createdProd.product.price, 12.5);

      const editProdRes = await productPut(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/products/sales-wristband', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${salesToken}`,
            },
            body: JSON.stringify({
              name: { en: 'Club Wristband Limited' },
              price: 1,
              inStock: false,
            }),
          }),
          db,
          { id: 'sales-wristband' }
        )
      );
      assert.equal(editProdRes.status, 200);
      assert.equal(((await editProdRes.json()) as any).product.price, 1);

      // Sales token receives HTTP 403 on ALL non-shop Admin routes
      const salesDonationsRes = await donationsGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/donations', {
            headers: { Authorization: `Bearer ${salesToken}` },
          }),
          db
        )
      );
      assert.equal(salesDonationsRes.status, 403);

      const salesMembershipRes = await membershipPaymentsGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/membership-payments', {
            headers: { Authorization: `Bearer ${salesToken}` },
          }),
          db
        )
      );
      assert.equal(salesMembershipRes.status, 403);

      const salesMatchesRes = await matchesPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/matches', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${salesToken}`,
            },
            body: JSON.stringify({ id: 'm-hack', date: '2026-12-20' }),
          }),
          db
        )
      );
      assert.equal(salesMatchesRes.status, 403);

      const salesManageSelfRes = await salesAccountPut(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/account', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${salesToken}`,
            },
            body: JSON.stringify({ username: 'escalated', password: 'Password123!' }),
          }),
          db
        )
      );
      assert.equal(salesManageSelfRes.status, 403);

      // Logout revokes token cleanly
      const delProdRes = await productDelete(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/products/sales-wristband', {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${salesToken}` },
          }),
          db,
          { id: 'sales-wristband' }
        )
      );
      assert.equal(delProdRes.status, 200);

      const logoutRes = await salesLogoutPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/auth/logout', {
            method: 'POST',
            headers: { Authorization: `Bearer ${salesToken}` },
          }),
          db
        )
      );
      assert.equal(logoutRes.status, 200);

      const postLogoutOrders = await shopOrdersGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/shop-orders', {
            headers: { Authorization: `Bearer ${salesToken}` },
          }),
          db
        )
      );
      assert.equal(postLogoutOrders.status, 401);

      // Admin can also delete the test account cleanly
      const deleteAccRes = await salesAccountDelete(
        makeCtx(
          new Request(
            `https://halaba-fc.pages.dev/api/sales/account?id=${encodeURIComponent(createdAccountJson.account.id)}`,
            {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${adminToken}` },
            }
          ),
          db
        )
      );
      assert.equal(deleteAccRes.status, 200);
    });

    // 21. Paid shop order alerts trigger ONLY after Chapa payment verification & acknowledge cleanly
    await test('21. Paid shop order notifications omit PENDING orders, alert immediately on Chapa verification, and acknowledge', async () => {
      const db = new PaymentTestSqliteD1Database({ withProductsTable: true });
      const now = new Date().toISOString();
      db.sqlite
        .prepare(
          `INSERT INTO products (id, name_json, description_json, price, image_url, available_sizes_json, category, in_stock, featured, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'sales-alert-jersey',
          JSON.stringify({ en: 'Halaba Sales Alert Jersey' }),
          JSON.stringify({ en: 'Test jersey' }),
          1500,
          '/images/halaba_home_jersey_2026.webp',
          JSON.stringify(['M', 'L']),
          'JERSEY',
          1,
          1,
          now,
          now
        );

      await salesAccountPut(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/account', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({
              username: 'seller-notify',
              password: 'NotifyUser2026!',
            }),
          }),
          db
        )
      );

      const loginJson = (await (
        await salesLoginPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/sales/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                username: 'seller-notify',
                password: 'NotifyUser2026!',
              }),
            }),
            db
          )
        )
      ).json()) as any;
      const salesToken = loginJson.token as string;

      // Seed a PENDING order (must NOT trigger a paid order alert yet)
      const pendingShop = await seedPendingTx(db, {
        type: 'SHOP_ORDER',
        fullName: 'Abebe Buyer',
        phone: '0911223344',
        shopOrderDetails: {
          itemId: 'sales-alert-jersey',
          itemName: 'Halaba Sales Alert Jersey',
          size: 'L',
          quantity: 1,
          streetAddress: 'Piassa 12',
          city: 'Halaba Kulito',
        },
      });

      const emptyNotifRes = await salesNotificationsGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/notifications', {
            headers: { Authorization: `Bearer ${salesToken}` },
          }),
          db
        )
      );
      assert.equal(emptyNotifRes.status, 200);
      const emptyNotifJson = (await emptyNotifRes.json()) as any;
      assert.equal(emptyNotifJson.unreadCount, 0);
      assert.equal(emptyNotifJson.notifications.length, 0);

      // Verify payment via Chapa -> order becomes PAID
      fetchHandler = async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              status: 'success',
              tx_ref: pendingShop.tx_ref,
              amount: '1500',
              currency: 'ETB',
              reference: 'CHAPA-SHOP-NOTIFY-1',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );

      const verifyRes = await verifyPaymentPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/verify-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tx_ref: pendingShop.tx_ref,
              verify_token: pendingShop.verify_token,
            }),
          }),
          db
        )
      );
      assert.equal(verifyRes.status, 200);

      // Notifications endpoint immediately shows 1 unread paid order alert
      const paidNotifRes = await salesNotificationsGet(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/notifications', {
            headers: { Authorization: `Bearer ${salesToken}` },
          }),
          db
        )
      );
      assert.equal(paidNotifRes.status, 200);
      const paidNotifJson = (await paidNotifRes.json()) as any;
      assert.equal(paidNotifJson.unreadCount, 1);
      assert.equal(paidNotifJson.notifications.length, 1);
      const alertItem = paidNotifJson.notifications[0];
      assert.equal(alertItem.fullName, 'Abebe Buyer');
      assert.equal(alertItem.amount, 1500);
      assert.equal(alertItem.isRead, false);

      // Acknowledge alert -> unreadCount drops to 0 and Sales marks order as DELIVERED
      const ackRes = await salesNotificationsAckPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/notifications/ack', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${salesToken}`,
            },
            body: JSON.stringify({ orderId: alertItem.id }),
          }),
          db
        )
      );
      assert.equal(ackRes.status, 200);

      const afterAckJson = (await (
        await salesNotificationsGet(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/sales/notifications', {
              headers: { Authorization: `Bearer ${salesToken}` },
            }),
            db
          )
        )
      ).json()) as any;
      assert.equal(afterAckJson.unreadCount, 0);
      assert.equal(afterAckJson.notifications[0].isRead, true);

      const deliverRes = await shopOrderPatch(
        makeCtx(
          new Request(`https://halaba-fc.pages.dev/api/shop-orders/${alertItem.id}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${salesToken}`,
            },
            body: JSON.stringify({ status: 'DELIVERED' }),
          }),
          db,
          { id: alertItem.id }
        )
      );
      assert.equal(deliverRes.status, 200);
      assert.equal(((await deliverRes.json()) as any).order.status, 'DELIVERED');
    });

    // 22. Admin Clear Test Data endpoint wipes memberships/orders/donations & preserves products/sales logins
    await test('22. Admin clear-records clears test memberships, shop orders, donations & certificates while keeping catalog and sales logins', async () => {
      const db = new PaymentTestSqliteD1Database({ withProductsTable: true });
      const now = new Date().toISOString();

      db.sqlite
        .prepare(
          `INSERT INTO products (id, name_json, description_json, price, image_url, available_sizes_json, category, in_stock, featured, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'clear-preserve-jersey',
          JSON.stringify({ en: 'Preserve Jersey' }),
          JSON.stringify({ en: 'Should remain after clear' }),
          1200,
          'https://halabacityfc.com/preserve.jpg',
          JSON.stringify(['M', 'L']),
          'JERSEY',
          1,
          1,
          now,
          now
        );

      await salesAccountPut(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/account', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({
              username: 'clear-preserve-seller',
              displayName: 'Preserve Seller',
              password: 'PreserveSeller2026!',
              isActive: true,
            }),
          }),
          db
        )
      );

      const salesToken = (
        (await (
          await salesLoginPost(
            makeCtx(
              new Request('https://halaba-fc.pages.dev/api/sales/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  username: 'clear-preserve-seller',
                  password: 'PreserveSeller2026!',
                }),
              }),
              db
            )
          )
        ).json()) as any
      ).token as string;

      const memTx = await seedPendingTx(db, {
        type: 'MEMBERSHIP',
        tier: 'STANDARD',
        fullName: 'Test Member',
        phone: '0911111111',
      });
      const shopTx = await seedPendingTx(db, {
        type: 'SHOP_ORDER',
        fullName: 'Test Buyer',
        phone: '0922222222',
        shopOrderDetails: {
          itemId: 'clear-preserve-jersey',
          itemName: 'Preserve Jersey',
          size: 'M',
          quantity: 1,
          streetAddress: 'Test St',
          city: 'Halaba Kulito',
        },
      });
      const donTx = await seedPendingTx(db, {
        type: 'DONATION',
        amount: 500,
        fullName: 'Test Donor',
        phone: '0933333333',
      });

      fetchHandler = async (input) => {
        const url = String(input);
        const txRef = url.split('/').pop() || '';
        const amt = txRef === shopTx.tx_ref ? '1200' : '500';
        return new Response(
          JSON.stringify({
            status: 'success',
            data: { status: 'success', tx_ref: txRef, amount: amt, currency: 'ETB' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      for (const tx of [memTx, shopTx, donTx]) {
        const vr = await verifyPaymentPost(
          makeCtx(
            new Request('https://halaba-fc.pages.dev/api/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ tx_ref: tx.tx_ref, verify_token: tx.verify_token }),
            }),
            db
          )
        );
        assert.equal(vr.status, 200);
      }

      // Verify donation certificate row was created automatically by verification and prepare sales ack
      const certCountBefore = db.sqlite.prepare('SELECT COUNT(*) AS c FROM donation_certificates').get() as any;
      assert.equal(certCountBefore.c, 1);

      const shopRow = db.sqlite
        .prepare(`SELECT id FROM payment_transactions WHERE tx_ref = ?`)
        .get(shopTx.tx_ref) as any;
      await salesNotificationsAckPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/sales/notifications/ack', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${salesToken}`,
            },
            body: JSON.stringify({ orderId: shopRow.id }),
          }),
          db
        )
      );

      // RBAC checks: unauthenticated -> 401, non-admin -> 403, sales portal token -> 403
      const unauthRes = await adminClearRecordsPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/admin/clear-records', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ memberships: true, shopOrders: true, donations: true }),
          }),
          db
        )
      );
      assert.equal(unauthRes.status, 401);

      const nonAdminRes = await adminClearRecordsPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/admin/clear-records', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${nonAdminToken}`,
            },
            body: JSON.stringify({ memberships: true, shopOrders: true, donations: true }),
          }),
          db
        )
      );
      assert.equal(nonAdminRes.status, 403);

      const salesForbiddenRes = await adminClearRecordsPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/admin/clear-records', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${salesToken}`,
            },
            body: JSON.stringify({ memberships: true, shopOrders: true, donations: true }),
          }),
          db
        )
      );
      assert.equal(salesForbiddenRes.status, 403);

      // Admin clears all 3 test record sets
      const clearRes = await adminClearRecordsPost(
        makeCtx(
          new Request('https://halaba-fc.pages.dev/api/admin/clear-records', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ memberships: true, shopOrders: true, donations: true }),
          }),
          db
        )
      );
      assert.equal(clearRes.status, 200);
      const clearJson = (await clearRes.json()) as any;
      assert.equal(clearJson.success, true);
      assert.equal(clearJson.deletedTransactions, 3);
      assert.equal(clearJson.deletedCertificates, 1);
      assert.equal(clearJson.deletedNotificationAcks, 1);

      const remainingTx = db.sqlite.prepare('SELECT COUNT(*) AS c FROM payment_transactions').get() as any;
      const remainingCerts = db.sqlite.prepare('SELECT COUNT(*) AS c FROM donation_certificates').get() as any;
      const remainingAcks = db.sqlite.prepare('SELECT COUNT(*) AS c FROM sales_notification_acks').get() as any;
      const remainingProducts = db.sqlite.prepare('SELECT COUNT(*) AS c FROM products').get() as any;
      const remainingSales = db.sqlite.prepare('SELECT COUNT(*) AS c FROM sales_accounts').get() as any;

      assert.equal(remainingTx.c, 0);
      assert.equal(remainingCerts.c, 0);
      assert.equal(remainingAcks.c, 0);
      assert.equal(remainingProducts.c, 1);
      assert.equal(remainingSales.c, 1);
    });

    console.log('\n-----------------------------------------------------------------');
    console.log(`PAYMENT BACKEND VERIFICATION SUMMARY: ${passed} / ${total} checks PASSED.`);
    console.log('-----------------------------------------------------------------\n');
  } finally {
    globalThis.fetch = originalFetch;
    clearRateLimitBuckets();
    clearSchemaCache();
  }
}

runTests().catch((err) => {
  console.error('\x1b[31m[PAYMENT VERIFICATION FAILURE]\x1b[0m', err);
  process.exit(1);
});
