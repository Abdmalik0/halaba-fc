# AGENTS.md — AI Coding Agent Rules for HALABA City FC

This document defines mandatory engineering, security, architectural, and verification rules for every AI coding agent (Google AI Studio, Claude, Codex, Copilot, or other assistants) working on the **HALABA City FC** repository.

---

## 1. Project Identity

- **Product:** HALABA City FC Official Digital Portal (`halabacitysc.com`)
- **Club Nickname:** **Berberewochu**
- **Location & Competition:** Halaba Kulito, Central Ethiopia Region — Ethiopian Premier League (`Halaba International Stadium`)
- **Supported Languages:** English (`en`), Amharic (`am`), and Afaan Oromo (`om`). Any user-facing copy change must preserve or update translations consistently across `src/translations/index.ts` and `src/utils/localization.ts`.
- **Branding & Identity Assets:** Official club crest assets (`public/halaba-city-fc-logo.png`, `public/images/halaba-crest-260.webp`, `src/components/HalabaCrest.tsx`, `src/assets/images/halabaLogoBase64.ts`, and related `src/assets/images/` assets), red/emerald/amber visual identity, and club history must be preserved verbatim unless explicitly instructed by the project owner.

---

## 2. General Development Rules

1. **Inspect Before Modifying:** Read the actual target file(s) and callers (`functions/`, `cf-lib/`, `server.ts`, `src/`, `migrations/`, `firestore.rules`) before proposing or writing edits. Never guess schemas, endpoints, or variable names.
2. **Minimal, Targeted Changes:** Make the smallest clean modification required to satisfy the request. Do not opportunistically refactor unrelated modules or rewrite working architectures.
3. **Preserve Existing Systems & UI:** Never remove working functionality merely because it handles edge cases (e.g., dual D1 + Firestore fallbacks, IndexedDB caching, team-name normalization, or quota resilience). Preserve existing layouts and styles unless explicitly asked to restyle.
4. **No Unnecessary Dependencies:** Do not add npm packages when existing Web APIs, TypeScript, Tailwind CSS, or repository utilities suffice. Keep Cloudflare Edge modules (`cf-lib/`, `functions/`) **100% free of Node.js-only built-ins** (`fs`, `path`, `crypto` module imports) — use standard Web APIs (`crypto.subtle`, `fetch`, `URL`, `caches`) so Cloudflare Workers builds succeed.
5. **Avoid Duplication & Dual-Runtime Drift:** Keep shared logic in `cf-lib/` and keep `server.ts` behavior aligned with `functions/` whenever touching API contracts, auth rules, or payment payloads.
6. **Zero Artificial Boilerplate or Debug Leftovers:** Do not insert placeholder code, mock business data, fake audit logs, or verbose `console.log` debugging artifacts into production paths.

---

## 3. Critical Systems That Must Be Protected

Agents MUST NOT weaken, break, or bypass any of the following subsystems:

1. **Firebase Authentication:** RS256 JWKS token verification (`cf-lib/firebaseAuth.ts`, `server.ts`), anonymous sign-in rejection, admin role verification (`claims.admin === true`, `claims.role === 'admin'`, `/admins/{uid}`, allowlisted emails), and `AdminPage.tsx` progressive lockout.
2. **Firestore Membership Records & Security Rules (`firestore.rules`):** Public creation must remain locked to `status == 'PENDING'` and non-`PAID` `paymentStatus`; reads must remain restricted to admins or matching `request.auth.token.email`; `update`/`delete` must remain admin-only.
3. **Cloudflare Pages Functions & Middleware (`functions/`):** Preserve Edge SEO injection (`functions/_middleware.ts`, `cf-lib/seo.ts`), `noindex, nofollow` headers on `/admin`, `/sales`, and `/api/*`, Edge cache population/invalidation (`cf-lib/cache.ts`), and `functions/sitemap.xml.ts`.
4. **Cloudflare D1 & Migrations (`migrations/`):** Preserve `halaba-fc-db` pre-existing table shapes (`matches`, `news_articles`, `players`, `staff`, `sponsors`, `club_settings`, `standings`, `standings_settings`, `standings_history`) and migration tables (`payment_transactions`, `donation_certificates`, `sales_accounts`, `sales_sessions`, `sales_notification_acks`).
5. **Chapa Payment Initialization & Server-Side Verification (`cf-lib/payments.ts`, `functions/api/*`):**
   - Preserve server-side price authority (`MEMBERSHIP_TIER_PRICES`, Firestore/D1 product price lookup).
   - Never trust client-submitted prices, payment statuses, or `tx_ref` values.
   - Always verify directly with `https://api.chapa.co/v1/transaction/verify/:tx_ref` before marking `PAID`, validate `currency === 'ETB'` and exact/sufficient amount, and maintain atomic `WHERE status IN ('PENDING', 'FAILED')` updates.
