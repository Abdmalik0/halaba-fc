# Security Policy — HALABA City FC

This document defines the vulnerability reporting procedure, security controls, and production audit expectations for the **HALABA City FC** web, edge API, database, payment, and Android codebase.

---

## 1. Reporting a Vulnerability

If you discover a security vulnerability in the HALABA City FC web portal, Cloudflare Pages APIs, Firestore rules, Chapa payment flows, or Android application, please report it privately and responsibly rather than opening a public issue or sharing proof-of-concept exploits publicly.

- **Primary Club Contact:** `info@halabacitysc.com`
- **Administrative Contact:** `halabacityfc@gmail.com`

*(Note: Verify externally managed inbox forwarding/security triage assignments before public release if a dedicated `security@` mailbox is provisioned later.)*

Please include in your report:
1. A clear description of the affected endpoint, route, component, or Android build surface.
2. Reproduction steps or minimal sanitized request/response details.
3. Assessment of potential impact (e.g., unauthorized admin access, PII exposure, payment amount bypass).
4. Do **not** run destructive tests against production databases, live Chapa payments, or supporter accounts.

---

## 2. Responsible Disclosure Expectations

- Reporters are expected to act in good faith, avoid accessing or modifying third-party supporter data, and allow reasonable remediation time before any public disclosure.
- Maintainers should acknowledge reports promptly, validate the issue against both **Cloudflare Pages Functions** (`functions/`, `cf-lib/`) and **Express** (`server.ts`), deploy fixes without weakening security boundaries, and rotate any potentially exposed credentials immediately.

---

## 3. Secret Management Practices

- **Environment Isolation:**
  - Server secrets (`CHAPA_SECRET_KEY`, `SALES_LOGIN_PASSWORD`, `GITHUB_TOKEN`, `CLOUDFLARE_API_TOKEN`, `FIREBASE_SERVICE_ACCOUNT_JSON`, and Android keystore credentials) MUST be stored strictly in Cloudflare Pages Environment Variables/Secrets, GitHub Actions Secrets, or excluded local `.env` files — **never** in source code or `.env.example`.
  - Only non-secret public configuration values belong under the `VITE_` prefix (Vite embeds `VITE_*` variables into client bundles).
- **Android Keystores & Mobile Configs:**
  - Release signing keystores (`.jks`, `.keystore`, `.p12`) and `google-services.json` must NEVER be committed to Git. `.github/workflows/android.yml` decodes `ANDROID_KEYSTORE_BASE64` into `/tmp/halaba-release.jks` during CI execution and deletes it in an `if: always()` cleanup step.
- **No Raw Token Storage in Databases:**
  - Payment receipt verification tokens are stored in D1 as SHA-256 hex digests (`verify_token_hash`), never plaintext.
  - Sales manager session bearer tokens (`halaba_sales_*`) are stored in D1 `sales_sessions` as SHA-256 hashes (`token_hash`), and `sales_accounts.password_hash` uses PBKDF2-SHA256 with 100,000 iterations and a 16-byte random salt.

---

## 4. Authentication and Authorization Requirements

### Strict Isolation Between Admin and Sales Roles
- **Club Administrators (`/admin`):**
  - Authenticate via Firebase Authentication (Email/Password).
  - Verified server-side (`cf-lib/firebaseAuth.ts`, `server.ts`) using WebCrypto RS256 signature verification against Google's JWKS keys, validating `aud`, `iss`, `exp`, `iat`, `auth_time`, `sub`, and rejecting anonymous sign-in tokens.
  - Requires `claims.admin === true`, `claims.role === 'admin'`, `/admins/{uid}` presence (Firestore rules), or membership in the authorized admin email allowlist (`ADMIN_EMAILS` / verified club defaults).
  - Client-side `AdminPage.tsx` adds a `sessionStorage` progressive login lockout guard.
- **Shop Sales Managers (`/sales`):**
  - Authenticate via `POST /api/sales/auth/login` against D1 `sales_accounts` (or `SALES_LOGIN_EMAIL`/`SALES_LOGIN_PASSWORD` env fallback) or via Firebase with `role === 'sales'` / `SALES_EMAILS`.
  - Issued a CSPRNG bearer token (`halaba_sales_*`) with a 12-hour TTL, stored **in JS memory only** (`src/utils/salesApi.ts`) — never persisted in `localStorage` or `sessionStorage`.
  - `requireAdminAuth()` explicitly rejects `halaba_sales_` tokens with HTTP `403`, preventing privilege escalation into club donations, memberships, CMS mutations, record clearing, or sales-account administration.

