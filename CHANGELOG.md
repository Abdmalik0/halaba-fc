# Changelog

All notable verified changes and release baselines for **HALABA City FC** (`halaba-fc`) will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html):
- **MAJOR (`X.0.0`):** Breaking architectural, schema, API contract, or authentication changes.
- **MINOR (`1.X.0`):** Backward-compatible new features or capabilities.
- **PATCH (`1.0.X`):** Bug fixes, security patches, content updates, and maintenance.

> **Historical Completeness Notice:** This workspace snapshot does not contain a local `.git` repository or tag history. In accordance with repository documentation accuracy rules, historical release entries and unverified commit dates have not been reconstructed or invented. Below are only the verified version artifacts present directly in the repository.

---

## [Unreleased]

### Documentation
- Added comprehensive repository-verified project documentation: `README.md`, `AGENTS.md`, `CHANGELOG.md`, and `SECURITY.md`.

### Known Repository State & Snapshot Observations
- **`public/update-check.json`:** Records self-hosted Capgo OTA web bundle version `1.0.56` targeting `https://halabacitysc.com/ota/dist.zip`.
- **`.github/workflows/android.yml` & `android/app/build.gradle`:** Enforces permanent GitHub Actions keystore secrets, monotonic `versionCode`, and builds both signed release APKs (`HalabaCityFC-v1.0-release.apk`) and Play Store AAB bundles (`bundleRelease`), publishing GitHub Releases and refreshing `public/apk-manifest.json`.
- **`public/apk-manifest.json`:** Cleaned up to reference the signed `HalabaCityFC-v1.0-release.apk` release URL (removed stale debug APK metadata and deleted checked-in debug APK artifacts).
- **Cloudflare D1 Schema State (`migrations/`):**
  - `0001_public_club_tables.sql`: Non-destructive indexes across the 9 pre-existing public club tables (`matches`, `news_articles`, `players`, `staff`, `sponsors`, `club_settings`, `standings`, `standings_settings`, `standings_history`); documents absence of a `products` table in live `halaba-fc-db`.
  - `0002_payment_transactions.sql`: Adds `payment_transactions` ledger table for Chapa checkout & verification.
  - `0003_donation_certificates.sql`: Adds `donation_certificates` table with 1-to-1 uniqueness against verified donation payments.
  - `0004_sales_portal.sql`: Adds `sales_accounts`, `sales_sessions`, and `sales_notification_acks` for the isolated `/sales` portal.
  - `0005_clear_test_orders_donations_memberships.sql`: Clears test records from `sales_notification_acks`, `donation_certificates`, and `payment_transactions`.

---

## [1.0.0] — Verified Baseline Package Version (`package.json`)

> Exact initial release date is omitted because Git tag history is not present in the workspace snapshot.

### Verified Included Platform Capabilities
- **Web & PWA:** React 18 + Vite 5 + Tailwind CSS v4 multilingual portal (`en`, `am`, `om`), Workbox `vite-plugin-pwa` offline support, static JSON generation (`scripts/generate-static-data.ts`), and `IndexedDB` client caching.
- **Edge Backend & Database:** Cloudflare Pages Functions (`functions/`), Edge HTML/SEO middleware (`functions/_middleware.ts`, `cf-lib/seo.ts`), Edge cache & ETag invalidation (`cf-lib/cache.ts`), sliding-window rate limiting (`cf-lib/rateLimit.ts`), and Cloudflare D1 + Cloud Firestore integration.
- **Authentication & Role Separation:** Firebase Auth RS256 JWKS verification for Club Admins (`/admin`) and isolated PBKDF2-SHA256 + SHA-256 session token auth for Shop Sales Managers (`/sales`).
- **Payments & Verification:** Server-authoritative Chapa payment initialization/verification (`ETB`) for shop orders, tiered memberships with QR cards, and donations with verifiable appreciation certificates (`/verify-certificate`).
- **Mobile & OTA:** Capacitor `8.5.3` Android application (`com.halabacityfc.app`) with Gradle release signing support and `@capgo/capacitor-updater` OTA support.