6. **Membership Registration & Digital QR Cards (`src/pages/MembershipPage.tsx`):** Preserve QR generation (`qrcode.react`), JPEG export (`html-to-image`), Chapa return verification flow, and verified membership persistence.
7. **Donations & Certificates (`DonationModal.tsx`, `DonationCertificate.tsx`, `CertificateVerifyPage.tsx`):** Preserve 1-to-1 certificate generation (`HCFC-CERT-*`) and PII-free public verification via `/api/donation-certificate/:certificate_id`.
8. **Merchandise Shop, Orders & Payment Records (`ShopPage.tsx`, `JerseyCheckoutModal.tsx`, `/api/products`, `/api/shop-orders`):** Preserve D1-to-Firestore fallback behavior (since D1 currently has no `products` table) and server-side order recording.
9. **Administrative & Sales Portals (`/admin`, `/sales`) Isolation:**
   - **NEVER** allow `halaba_sales_` tokens or Sales-only accounts to access `requireAdminAuth()` endpoints (`/api/donations`, `/api/membership-payments`, `/api/sales/account`, `/api/admin/clear-records`, or admin CMS mutations).
   - Keep `src/utils/salesApi.ts` tokens **strictly in JS memory** (never persist them in `localStorage` or `sessionStorage`).
10. **API Security & Rate Limiting (`cf-lib/d1.ts`, `cf-lib/rateLimit.ts`, `public/_headers`):** Preserve `resolveAllowedOrigin()` CORS allowlisting (`Vary: Origin`, no wildcard with credentials), `enforceApiRateLimit()` throttling, CSP headers, and `/api/club-badge` filename allowlist SSRF protection.
11. **PWA Installation & Workbox Updates (`vite.config.ts`, `src/hooks/usePWAInstall.ts`, `public/offline.html`):** Preserve `globIgnores` excluding `*.apk`, `ota/**`, and legacy polyfills so the Service Worker stays within precache limits and does not intercept `/api/*` or XML files.
12. **Capacitor Android Integration (`capacitor.config.ts`, `android/`):** Preserve `com.halabacityfc.app`, `androidScheme: 'https'`, `allowBackup="false"`, Gradle release signing env var support, and `PRODUCTION_API_BASE_URL` routing in `src/utils/api.ts`.
13. **Self-Hosted OTA Mechanism (`.github/workflows/ota-release.yml`, `public/update-check.json`, `src/App.tsx`):** Preserve `CapacitorUpdater.notifyAppReady()` on native startup and CI watch ignores in `vite.config.ts`.
14. **Club Data & Team-Matching Logic:** Preserve exact team normalization fixes (e.g., ensuring `"Sidama Coffee SC (Sidama Bunna)"` resolves to `'sidama'` and never `'bunna'` across `ClubContext.tsx`, `localization.ts`, `formatTeamName.ts`, and `sportsdb.ts`) and exact club/stadium metadata.

---

## 4. Database Rules