### CORS, HTTP Headers & Rate Limiting
- **CORS (`cf-lib/d1.ts`, `server.ts`):** Authenticated endpoints restrict `Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials: true` + `Vary: Origin` strictly to production club/Capacitor origins (`PRODUCTION_ALLOWED_ORIGIN_PATTERNS` + `ALLOWED_ORIGINS`), while `localhost`/`127.0.0.1`/`*.run.app` preview patterns are permitted only in non-production environments or when `ALLOW_DEV_ORIGINS=true`.
- **Headers (`public/_headers`):** Configures HSTS, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, Content Security Policy (`Content-Security-Policy`), and `X-Robots-Tag: noindex, nofollow` + `Cache-Control: no-store` on `/admin` and `/sales`.
- **Rate Limiting (`cf-lib/rateLimit.ts`):** Isolate-level sliding-window throttling protects login, payment initialization/verification, donation certificate verification, admin clear-records, and public proxy endpoints.
- **SSRF Control (`/api/club-badge`):** Validates badge filenames against `^[A-Za-z0-9_-]{1,120}\.(?:png|jpe?g|webp)$` before fetching from TheSportsDB media host.

---

## 5. Payment Verification Requirements

All production Chapa transactions MUST follow `cf-lib/payments.ts`:
1. **Server-Authoritative Pricing:** Membership tier prices (`200`, `500`, `1000` ETB) and shop merchandise unit prices (read from D1 or Firestore `/products/{id}`) MUST be resolved server-side. Client-supplied totals are ignored or validated against bounds (`DONATION`: `1..1,000,000` ETB; `SHOP_ORDER`: quantity `1..20`).
2. **Pre-Initialization Ledger Row:** `POST /api/initialize-payment` creates an unpredictable CSPRNG `tx_ref` and stores a `PENDING` row in D1 `payment_transactions` before contacting Chapa, and validates that returned checkout URLs are `https://checkout.chapa.co` or `https://*.chapa.co`.
3. **Server-to-Server Verification Only:** Finalization (`GET/POST /api/verify-payment`) MUST query `https://api.chapa.co/v1/transaction/verify/:tx_ref` using server-side `CHAPA_SECRET_KEY`, confirm `tx_ref` equality, `currency === 'ETB'`, and `paidAmount >= expectedAmount`, and atomically transition `PENDING`/`FAILED` -> `PAID`.
4. **No Sandbox Shortcuts in Production:** Both Cloudflare Pages Functions (`functions/`) and Express (`server.ts` under `NODE_ENV=production`) return `503` if `CHAPA_SECRET_KEY` is missing; `POST /api/complete-sandbox-payment` and client-side sandbox key/simulation controls in `ChapaPaymentModal.tsx` and `src/utils/chapa.ts` operate strictly in non-production dev environments.
5. **PII-Gated Receipts & Certificates:** Full payer phone/email/receipt details require either the transaction's matching `verify_token` or a verified Admin Firebase token. Public `/api/donation-certificate/:certificate_id` endpoints return only sanitized appreciation certificate details.

---

## 6. Database Protection Principles

- **Cloudflare D1:**
  - All queries MUST use parameterized prepared statements (`.prepare(...).bind(...)`).
  - Migrations MUST remain non-destructive (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`). Never run `migrations/0005_clear_test_orders_donations_memberships.sql` against live production records indiscriminately.
- **Cloud Firestore (`firestore.rules`):**
  - Default rule `match /{document=**} { allow read, write: if false; }` denies everything unspecified.
  - Public write access is constrained strictly to `create` on `memberships`, `shopOrders`, `orders`, and `donations` with `status == 'PENDING'`, positive `amount` / valid required strings, and non-`PAID` `paymentStatus`. Updates and deletes require `isAdmin()`.
  - `/admins/{userId}` disallows all client writes (`allow write: if false;`).

---

## 7. Production Security Review Expectations

Before tagging a major release, onboarding live payments, or submitting an Android build to Google Play, reviewers must verify the following runtime/external items (which cannot be proven from static source files alone):

1. **Chapa Live Mode:** Confirm `CHAPA_SECRET_KEY` in Cloudflare Pages production environment is a live key (`CHASECK-...`, not `CHASECK_TEST-...`) and that `VITE_CHAPA_PUBLIC_KEY` (if using `ChapaPaymentModal`) is configured cleanly for production builds.
2. **Firebase Admin Custom Claims vs Fallback Allowlists:** Audit Firebase Auth users in project `halabafc` via `scripts/set-admin-claims.js` and verify `firestore.rules` currently deployed in Firebase Console matches `firestore.rules` in this repo (keeping `/clubInfo` and `/club` aligned and auditing whether email allowlists should remain alongside custom claims).
3. **Android Persistent Keystore Secrets:** Confirm `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` are set in GitHub Repository Secrets (release builds fail cleanly without them rather than using ephemeral certificates).
4. **D1 & Token Hygiene:** Verify `PUBLIC_BASE_URL` matches `https://halabacitysc.com`, rotate `SALES_LOGIN_PASSWORD` / D1 `sales_accounts` passwords periodically via `/admin`, and confirm automated checks pass cleanly:
   - `npm run lint`
   - `npm run build`
   - `npx tsx scripts/verify-hardening.ts`
   - `npx tsx scripts/verify-payments.ts`
   - `node scripts/verify-security.js`
