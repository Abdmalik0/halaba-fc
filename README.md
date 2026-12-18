# HALABA City FC (`halabacitysc.com`)

**Official Club Portal, E-Commerce Store, Supporter Membership System, and Cross-Platform App (Web / PWA / Android)**

---

## 1. Project Name and Description

**HALABA City FC** (nicknamed **Berberewochu**) is a web, Progressive Web App (PWA), and Android platform for Halaba City Football Club, based in Halaba Kulito, Central Ethiopia Region, and competing in the Ethiopian Premier League.

The repository combines:
- A multilingual React + TypeScript + Vite single-page application (`src/`) supporting **English (`en`)**, **Amharic (`am`)**, and **Afaan Oromo (`om`)**.
- An edge-rendered backend built on **Cloudflare Pages Functions** (`functions/`, `cf-lib/`) backed by **Cloudflare D1** (`halaba-fc-db`).
- **Firebase Authentication** and **Cloud Firestore** integration for club administration and real-time fallback/operational workflows.
- Server-authoritative **Chapa** payment initialization and verification in Ethiopian Birr (`ETB`) for shop orders, supporter memberships, and club donations.
- Installable **PWA** support (`vite-plugin-pwa`) and a native **Capacitor Android** wrapper (`android/`) with **Capgo** self-hosted Over-The-Air (OTA) web bundle updates.

---

## 2. Project Purpose and Objectives

1. **Public Supporter Hub:** Provide fixtures, live league standings, match details, club history, stadium information (`Halaba International Stadium`), squad roster, and news in three languages (`en`, `am`, `om`).
2. **Digital Supporter Engagement & Revenue:** Enable supporters to register for tiered digital memberships (with downloadable/printable QR membership cards), order official club merchandise, and contribute donations (receiving verifiable donation appreciation certificates).
3. **Operational Control with Role Isolation:** Give club administrators (`/admin`) full CMS, fixture, standings, sponsor, membership, donation, and sales-account management, while isolating shop fulfillment and merchandise operations for store staff (`/sales`).
4. **Resilient Low-Bandwidth & Mobile Delivery:** Minimize origin reads via edge caching (`Cache-Control` + weak ETags + `caches.default`), static build-time JSON snapshots (`public/data/club-static.json`), browser `IndexedDB` / `localStorage` caching, Workbox offline caching, and Android APK + OTA distribution.

---

## 3. Main Features and Capabilities

### Implemented Features
- **Multilingual Club Portal (`en`, `am`, `om`):** Home, Fixtures & Results, Ethiopian Premier League Standings, Club News, Merchandise Shop, Supporter Membership, About & Squad/Coaching Staff, Contact, Public Donation Certificate Verification (`/verify-certificate`), Admin Portal (`/admin`), and Sales Manager Portal (`/sales`).
- **Edge SEO & Crawler Pre-Rendering:** `functions/_middleware.ts` and `cf-lib/seo.ts` inject route-specific `<title>`, OpenGraph/Twitter tags, canonical URLs, Schema.org JSON-LD (`SportsTeam`, `SportsEvent`, `NewsArticle`, `Product`, `FAQPage`, `ContactPage`), and semantic HTML inside `<div id="root">`, while `functions/sitemap.xml.ts` generates dynamic XML sitemaps.
- **Server-Authoritative Chapa Payments:** Server-side price lookup (`SHOP_ORDER`, `DONATION`, `MEMBERSHIP`), CSPRNG `tx_ref` generation, hashed verification tokens (`verify_token_hash`), durable `payment_transactions` persistence in D1, direct server-to-server Chapa verification, and public QR-based donation certificate lookup (`/api/donation-certificate/:certificate_id`).
- **Role-Separated Portals:**
  - `/admin`: Firebase Authentication (Email/Password) + Custom Claims / `/admins` registry / email allowlist, with full CRUD over club entities and clear-records utility.
  - `/sales`: Scoped Shop Sales Manager login backed by D1 `sales_accounts` (PBKDF2-SHA256) and `sales_sessions` (SHA-256 hashed bearer tokens held strictly in JS memory), paid order alerts & acknowledgments, order status management, and shop inventory management.
- **Live League Feed Integration:** Live standings and fixtures endpoints (`/api/standings/live`, `/api/fixtures/live`) backed by D1 plus external TheSportsDB helpers (`cf-lib/sportsdb.ts`) and an allowlisted badge image proxy (`/api/club-badge`).
- **Offline & Mobile Delivery:** Pre-generated static fallback JSON (`scripts/generate-static-data.ts`), Service Worker (`vite-plugin-pwa` + Workbox), Capacitor Android project (`com.halabacityfc.app`), GitHub Actions signed release APK pipeline (`.github/workflows/android.yml`), and Capgo self-hosted OTA pipeline (`.github/workflows/ota-release.yml`).