1. **Non-Destructive Migrations Only:** Never `DROP`, `TRUNCATE`, `RENAME`, or destructively alter existing D1 tables (`migrations/0001` through `0004`) or delete production club content. Add new numbered SQL files (`0006_*.sql`, etc.) using `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` / backward-compatible `ALTER TABLE ... ADD COLUMN`.
2. **Inspect Migrations & Live Usage First:** Before altering any query or column, read all files in `migrations/`, `cf-lib/d1.ts`, `cf-lib/payments.ts`, `cf-lib/salesAuth.ts`, and `.github/workflows/import-firestore-to-d1.yml`.
3. **Parameterized Queries Always:** Every D1 query MUST use `.prepare(...).bind(...)`. Never interpolate user input or dynamic identifiers unsafely into SQL strings.
4. **Environment Separation Awareness:** Never assume local `server.ts` state, local D1, and production `halaba-fc-db` contain identical schemas or data (for example, production D1 lacks a `products` table while `server.ts` holds an in-memory map).
5. **Preserve Existing Records:** Never run or commit destructive purge scripts (`0005` or `/api/admin/clear-records`) automatically as part of unrelated features.

---

## 5. Security Rules

1. **Zero Hardcoded Secrets:** Never hardcode `CHAPA_SECRET_KEY`, `GITHUB_TOKEN`, `CLOUDFLARE_API_TOKEN`, Firebase service account JSON, sales passwords, or keystore passwords/files into source files or documentation.
2. **No Server Secrets in Client Code:** Only `VITE_*` variables are exposed to Vite frontend builds (`src/`). Keep `CHAPA_SECRET_KEY`, `SALES_LOGIN_PASSWORD`, `GITHUB_TOKEN`, and admin secrets strictly inside Worker/Node server environments.
3. **Never Weaken Auth or Rules:** Do not open Firestore `read`/`write` rules, remove `requireAdminAuth()`/`requireShopManagerAuth()` checks, bypass `verify_token` receipt checks, or re-enable sandbox payment shortcuts in Cloudflare Workers (`functions/`).
4. **Server-Side Input Validation:** Validate lengths, numeric bounds, HTTP origins, image uploads (`src/utils/fileUpload.ts`), and Chapa redirect URLs (`https://*.chapa.co`) cleanly on both client and server, treating server validation as authoritative.
5. **Protect PII & Keystores:** Never expose customer phone numbers, emails, or `verify_token_hash` in unauthenticated endpoints or public certificate endpoints. Never commit `.jks`, `.keystore`, `.p12`, or `google-services.json` credentials into git.

---

## 6. Testing and Verification Rules

After making relevant changes, agents MUST run and honestly report verification results:

1. **TypeScript & Linting:**
   - Run `npm run lint` (`tsc --noEmit`).
2. **Production Build:**
   - Run `npm run build` (`tsc && vite build`, including `prebuild` static data generation).
3. **Relevant Security, Payment, SEO, Cache, and Sync Suites:**
   - Run `npx tsx scripts/verify-hardening.ts` for auth, CORS, RBAC, and rate-limiting edits.
   - Run `npx tsx scripts/verify-payments.ts` for any Chapa payment, pricing, receipt, or donation certificate edits.
   - Run `node scripts/verify-security.js` for Firestore rules or `AdminPage`/`ClubContext` access control edits.
   - Run `npx tsx scripts/verify-seo.ts` and/or `npx tsx scripts/verify-cache-optimization.ts` and/or `npx tsx scripts/verify-d1-sync.ts` when touching Edge middleware, SEO, caching, or D1 read routes.
4. **Endpoint & Flow Verification:** When modifying payment, membership, shop order, or auth endpoints, verify both Cloudflare Pages Function handlers (`functions/`) and Express (`server.ts`) routes behave consistently.
5. **Strict Reporting Honesty:** Report failures immediately with exact output. **Never claim a build, lint check, or verification script passed unless you actually executed it after your final edit.**