### Environment-Dependent / Partially Configured / Discrepancy Notes
- **D1 `products` Table Missing in Live Schema:** Per `migrations/0001_public_club_tables.sql` and `functions/api/products/index.ts`, the live `halaba-fc-db` D1 database does not yet contain a `products` table. `/api/products` probes candidate tables (`products`, `shop_products`, `shop_items`, `merchandise`) and returns `{ configured: false, products: [] }`, intentionally falling back to Cloud Firestore `/products` (or `server.ts` in-memory seed data locally).
- **Local `server.ts` vs Production Cloudflare Edge Parity:** `server.ts` uses **in-memory `Map` storage** for payment transactions, sales accounts/sessions/acks, and shop products instead of connecting to Cloudflare D1. `server.ts` also exposes `POST /api/complete-sandbox-payment` when `CHAPA_SECRET_KEY` is unconfigured; Cloudflare Pages Functions do **not** implement sandbox payment completion and return `503` if `CHAPA_SECRET_KEY` is absent.
- **Stale Snapshot Manifest in Repository:** `.github/workflows/android.yml` builds and publishes signed release APKs named `HalabaCityFC-v1.0-release.apk`, but the checked-in `public/apk-manifest.json` snapshot in the workspace currently still references `HalabaCityFC-v1.0-debug.apk` (`2026-12-12T11:34:17Z`) and will update on the next release workflow execution.
- **Persistent Android Keystore Configuration:** `.github/workflows/android.yml` supports persistent Google Play signing via GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) and falls back to generating an ephemeral CI PKCS12 keystore when those secrets are not set. Keystore secret presence cannot be verified from the repository alone.
- **Missing Repo Infrastructure Configs:** Neither `wrangler.toml` nor `firebase.json` is present in the repository; Cloudflare Pages bindings (`DB`, `ASSETS`) and environment secrets are configured externally in the Cloudflare dashboard.
- **Google Play Store Listing:** Android builds distribute via GitHub Releases / Cloudflare Pages static APK (`AppStoreInstallCard.tsx` + `/api/latest-apk`); Play Store publishing metadata is external to this repository.

---

## 4. Technology Stack

| Layer | Technologies & Verified Versions |
| :--- | :--- |
| **Frontend UI** | React `18.3.1`, TypeScript `5.5.3`, Tailwind CSS `4.0.0` (`@tailwindcss/vite`), `lucide-react` `0.469.0` |
| **Build & Bundling** | Vite `5.4.2`, `@vitejs/plugin-react` `4.3.1`, `@vitejs/plugin-legacy` `5.4.3`, `terser` `5.51.2`, `tsx` `4.23.15` |
| **PWA & Offline** | `vite-plugin-pwa` `2.0.0` (Workbox `autoUpdate`), Browser `IndexedDB` (`src/utils/idb.ts`), `localStorage` |
| **Media, QR & Export** | `qrcode.react` `4.2.0`, `html-to-image` `1.11.13`, `jspdf` `4.2.1`, `sharp` `0.35.5` (icon generation script) |
| **Edge Runtime (Prod)** | Cloudflare Pages & Cloudflare Pages Functions (`functions/`, `cf-lib/`), Cloudflare D1 SQLite (`DB` binding) |
| **Local / Node Server** | Express `5.3.0`, `cors` `2.8.6` (`server.ts` hosting API parity + Vite middleware / static `dist/`) |
| **Auth & Cloud NoSQL** | Firebase Web SDK `10.12.0` (Firebase Auth + Cloud Firestore), WebCrypto RS256 JWKS verifier |
| **Payments** | Chapa Checkout API (`https://api.chapa.co/v1/transaction/initialize` & `/verify`), optional legacy `inline.js` helper |
| **Native Mobile & OTA** | Capacitor `8.5.3` (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`), `@capgo/capacitor-updater` `8.54.0` |
| **CI/CD** | GitHub Actions (`.github/workflows/`) for Android APK, Capgo OTA, GitHub Pages, and Firestore-to-D1 sync |

---

## 5. System Architecture

HALABA City FC uses a **hybrid edge-first architecture** with graceful fallbacks across network, quota, and deployment contexts:

```mermaid
flowchart TB
    subgraph Clients["Client Runtimes"]
        Web["Browser / PWA (Cloudflare Pages)"]
        Android["Capacitor Android App (https://localhost)"]
        GHP["Static Mirror (*.github.io)"]
    end

    subgraph Edge["Cloudflare Pages Edge Runtime"]
        MW["functions/_middleware.ts\nEdge SEO + HTMLRewriter"]
        Static["Static Assets & Workbox SW\n/data/club-static.json, /ota/dist.zip"]
        API["functions/api/*\nEdge REST API + Cache + Rate Limiter"]
        D1[("Cloudflare D1\nhalaba-fc-db")]
    end

    subgraph LocalDev["Local Development / Node Host"]
        Express["server.ts (Express 5 + Vite)\nIn-memory Maps + Sandbox Pay"]
    end

    subgraph External["External Services"]
        FB["Firebase Auth & Cloud Firestore"]
        Chapa["Chapa Payment Gateway\napi.chapa.co / checkout.chapa.co"]
        TSDB["TheSportsDB API"]
        GH["GitHub Releases API"]
    end

    Web --> MW --> Static
    Web --> API
    Android -->|"PRODUCTION_API_BASE_URL\n(https://halaba-fc.pages.dev)"| API
    GHP -->|"PRODUCTION_API_BASE_URL"| API
    Web -.->|"Local npm run dev / npm start"| Express

    API --> D1
    API --> Chapa
    API --> TSDB
    API --> GH
    API -->|"Firebase JWKS / Firestore REST"| FB
    Web -->|"Real-time CMS, Orders, Memberships"| FB
```

### Key Runtime Behaviors
- **Client API Base Resolution (`src/utils/api.ts`):** When running on Capacitor native (`capacitor:`, `ionic:`, `file:`, or `https://localhost` without port) or `*.github.io`, `resolveApiUrl()` directs `/api/*` requests to `https://halaba-fc.pages.dev` (overridable via `VITE_API_BASE_URL`). Otherwise, it issues relative same-origin `/api/*` requests.
- **Resilient Data Hydration (`src/context/ClubContext.tsx`):** The frontend hydrates club data from `/api/*` (Cloudflare D1), static build snapshots (`/data/club-static.json`), Cloud Firestore listeners/queries, `IndexedDB`, and bundled `src/data/mockData.ts` defaults so the UI remains functional offline or during API quota exhaustion.
- **Edge Caching & Invalidation (`cf-lib/cache.ts`):** Public D1 `GET` endpoints cache responses in `caches.default` (30s-180s TTLs) with weak ETags (`W/"..."`), `304 Not Modified` handling, and automatic cache purging when mutations succeed on `/api/matches`, `/api/standings`, `/api/news`, `/api/players`, `/api/staff`, `/api/sponsors`, `/api/products`, or `/api/club-settings`.

---

## 6. Database Architecture

The application operates across **two primary datastores** plus client-side offline storage.

### A. Cloudflare D1 (`halaba-fc-db`, Database ID `013cfba5-7db0-4275-8329-d17d5505cd23`)

Per `migrations/0001_public_club_tables.sql` through `0005_clear_test_orders_donations_memberships.sql`, D1 contains:

#### Pre-Existing Club Content Tables (Created Outside Repo Migrations; Indexes in `0001`)
1. `matches` — Fixtures, live match status/events, scores, competition metadata (`competition`, `match_date`, `kickoff_time`, `home_team_json`, `away_team_json`, `status`, `score_json`, `scorers_json`, etc.).
2. `news_articles` — Localized articles (`title_json`, `summary_json`, `content_json`, `category`, `article_date`, `author`, `image_url`, `is_featured`, `read_time`).
3. `players` — Senior squad profiles (`number`, `name`, `position`, `nationality`, `birth_year`, `appearances`, `goals`, `assists`, `clean_sheets`, `is_captain`, `photo_url`).
4. `staff` — Technical and club leadership profiles (`name`, `role`, `department`, `nationality`, `photo_url`).
5. `sponsors` — Homepage partner/sponsor posters (`name`, `name_am`, `name_om`, `tier`, `tier_am`, `image_url`, `website_url`, `description`, `description_am`, `active`, `display_order`).
6. `club_settings` — Club metadata singleton / configuration rows.
7. `standings` — Ethiopian Premier League standings entries (`competition`, `season`, `points`, `goal_difference`, `goals_for`, etc.).
8. `standings_settings` — Standings display/sync settings.
9. `standings_history` — Historical standings snapshots.

> **Important Note on Shop Products:** The live `halaba-fc-db` schema does not currently include a `products` table (explicitly documented in `migrations/0001_public_club_tables.sql`). When `GET /api/products` cannot find `products`, `shop_products`, `shop_items`, or `merchandise`, it returns `{ configured: false, products: [] }`, and clients/payments transparently resolve products from Firestore `/products`.

#### Migration-Managed Payment & Sales Portal Tables
- **`payment_transactions`** (`migrations/0002_payment_transactions.sql`):
  - Tracks Chapa payment lifecycles (`PENDING` -> `PAID` / `FAILED` / `CANCELLED`) across `SHOP_ORDER`, `DONATION`, and `MEMBERSHIP`.
  - Stores `tx_ref` (UNIQUE), `expected_amount`, `paid_amount`, `currency` (`ETB`), `reference_number` (UNIQUE), `verify_token_hash` (SHA-256 hex digest only), item/tier metadata, `customer_*` fields, `chapa_status`, `chapa_reference`, `is_live_mode`, and timestamps.
- **`donation_certificates`** (`migrations/0003_donation_certificates.sql`):
  - Enforces 1-to-1 uniqueness between verified donation transactions (`tx_ref`, `payment_transaction_id`) and issued appreciation certificates (`certificate_id` formatted as `HCFC-CERT-*`).
- **`sales_accounts`**, **`sales_sessions`**, and **`sales_notification_acks`** (`migrations/0004_sales_portal.sql`):
  - Isolated credential, opaque token-hash session (`expires_at`, `account_id`), and paid-order alert acknowledgment tables for the `/sales` portal.
- **`0005_clear_test_orders_donations_memberships.sql`**:
  - Clears test records from `sales_notification_acks`, `donation_certificates`, and `payment_transactions` while preserving club content and `sales_accounts`.

### B. Cloud Firestore (`firebase-blueprint.json` & `firestore.rules`)

| Collection Path | Read Access (`firestore.rules`) | Write Access (`firestore.rules`) | Notes |
| :--- | :--- | :--- | :--- |
| `/matches/{matchId}` | Public (`true`) | Admin only (`isAdmin()`) | Synced to D1 via GitHub Actions workflows |
| `/standings/{teamId}` | Public (`true`) | Admin only | League table |
| `/news/{newsId}` | Public (`true`) | Admin only | Synced to D1 via GitHub Actions workflows |
| `/products/{productId}` | Public (`true`) | Admin only | Active merchandise catalog & server price source |
| `/sponsors/{sponsorId}` | Public (`true`) | Admin only | Synced to D1 via GitHub Actions workflows |
| `/players/{playerId}` | Public (`true`) | Admin only | Synced to D1 via GitHub Actions workflows |
| `/staff/{staffId}` | Public (`true`) | Admin only | Synced to D1 via GitHub Actions workflows |
| `/clubInfo/{infoId}`, `/club/{clubId}` | Public (`true`) | Admin only | *Note:* `firebase-blueprint.json` lists `/settings/{settingId}`, whereas `firestore.rules` and app code use `/clubInfo` & `/club` |
| `/admins/{userId}` | Self or Admin | Denied (`false` — Admin SDK only) | Supplemental admin registry (`scripts/set-admin-claims.js`) |
| `/memberships/{membershipId}` | Admin or matching `token.email` | Create: public with `status == 'PENDING'` & non-`PAID` `paymentStatus`; Update/Delete: Admin | Membership applications & records |
| `/shopOrders/{orderId}`, `/orders/{orderId}` | Admin only | Create: public with `status == 'PENDING'` & positive `amount`; Update/Delete: Admin | Merchandise orders |
| `/donations/{donationId}` | Admin only | Create: public with `status == 'PENDING'` & positive `amount`; Update/Delete: Admin | Supporter donations ledger |
| Default catch-all (`/{document=**}`) | Denied (`false`) | Denied (`false`) | Fail-closed rule |

---

## 7. Authentication and Authorization

HALABA City FC implements **two strictly separated administrative domains**:

### 1. Club Administrator Portal (`/admin`)
- **Identity Provider:** Firebase Authentication (`signInWithEmailAndPassword` in `src/firebase.ts` / `ClubContext.tsx`).
- **Frontend Brute-Force Guard (`src/pages/AdminPage.tsx`):** `sessionStorage`-backed progressive cooldown after failed attempts.
- **Backend Verification (`cf-lib/firebaseAuth.ts` & `server.ts`):**
  - Verifies Firebase ID tokens (RS256) via WebCrypto against Google's JWKS endpoint (`https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`), validating `aud`, `iss`, `exp`, `iat`, `auth_time`, and `sub`, and rejecting anonymous providers.
  - Grants admin rights (`isAuthorizedClubAdmin`) when `claims.admin === true`, `claims.role === 'admin'`, or the verified email matches `ADMIN_EMAILS` / the default administrator allowlist (`admin@halabafc.et`, `halabacityfc@gmail.com`, `abdpriin@gmail.com`).
  - Explicitly rejects `halaba_sales_` bearer tokens with HTTP `403` on all `requireAdminAuth()` endpoints.

### 2. Shop Sales Manager Portal (`/sales`)
- **Identity Providers (`cf-lib/salesAuth.ts` & `cf-lib/firebaseAuth.ts`):**
  1. Dedicated credentials in D1 `sales_accounts` hashed with **PBKDF2-SHA256** (100,000 iterations, 16-byte random salt, constant-time comparison).
  2. Optional environment fallback (`SALES_LOGIN_EMAIL` + `SALES_LOGIN_PASSWORD` >= 8 chars).
  3. Optional Firebase user with `role === 'sales'`, `sales === true`, or email in `SALES_EMAILS`.
- **Session Handling (`src/utils/salesApi.ts`, `cf-lib/salesAuth.ts`):**
  - `POST /api/sales/auth/login` issues a 24-byte CSPRNG bearer token prefixed with `halaba_sales_`, stores only its SHA-256 digest (`token_hash`) in D1 `sales_sessions` (12-hour TTL), and enforces per-IP sliding rate limits.
  - The browser keeps the sales token **in JavaScript memory only** (`inMemorySalesToken`), never in `localStorage` or `sessionStorage`.
- **Scoped Permissions (`requireShopManagerAuth`):** Sales sessions can manage `/api/products`, view/update `/api/shop-orders`, and manage `/api/sales/notifications`, while Club Admins (`requireAdminAuth`) can additionally provision/reset/delete the sales account via `/api/sales/account`, inspect donations/memberships, and invoke `/api/admin/clear-records`.

---

## 8. Payment Architecture and Chapa Integration

Payments operate exclusively in **Ethiopian Birr (`ETB`)** for `SHOP_ORDER`, `DONATION`, and `MEMBERSHIP` flows.

```mermaid
sequenceDiagram
    autonumber
    actor User as Supporter (Browser / App)
    participant API as Backend (/api/initialize-payment, /api/verify-payment)
    participant D1 as Cloudflare D1 (payment_transactions / donation_certificates)
    participant Store as Product Price Source (D1 or Firestore REST)
    participant Chapa as Chapa API (api.chapa.co)

    User->>API: POST /api/initialize-payment (paymentType, itemId/tier/amount, customer)
    API->>API: Validate fields, phone, email, quantity (1..20)
    alt SHOP_ORDER
        API->>Store: Fetch authoritative unit price & stock status
    else MEMBERSHIP
        API->>API: Compute authoritative tier price (200 / 500 / 1000 ETB)
    else DONATION
        API->>API: Validate custom amount (1..1,000,000 ETB)
    end
    API->>API: Generate CSPRNG tx_ref & verify_token (SHA-256 hashed)
    API->>D1: INSERT payment_transactions (status = 'PENDING')
    API->>Chapa: POST /v1/transaction/initialize (Bearer CHAPA_SECRET_KEY)
    Chapa-->>API: checkout_url (verified https://*.chapa.co)
    API-->>User: { tx_ref, verify_token, checkout_url } (stored in localStorage session)

    User->>Chapa: Completes payment on checkout.chapa.co
    Chapa-->>User: Redirects to return_url (?tx_ref=...)

    User->>API: GET/POST /api/verify-payment (+ verify_token or Admin JWT)
    API->>Chapa: GET /v1/transaction/verify/:tx_ref
    Chapa-->>API: status, currency='ETB', amount, reference
    API->>API: Verify tx_ref match, currency=='ETB', paidAmount >= expectedAmount
    API->>D1: Atomic UPDATE ... WHERE status IN ('PENDING','FAILED') -> 'PAID'
    opt DONATION
        API->>D1: INSERT/Fetch donation_certificates (HCFC-CERT-*)
    end
    API-->>User: Receipt / Digital Membership Card / Donation Certificate
```

### Payment Security Guarantees & Nuances
- **Authoritative Server Pricing:** Client-submitted totals are never trusted for memberships (`SUPPORTER = 200`, `STANDARD = 500`, `PREMIUM = 1000` ETB) or shop orders (unit price fetched server-side from D1 or Firestore `/products/{itemId}`, multiplied by quantity `1..20`).
- **Receipt Privacy Gate:** `GET/POST /api/verify-payment` returns full customer PII and receipt details **only** if the caller supplies the matching `verify_token` (`X-Verify-Token`, query, or JSON body) issued during initialization or a verified Firebase Admin `Bearer` token; unauthenticated callers receive verification status without PII. `GET /api/payment-status/:tx_ref` is non-PII status-only.
- **Public Donation Certificate Verification:** `GET /api/donation-certificate/:certificate_id` validates `HCFC-CERT-*` IDs and returns sanitized verification metadata (donor name/initials as stored on certificate, amount, purpose, date, `PAID` confirmation) without email or phone numbers.
- **Legacy Static Helper (`src/utils/chapa.ts`):** Retained for pure static/no-backend Chapa `inline.js` scenarios using `VITE_CHAPA_PUBLIC_KEY`. Standard flows use `/api/initialize-payment` + `/api/verify-payment`.
- **Local Express Sandbox Mode (`server.ts`):** When `CHAPA_SECRET_KEY` is unset locally, `server.ts` offers `POST /api/complete-sandbox-payment` to simulate payment completion. This route does **not** exist in Cloudflare Pages Functions (`functions/`).

---

## 9. API and Backend Structure

### Production Edge API (`functions/` + `cf-lib/`) & Express Parity (`server.ts`)

| Endpoint | Methods | Auth Requirement | Purpose / Notes |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Public | Edge health metadata (Functions only) |
| `/api/db-health` | `GET` | Public | Checks Cloudflare `DB` binding connectivity (Functions only) |
| `/api/static-data.json` | `GET` | Public (Edge Cached) | Combined club snapshot (`matches`, `standings`, `news`, `players`, `staff`, `sponsors`, `clubInfo`) (Functions only) |
| `/api/club-settings` | `GET`, `PUT`, `POST` | `GET` Public; Write: Admin | Club metadata, stadium details, settings |
| `/api/matches`, `/api/matches/:id` | `GET`, `POST`, `PUT`, `DELETE` | `GET` Public; Write: Admin | Club fixtures & results (Functions) |
| `/api/standings`, `/api/standings/:id` | `GET`, `POST`, `PUT`, `DELETE` | `GET` Public; Write: Admin | League table CRUD (Functions) |
| `/api/standings/live`, `/api/standings/sportsdb` | `GET` | Public | Live Ethiopian Premier League standings |
| `/api/fixtures/live`, `/api/fixtures/sportsdb` | `GET` | Public | Live Halaba / EPL fixtures |
| `/api/club-badge` | `GET` | Public (Allowlisted Proxy) | Proxies validated `*.png/jpg/webp` badges from TheSportsDB |
| `/api/news`, `/api/news/:id` | `GET`, `POST`, `PUT`, `DELETE` | `GET` Public; Write: Admin | Multilingual club news CRUD (Functions) |
| `/api/players`, `/api/players/:id` | `GET`, `POST`, `PUT`, `DELETE` | `GET` Public; Write: Admin | Squad roster CRUD (Functions) |
| `/api/staff`, `/api/staff/:id` | `GET`, `POST`, `PUT`, `DELETE` | `GET` Public; Write: Admin | Coaching & leadership staff CRUD (Functions) |
| `/api/sponsors`, `/api/sponsors/:id` | `GET`, `POST`, `PUT`, `DELETE` | `GET` Public; Write: Admin | Club partners CRUD (Functions) |
| `/api/products`, `/api/products/:id` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | `GET` Public; Write: Shop Manager (`Admin` or `Sales`) | Merchandise CRUD (returns `configured: false` in D1 until a `products` table is created) |
| `/api/initialize-payment` | `POST` | Public (Rate-Limited) | Initializes Chapa checkout & stores `PENDING` transaction |
| `/api/verify-payment`, `/api/verify-payment/:tx_ref` | `GET`, `POST` | Public / Token-Gated PII (Rate-Limited) | Verifies payment with Chapa & atomically finalizes `PAID` |
| `/api/payment-status/:tx_ref` | `GET` | Public (Non-PII) | Lightweight status check used for return routing |
| `/api/complete-sandbox-payment` | `POST` | Public (`server.ts` dev only) | Express-only sandbox completion when `CHAPA_SECRET_KEY` is empty |
| `/api/donation-certificate/:certificate_id` | `GET` | Public (Rate-Limited) | Verifies `HCFC-CERT-*` donation appreciation certificates |
| `/api/shop-orders`, `/api/shop-orders/:id` | `GET`, `PATCH`, `PUT` | Shop Manager (`Admin` or `Sales`) | Lists verified shop orders and updates fulfillment status |
| `/api/donations` | `GET` | Admin only | Lists verified donation transactions & certificates |
| `/api/membership-payments` | `GET` | Admin only | Lists verified membership payment records |
| `/api/sales/auth/login`, `/me`, `/logout` | `POST`, `GET`, `POST` | Login: Public (Rate-Limited); `/me`: Shop Manager | Sales portal authentication & session lifecycle |
| `/api/sales/account` | `GET`, `PUT`, `DELETE` | Admin only | Inspect, create/rotate, or deactivate Sales Manager D1 credentials |
| `/api/sales/notifications`, `/ack` | `GET`, `POST` | Shop Manager (`Admin` or `Sales`) | Unacknowledged paid shop order alerts & persistent acknowledgments |
| `/api/admin/clear-records` | `POST` | Admin only (Rate-Limited) | Purges test order, donation, and membership records from D1 |
| `/api/latest-apk` | `GET` | Public | Resolves latest APK from GitHub Releases or `/apk-manifest.json`; streams binary if `?download=1` |
| `/api/update-check`, `/update-check.json` | `GET` | Public | Serves Capgo OTA version & bundle URL (`server.ts` also serves this route) |
| `/sitemap.xml` | `GET` | Public | Dynamic XML sitemap (`functions/sitemap.xml.ts`) |

---

## 10. PWA and Android Application Architecture

### Progressive Web App (`vite.config.ts`, `public/_headers`)
- **Service Worker & Manifest:** Configured via `vite-plugin-pwa` (`registerType: 'autoUpdate'`) generating `sw.js` and `manifest.webmanifest` (supplemented by `public/manifest.json` and `public/offline.html`).
- **Precache Limits:** Workbox precaches HTML, offline fallback, icons, `data/club-static.json`, core React/CSS bundles, and key crest/stadium hero WebP assets (`maximumFileSizeToCacheInBytes: 3 MiB`), explicitly excluding legacy polyfills, `*.apk`, and `ota/**`.
- **Runtime Caching:**
  - Google Fonts: `CacheFirst` (365 days).
  - `/api/club-badge`: `CacheFirst` (30 days).
  - `/data/*.json` & `/api/(static-data.json|club-settings|players|staff|sponsors|news)`: `StaleWhileRevalidate`.
  - `/api/(standings|fixtures)/live` & `/api/(standings|matches|products)`: `NetworkFirst` with 5-second timeout and 7-day offline fallback.

### Capacitor Android & Self-Hosted OTA (`capacitor.config.ts`, `android/`)
- **Native Shell:** `com.halabacityfc.app` (`Halaba City FC`), `webDir: 'dist'`, `server.androidScheme: 'https'`, `android:allowBackup="false"`, and `INTERNET` permission in `android/app/src/main/AndroidManifest.xml`.
- **Signing Configuration (`android/app/build.gradle`):** Release builds read `ANDROID_KEYSTORE_FILE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`, plus `ANDROID_VERSION_CODE` and `ANDROID_VERSION_NAME`.
- **OTA Updates (`@capgo/capacitor-updater`):** Configured in `capacitor.config.ts` with `autoUpdate: 'onLaunch'` pointing to `https://halabacitysc.com/update-check.json`. On launch, `src/App.tsx` calls `CapacitorUpdater.notifyAppReady()` to prevent automatic bundle rollback.

---

## 11. Local Development Setup

### Prerequisites
- **Node.js `22.x`** (matching `.github/workflows/*.yml`) and `npm`.
- *(Optional)* Android Studio / JDK 21 for local native Android APK builds.
- *(Optional)* Firebase project credentials & Chapa test keys for live integration testing.

### Setup Steps
1. **Install dependencies:**
   ```bash
   npm install
   ```
   *(CI workflows use `npm install --legacy-peer-deps` where peer constraints arise.)*
2. **Configure local environment variables:**
   Copy `.env.example` to `.env` and populate needed variables (for local UI exploration without secrets, `server.ts` serves bundled data and sandbox payments):
   ```bash
   cp .env.example .env
   ```
3. **Start the local development server (Express + Vite on port `3000`):**
   ```bash
   npm run dev
   ```
4. **Access the app:** Open `http://localhost:3000`.

> **Important Local Caveat:** `npm run dev` (`server.ts`) runs against **in-memory `Map` stores** rather than Cloudflare D1, so backend payment/sales mutations reset on server restart unless you test against Cloudflare Pages (`wrangler pages dev` — not preconfigured in `package.json`).

---

## 12. Environment Variables

> **Security Rule:** Document variable names and purposes only. Never commit real keys, passwords, service accounts, or keystore secrets.

### Client Build Variables (`VITE_*`, Embedded in Frontend Bundle)
| Variable | Purpose |
| :--- | :--- |
| `VITE_FIREBASE_API_KEY` | Firebase Web SDK API key (falls back to club's public Web config in `src/firebase.ts`) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain (`halabafc.firebaseapp.com` default) |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project ID (`halabafc` default; also read by `server.ts`) |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase Cloud Messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase Web App ID |
| `VITE_FIREBASE_MEASUREMENT_ID` | Firebase Analytics measurement ID |
| `VITE_API_BASE_URL` | Optional API origin override for frontend requests (`https://halaba-fc.pages.dev` used automatically on Capacitor & GitHub Pages) |
| `VITE_CHAPA_PUBLIC_KEY` | Optional public key for the legacy `src/utils/chapa.ts` `inline.js` helper *(Note: `.env.example` also lists `CHAPA_PUBLIC_KEY`, which is unused in active source code)* |

### Server & Cloudflare Pages Worker Environment
| Variable / Binding | Runtime | Purpose |
| :--- | :--- | :--- |
| `DB` | Cloudflare Pages | Cloudflare D1 database binding (`halaba-fc-db`) |
| `ASSETS` | Cloudflare Pages | Cloudflare Pages static asset fetcher binding |
| `CHAPA_SECRET_KEY` | Pages & `server.ts` | Server-side Chapa API bearer secret (`CHASECK_TEST-*` or live `CHASECK-*`) |
| `PUBLIC_BASE_URL` | Pages & `server.ts` | Canonical external origin used for Chapa `callback_url` & `return_url` |
| `FIREBASE_PROJECT_ID` | Pages | Firebase project ID for RS256 JWKS JWT & Firestore REST checks (`halabafc` default) |
| `ADMIN_EMAILS` | Pages & `server.ts` | Comma-separated additional Club Administrator emails |
| `SALES_EMAILS` | Pages & `server.ts` | Comma-separated Firebase emails granted `/sales` access |
| `SALES_LOGIN_EMAIL` | Pages & `server.ts` | Env fallback username/email for `/sales` login when no D1 `sales_accounts` row exists |
| `SALES_LOGIN_PASSWORD` | Pages & `server.ts` | Env fallback password (`>= 8` chars) for `/sales` login |
| `ALLOWED_ORIGINS` | Pages & `server.ts` | Comma-separated extra CORS origins permitted for authenticated requests |
| `GITHUB_REPO` | Pages & `server.ts` | Repository slug for `/api/latest-apk` (`Abdmalik0/halaba-fc` default) |
| `GITHUB_TOKEN` | Pages & `server.ts` | Optional GitHub token allowing `/api/latest-apk?download=1` to stream private release assets |
| `PORT`, `HOST`, `NODE_ENV`, `VITE_DEV` | `server.ts` | Express server port (`3000` default), bind host (`0.0.0.0`), and Vite dev/prod static mode toggles |

### CI/CD & CLI Administration Variables
| Variable | Context | Purpose |
| :--- | :--- | :--- |
| `GOOGLE_APPLICATION_CREDENTIALS`, `ADMIN_EMAIL` | `scripts/set-admin-claims.js` | Service account file path & target email for granting Firebase `{ admin: true, role: "admin" }` custom claims |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | `.github/workflows/*.yml` | Firebase service account JSON for read-only Firestore-to-D1 export workflows |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID` | `.github/workflows/import-firestore-to-d1.yml` | Cloudflare D1 REST query credentials & target DB UUID |
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_FILE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | `.github/workflows/android.yml` & `android/app/build.gradle` | Android release signing keystore & credentials |
| `ANDROID_VERSION_CODE`, `ANDROID_VERSION_NAME` | `android/app/build.gradle` | Numeric Android `versionCode` and display `versionName` |

---

## 13. Build and Testing Commands

### Package Scripts (`package.json`)
| Command | Action |
| :--- | :--- |
| `npm run dev` | Runs `tsx server.ts` (Express + Vite dev middleware on port `3000`) |
| `npm run generate:static` | Runs `tsx scripts/generate-static-data.ts` to regenerate `public/data/club-static.json` |
| `npm run prebuild` | Automatically invokes `generate-static-data.ts` before `npm run build` |
| `npm run build` | Runs `tsc && vite build` to compile TypeScript & output `dist/` + PWA artifacts |
| `npm run preview` | Starts `vite preview` for static bundle inspection |
| `npm start` | Runs `tsx server.ts` (serves `dist/` when `NODE_ENV=production`) |
| `npm run lint` | Runs `tsc --noEmit` strict TypeScript checking |
| `npm run cap` / `cap:sync` / `cap:sync:android` | Capacitor CLI & Android asset synchronization helpers |
| `npm run build:android` | Builds web bundle (`vite build`) and syncs into `android/` (`cap sync android`) |

### Automated Verification Scripts (`scripts/`)
The repository includes standalone Node/`tsx` verification suites (there is no `"test"` script in `package.json`, so run them directly):

| Script | Command | What It Verifies |
| :--- | :--- | :--- |
| **Hardening & RBAC Suite** | `npx tsx scripts/verify-hardening.ts` | CORS rules, rate limiter, sales/admin token isolation, PBKDF2 hashing, auth endpoints |
| **Payment & Certificate Suite** | `npx tsx scripts/verify-payments.ts` | Chapa validation, pricing authority, atomic state transitions, certificate verification |
| **Security & Rules Audit** | `node scripts/verify-security.js` | Validates 12 RBAC & `firestore.rules` scenarios against rules & React auth gates |
| **Edge SEO Suite** | `npx tsx scripts/verify-seo.ts` | Edge SEO route resolution, JSON-LD generation, `robots.txt`, `sitemap.xml` |
| **Cache Optimization Suite** | `npx tsx scripts/verify-cache-optimization.ts` | ETag stability, Edge cache invalidation, `Cache-Control` headers |
| **D1 Sync Verification** | `npx tsx scripts/verify-d1-sync.ts` | Schema mapping and D1 public endpoint normalization |
| **PWA Icon Generator** | `node scripts/generate-pwa-icons.js` | Regenerates `public/` and `src/assets/` PNG icons from crest/icon sources using `sharp` |
| **Set Admin Claims** | `node scripts/set-admin-claims.js <email>` | Grants Firebase custom claims and writes `/admins/{uid}` document |

---

## 14. Deployment Process

1. **Cloudflare Pages (Production Web + Edge Functions + D1):**
   - Deployed via Cloudflare Pages integration (building `npm run build` -> output `dist/`, serving `functions/` as Pages Functions with D1 bound as `DB`).
   - D1 SQL migrations in `migrations/` (`0001`–`0005`) must be applied against `halaba-fc-db` via Wrangler/Cloudflare API/Dashboard.
   - Firestore Security Rules (`firestore.rules`) must be deployed to Firebase project `halabafc` separately (`firebase.json` is not stored in this repo).
2. **GitHub Pages Static Mirror (Optional Manual Trigger):**
   - `.github/workflows/deploy.yml` (`workflow_dispatch`) builds `npx vite build` and deploys `./dist` to GitHub Pages.
3. **Android Signed Release APK (`.github/workflows/android.yml`):**
   - Triggers on pushes to `main` (touching `src/**`, `public/**`, `android/**`, `capacitor.config.ts`, `package.json`, or the workflow itself), `v*.*.*` tags, or manual `workflow_dispatch`.
   - Builds web assets, runs `npx cap sync android`, prepares keystore (persistent secret or ephemeral fallback), runs `./gradlew assembleRelease`, verifies signature (`apksigner` / `jarsigner`), publishes a GitHub Release (`HalabaCityFC-v1.0-release.apk`), and commits `public/apk-manifest.json` + APK back to `main` (`[skip ci]`).
4. **Capgo Self-Hosted OTA (`.github/workflows/ota-release.yml`):**
   - Triggers on `main` pushes (`src/**`, `public/**`) or `workflow_dispatch`, packages `dist/` into `public/ota/dist.zip`, increments `public/update-check.json`, and commits back to `main` for Cloudflare Pages hosting.
5. **Firestore-to-D1 Sync Workflows:**
   - `.github/workflows/migrate-firestore-to-d1.yml` and `.github/workflows/import-firestore-to-d1.yml` (`workflow_dispatch`) perform read-only exports of 5 public collections (`matches`, `news`, `players`, `staff`, `sponsors`) from Firestore and upsert them into D1 (`halaba-fc-db`) without accessing payments, memberships, orders, donations, or user auth tables.

---

## 15. Release and Version Management

- **Web Package Version (`package.json`):** `1.0.0`.
- **Self-Hosted OTA Bundle Version (`public/update-check.json`):** Currently `1.0.56` (updated automatically by `.github/workflows/ota-release.yml` using `1.0.<github.run_number>`).
- **Android APK Versioning (`.github/workflows/android.yml` + `android/app/build.gradle`):** Uses Git tag (`v*.*.*`) when tag-triggered or `v1.0.<github.run_number>` on `main` pushes, setting `ANDROID_VERSION_CODE` and `ANDROID_VERSION_NAME`.
- **API Endpoint `/api/latest-apk`:** Resolves the newest non-draft release APK from GitHub Releases (preferring non-debug `.apk` assets) or `public/apk-manifest.json`, comparing publication timestamps.

---

## 16. Project Directory Overview

```text
.
├── .env.example                     # Non-secret environment variable template
├── .github/workflows/               # Android APK, Capgo OTA, GH Pages, Firestore->D1 workflows
├── android/                         # Capacitor Android native project (com.halabacityfc.app)
├── cf-lib/                          # Shared Cloudflare Worker modules (d1, auth, payments, cache, seo, sportsdb, rateLimit)
├── functions/                       # Cloudflare Pages Functions (_middleware.ts, sitemap.xml.ts, api/*)
├── migrations/                      # Non-destructive D1 SQL migrations (0001 through 0005)
├── public/                          # Static assets, _headers, robots.txt, manifest.json, offline.html, ota/, apk-manifest.json
├── scripts/                         # Static generator, Firebase admin claim CLI, security/payment/SEO verification scripts
├── src/
│   ├── App.tsx                      # Lazy-loaded page router, Chapa redirect verifier, Capacitor OTA ack
│   ├── firebase.ts                  # Firebase app/auth/firestore initialization
│   ├── context/ClubContext.tsx      # Unified state, D1/Firestore/IDB/static hydration, admin auth & CRUD
│   ├── components/                  # UI components, Chapa modals, QR cards, donation certificates, PWA install UI
│   ├── pages/                       # 11 views (Home, Fixtures, Standings, News, Membership, Shop, About, Contact, Verify, Admin, Sales)
│   ├── translations/                # Multilingual strings (en, am, om)
│   ├── types/                       # Shared TypeScript interfaces
│   ├── utils/                       # API client, sales memory auth, payment session, localization, IDB, URL/file validators
│   └── data/mockData.ts             # Bundled baseline club data & fallback dataset
├── server.ts                        # Local/standalone Express 5 + Vite parity server (in-memory storage)
├── capacitor.config.ts              # Capacitor app & Capgo OTA configuration
├── firebase-blueprint.json          # Firestore entity reference schema
├── firestore.rules                  # Cloud Firestore Security Rules
├── package.json                     # Dependencies & npm build/lint/capacitor scripts
├── tsconfig.json                    # TypeScript compiler configuration
└── vite.config.ts                   # Vite build, manual chunks & vite-plugin-pwa Workbox setup
```
