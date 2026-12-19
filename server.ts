import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  fetchOfficialHalabaFixtures,
  fetchOfficialSportsDbStandings,
  MatchFixtureRecord,
  toProxiedBadgeUrl,
} from './cf-lib/sportsdb';
import { isAuthorizedClubAdmin, isAuthorizedSalesUser, verifyFirebaseIdToken } from './cf-lib/firebaseAuth';
import {
  SALES_SESSION_TTL_MS,
  SALES_TOKEN_PREFIX,
  constantTimeEqualStrings,
  generateSalesBearerToken,
  hashSalesPassword,
  normalizeSalesUsername,
  sha256HexString,
  validateSalesPasswordStrength,
  verifySalesPassword,
} from './cf-lib/salesAuth';
import { cleanString, normalizeLocalizedText, sanitizeImageUrl, toDbBool } from './cf-lib/d1';
import { checkSlidingRateLimit } from './cf-lib/rateLimit';
import {
  applySeoToHtmlString,
  buildEdgeSeoOutput,
  generateDynamicSitemapXml,
  loadEdgeClubSnapshot,
  resolveEdgeRoute,
} from './cf-lib/seo';
import {
  ALLOWED_CURRENCY,
  CERTIFICATE_ID_REGEX,
  MAX_DONATION_ETB,
  MAX_SHOP_QUANTITY,
  MEMBERSHIP_TIER_PRICES,
  MIN_DONATION_ETB,
  MIN_SHOP_QUANTITY,
  amountsMatch,
  buildCertificateVerificationUrl,
  generateDonationCertificateId,
  generateServerTxRef,
  generateVerificationReference,
  isValidChapaCheckoutUrl,
  isValidChapaSecretKey,
  normalizeEtbAmount,
  normalizeMembershipTier,
  normalizePaymentType,
} from './cf-lib/payments';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface DevShopProduct {
  id: string;
  name: { en: string; am: string; om: string };
  description: { en: string; am: string; om: string };
  price: number;
  imageUrl: string;
  availableSizes: string[];
  category: 'JERSEY' | 'KIT' | 'ACCESSORY';
  inStock: boolean;
  featured: boolean;
}

const DEFAULT_DEV_SHOP_PRODUCTS: DevShopProduct[] = [
  {
    id: 'jersey-home-2026',
    name: {
      en: 'Official 2026/27 Home Jersey',
      am: 'ይፋዊ የ2026/27 የሜዳ ማሊያ (ቀይ እና አረንጓዴ)',
      om: 'Jeersii Seeraa 2026/27 Dirree (Diimaa & Magariisa)',
    },
    description: {
      en: 'The iconic scarlet red and emerald green shirt worn by Berberewochu in the Ethiopian Premier League.',
      am: 'በኢትዮጵያ ፕሪሚየር ሊግ በርበሬዎቹ የሚለብሱት ደማቅ ቀይና አረንጓዴ ማሊያ።',
      om: 'Jeersii seeraa Berberewochu Liigii Piriimeeraa Itoophiyaa keessatti uffatamu.',
    },
    price: 801,
    imageUrl: '/images/halaba_home_jersey_2026.webp',
    availableSizes: ['S', 'M', 'L', 'XL', 'XXL'],
    category: 'JERSEY',
    inStock: true,
    featured: true,
  },
  {
    id: 'jersey-away-2026',
    name: {
      en: 'Official 2026/27 Away Jersey',
      am: 'ይፋዊ የ2026/27 የውጪ ሜዳ ማሊያ (ነጭ)',
      om: 'Jeersii Seeraa 2026/27 Dirree Alaa (Adii)',
    },
    description: {
      en: 'Crisp white away jersey accented with Halaba red and emerald green dynamic sash.',
      am: 'ንጹህ ነጭ የውጪ ሜዳ ማሊያ ከቀይና አረንጓዴ የክለቡ ቀለማት ጋር።',
      om: 'Jeersii alaa adii bareedaa mallattoo diimaa fi magariisa Halabaan miidhagfame.',
    },
    price: 801,
    imageUrl: '/images/halaba_away_jersey_2026.webp',
    availableSizes: ['S', 'M', 'L', 'XL', 'XXL'],
    category: 'JERSEY',
    inStock: true,
    featured: true,
  },
  {
    id: 'jersey-third-2026',
    name: {
      en: 'Official 2026/27 Third Kit (Onyx Edition)',
      am: 'የ2026/27 ልዩ ነጭ ማሊያ (ኦኒክስ ኤዲሽን)',
      om: 'Jeersii Addaa 2026/27 Gurraacha',
    },
    description: {
      en: 'Limited edition midnight onyx match jersey featuring glowing emerald green piping.',
      am: 'ውሱን እትም ያለው ጥቁርና አረንጓዴ ማሊያ።',
      om: 'Jeersii daangeffamee qophaa’e gurraachaa fi magariisa calaqqisu qabu.',
    },
    price: 901,
    imageUrl: '/images/halaba_third_jersey_2026.webp',
    availableSizes: ['M', 'L', 'XL'],
    category: 'JERSEY',
    inStock: true,
    featured: true,
  },
  {
    id: 'scarf-berbere-pride',
    name: {
      en: 'Berberewochu Supporter Knit Scarf',
      am: 'የበርበሬዎቹ ደጋፊዎች ሹራብ ሻርፕ',
      om: 'Hagooggii Deggartoota Berberewochu',
    },
    description: {
      en: 'Double-sided woven jacquard acrylic fan scarf with fringed edges.',
      am: 'ባለ ሁለት ገጽ የሀላባ ከተማ ደጋፊዎች ሻርፕ።',
      om: 'Hagooggii bareedaa deggartoota Halabaa.',
    },
    price: 650,
    imageUrl: 'https://images.unsplash.com/photo-1520903920243-00d872a2d1c9?auto=format&fit=crop&w=800&q=80',
    availableSizes: ['One Size'],
    category: 'ACCESSORY',
    inStock: true,
    featured: false,
  },
  {
    id: 'jacket-anthem-pro',
    name: {
      en: 'Halaba Anthem Warm-Up Jacket',
      am: 'የሀላባ ከተማ ሞቃት የስፖርት ጃኬት',
      om: 'Jaakkeettii Shaakalaa Halabaa',
    },
    description: {
      en: 'Official player walkout anthem jacket with full zip and water-repellent finish.',
      am: 'ተጫዋቾች ወደ ሜዳ ሲገቡ የሚለብሱት ኦፊሴላዊ ሞቃት ጃኬት።',
      om: 'Jaakkeettii taphattoonni yeroo dirreetti seenan uffatan.',
    },
    price: 2400,
    imageUrl: 'https://images.unsplash.com/photo-1548883354-7622d03aca27?auto=format&fit=crop&w=800&q=80',
    availableSizes: ['S', 'M', 'L', 'XL'],
    category: 'KIT',
    inStock: true,
    featured: false,
  },
];

const devProductsCatalog = new Map<string, DevShopProduct>(
  DEFAULT_DEV_SHOP_PRODUCTS.map((p) => [p.id, p])
);

interface DevSalesAccount {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

interface DevSalesSession {
  tokenHash: string;
  accountId: string;
  username: string;
  displayName: string;
  expiresAt: string;
}

const devSalesAccounts = new Map<string, DevSalesAccount>();
const devSalesSessions = new Map<string, DevSalesSession>();
const devSalesNotificationAcks = new Map<string, string>(); // orderId -> acknowledgedAt ISO

interface PendingTransaction {
  id: string;
  tx_ref: string;
  amount: number | string;
  tier: string;
  type: 'MEMBERSHIP' | 'SHOP_ORDER' | 'DONATION';
  fullName: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  cityOrRegion: string;
  dateOfBirth?: string;
  gender?: string;
  preferredLanguage?: string;
  photoUrl?: string;
  shopOrderDetails?: {
    itemId: string;
    itemName: string;
    quantity: number;
    size: string;
    streetAddress: string;
    city: string;
    subcityOrRegion: string;
  };
  donationDetails?: {
    purpose: string;
    supporterName: string;
  };
  status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
  fulfillmentStatus?: 'DELIVERED';
  referenceNumber?: string;
  certificateId?: string;
  paymentMethod?: string;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  isSandbox: boolean;
  verifyToken: string;
  chapaData?: any;
}

const MAX_PENDING_TRANSACTIONS = 5000;

// In-memory registry of transactions
const pendingTransactions = new Map<string, PendingTransaction>();

function storePendingTransaction(txRef: string, record: PendingTransaction): void {
  if (pendingTransactions.size >= MAX_PENDING_TRANSACTIONS) {
    const oldestKey = pendingTransactions.keys().next().value;
    if (oldestKey) {
      pendingTransactions.delete(oldestKey);
    }
  }
  pendingTransactions.set(txRef, record);
}

function safeTokenMatch(provided: unknown, expected: string): boolean {
  if (typeof provided !== 'string' || !provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const PRODUCTION_CORS_ORIGIN_PATTERNS: RegExp[] = [
  /^https:\/\/(www\.)?halabacitysc\.com$/i,
  /^https:\/\/([a-z0-9-]+\.)?halaba-fc\.pages\.dev$/i,
  /^https:\/\/halaba-fc\.pages\.dev$/i,
  /^https:\/\/abdmalik0\.github\.io$/i,
  /^capacitor:\/\/localhost$/i,
  /^ionic:\/\/localhost$/i,
];

const DEV_CORS_ORIGIN_PATTERNS: RegExp[] = [
  /^https?:\/\/localhost(:\d+)?$/i,
  /^https?:\/\/127\.0\.0\.1(:\d+)?$/i,
  /^https:\/\/[a-z0-9-]+\.europe-west2\.run\.app$/i,
  /^https:\/\/ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i,
];

function isExpressProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production';
}

function allowExpressDevOrigins(): boolean {
  return !isExpressProductionEnv() || process.env.ALLOW_DEV_ORIGINS === 'true';
}

function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) return true;
  if (PRODUCTION_CORS_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin))) {
    return true;
  }
  if (allowExpressDevOrigins() && DEV_CORS_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin))) {
    return true;
  }
  return false;
}

function resolveSafeCallbackBaseUrl(req: Request, port: number): string {
  const configuredBase = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  if (configuredBase && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(configuredBase)) {
    return configuredBase;
  }

  const rawHost = String(req.get('host') || '').trim();
  const isProdHost =
    /^(?:www\.)?halabacitysc\.com$/i.test(rawHost) ||
    /^(?:[a-z0-9-]+\.)?halaba-fc\.pages\.dev$/i.test(rawHost);
  const isDevHost =
    allowExpressDevOrigins() &&
    (/^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/i.test(rawHost) ||
      /^ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(rawHost) ||
      /^[a-z0-9-]+\.europe-west2\.run\.app$/i.test(rawHost));

  if (!isProdHost && !isDevHost) {
    return isExpressProductionEnv() ? 'https://halabacitysc.com' : `http://localhost:${port}`;
  }

  const isLocal = /^(?:localhost|127\.0\.0\.1)/i.test(rawHost);
  const proto = isLocal && req.headers['x-forwarded-proto'] !== 'https' ? 'http' : 'https';
  return `${proto}://${rawHost}`;
}

function createExpressRateLimiter(scope: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const rawForwarded = String(req.headers['x-forwarded-for'] || '');
    const clientIp = rawForwarded.split(',')[0]?.trim() || req.ip || 'local';
    const result = checkSlidingRateLimit(`express:${scope}:${clientIp}`, maxRequests, windowMs);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: 'Too many requests. Please try again in a moment.',
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
    return next();
  };
}

async function isAdminBearerRequest(
  req: Request
): Promise<{ ok: boolean; status: number; error?: string; email?: string }> {
  const rawAuth = req.headers.authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  if (!authHeader) {
    return { ok: false, status: 401, error: 'Authentication required. Missing Authorization header.' };
  }
  const match = String(authHeader).match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Invalid Authorization header format.' };
  }
  if (match[1].startsWith(SALES_TOKEN_PREFIX)) {
    return { ok: false, status: 403, error: 'Forbidden: Sales accounts cannot access Club Administrator endpoints.' };
  }
  try {
    const verified = await verifyFirebaseIdToken(match[1]);
    if (!verified.ok || !verified.user) {
      return { ok: false, status: 401, error: verified.reason || 'Invalid Firebase ID token.' };
    }
    if (!isAuthorizedClubAdmin(verified.user)) {
      return { ok: false, status: 403, error: 'Forbidden: Administrator privileges are required.' };
    }
    return { ok: true, status: 200, email: verified.user.email || verified.user.uid };
  } catch {
    return { ok: false, status: 401, error: 'Token verification failed.' };
  }
}

async function requireExpressAdminAuth(req: Request, res: Response, next: NextFunction) {
  const result = await isAdminBearerRequest(req);
  if (!result.ok) {
    return res.status(result.status).json({
      success: false,
      error: result.error,
    });
  }
  (req as any).adminActorEmail = result.email || 'admin';
  return next();
}

async function resolveExpressShopManager(req: Request): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  actor?: { id: string; username: string; displayName: string; role: 'ADMIN' | 'SALES'; expiresAt?: string };
}> {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return { ok: false, status: 401, error: 'Authentication required. Missing Authorization header.' };
  }
  const match = String(authHeader).match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Invalid Authorization header format.' };
  }
  const token = match[1];

  if (token.startsWith(SALES_TOKEN_PREFIX)) {
    const tokenHash = await sha256HexString(token);
    const sess = devSalesSessions.get(tokenHash);
    if (!sess) {
      return { ok: false, status: 401, error: 'Sales session has expired or been signed out.' };
    }
    const now = new Date().toISOString();
    if (sess.expiresAt <= now) {
      devSalesSessions.delete(tokenHash);
      return { ok: false, status: 401, error: 'Sales session expired. Please sign in again.' };
    }
    if (sess.accountId !== 'env-sales') {
      const account = devSalesAccounts.get(sess.accountId);
      if (!account || !account.isActive) {
        devSalesSessions.delete(tokenHash);
        return { ok: false, status: 403, error: 'Sales account is disabled or removed.' };
      }
      return {
        ok: true,
        status: 200,
        actor: {
          id: account.id,
          username: account.username,
          displayName: account.displayName,
          role: 'SALES',
          expiresAt: sess.expiresAt,
        },
      };
    }
    return {
      ok: true,
      status: 200,
      actor: {
        id: sess.accountId,
        username: sess.username,
        displayName: sess.displayName,
        role: 'SALES',
        expiresAt: sess.expiresAt,
      },
    };
  }

  try {
    const verified = await verifyFirebaseIdToken(token);
    if (!verified.ok || !verified.user) {
      return { ok: false, status: 401, error: verified.reason || 'Invalid authentication token.' };
    }
    if (isAuthorizedClubAdmin(verified.user)) {
      const email = verified.user.email || verified.user.uid;
      return {
        ok: true,
        status: 200,
        actor: { id: verified.user.uid, username: email, displayName: email, role: 'ADMIN' },
      };
    }
    if (
      isAuthorizedSalesUser(verified.user, {
        SALES_EMAILS: process.env.SALES_EMAILS,
      } as any)
    ) {
      const email = verified.user.email || verified.user.uid;
      return {
        ok: true,
        status: 200,
        actor: { id: verified.user.uid, username: email, displayName: email, role: 'SALES' },
      };
    }
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: Shop Sales Manager or Administrator privileges are required.',
    };
  } catch {
    return { ok: false, status: 401, error: 'Token verification failed.' };
  }
}

async function requireExpressShopManagerAuth(req: Request, res: Response, next: NextFunction) {
  const result = await resolveExpressShopManager(req);
  if (!result.ok || !result.actor) {
    return res.status(result.status).json({
      success: false,
      error: result.error,
    });
  }
  (req as any).shopActor = result.actor;
  return next();
}

// Parse command-line flags (--port, -p, --host)
const cliArgs = process.argv.slice(2);
let cliPort: number | undefined;
let cliHost: string | undefined;
for (let i = 0; i < cliArgs.length; i++) {
  if (cliArgs[i] === '--port' || cliArgs[i] === '-p') {
    cliPort = parseInt(cliArgs[i + 1], 10);
  }
  if (cliArgs[i] === '--host') {
    cliHost = cliArgs[i + 1];
  }
}

// Global safety guards to prevent dev server crash
process.on('uncaughtException', (err) => {
  console.error('[Server Uncaught Exception]:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Server Unhandled Rejection]:', reason);
});

async function startServer() {
  const app = express();
  const PORT = cliPort || (process.env.PORT ? parseInt(process.env.PORT, 10) : 3000);
  const HOST = cliHost || process.env.HOST || '0.0.0.0';

  app.disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self)');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        if (isAllowedCorsOrigin(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const paymentRateLimit = createExpressRateLimiter('payment', 30, 60_000);
  const publicProxyRateLimit = createExpressRateLimiter('proxy', 120, 60_000);

  // Serve static assets from public folder under root and subpaths
  app.use(express.static(path.join(__dirname, 'public')));
  app.use('/halaba-fc', express.static(path.join(__dirname, 'public')));
  app.use('/images', express.static(path.join(__dirname, 'public', 'images')));
  app.use('/halaba-fc/images', express.static(path.join(__dirname, 'public', 'images')));

  const CHAPA_SECRET_KEY = process.env.CHAPA_SECRET_KEY || '';
  const isChapaConfigured = isValidChapaSecretKey(CHAPA_SECRET_KEY);
  const allowSandboxMode = !isExpressProductionEnv() && !isChapaConfigured;

  // Cache for GitHub APK release resolution (1 minute TTL)
  let cachedApkInfo: {
    downloadUrl: string;
    fileName: string;
    version: string;
    sizeBytes: number;
    sizeFormatted: string;
    publishedAt: string;
    source: 'github-release' | 'github-actions-manifest' | 'fallback';
    cachedAt: number;
    githubAssetApiUrl?: string;
  } | null = null;
  let cachedApkKey = '';

  // Free Over-The-Air Live Update endpoint for CapacitorUpdater
  app.get(['/api/update-check', '/update-check.json'], (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Content-Type', 'application/json');

    try {
      const filePath = path.join(__dirname, 'public', 'update-check.json');
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        return res.send(raw);
      }
    } catch (e) {
      console.warn('[UpdateCheck] Failed reading update-check.json from disk:', e);
    }

    return res.json({
      version: '1.0.14',
      url: 'https://github.com/Abdmalik0/halaba-fc/releases/download/v1.0.14/dist.zip',
    });
  });

  /**
   * GET /api/latest-apk
   * Queries GitHub Releases for the latest .apk file from Abdmalik0/halaba-fc
   * (with optional GITHUB_TOKEN for private repos) and compares/falls back to
   * public/apk-manifest.json. Supports ?download=1 to redirect or stream APK.
   */
  app.get('/api/latest-apk', async (req: Request, res: Response) => {
    const shouldDownload = req.query.download === '1' || req.query.download === 'true';
    const forceRefresh = req.query.refresh === '1';
    const now = Date.now();
    const repo = (process.env.GITHUB_REPO || 'Abdmalik0/halaba-fc').trim();
    const githubToken = process.env.GITHUB_TOKEN?.trim() || undefined;
    const protocol = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
    const host = req.get('host') || 'localhost:3000';
    const origin = `${protocol}://${host}`;
    const cacheKey = `${origin}|${repo}|${Boolean(githubToken)}`;

    const toTimestamp = (v?: string) => {
      const t = v ? Date.parse(v) : 0;
      return Number.isFinite(t) ? t : 0;
    };

    const sendApkResponse = async (
      apk: NonNullable<typeof cachedApkInfo>,
      fromCache = false
    ) => {
      if (shouldDownload) {
        if (apk.githubAssetApiUrl && githubToken) {
          try {
            const assetRes = await fetch(apk.githubAssetApiUrl, {
              headers: {
                Authorization: `Bearer ${githubToken}`,
                'User-Agent': 'HalabaCityFC-App',
                Accept: 'application/octet-stream',
              },
              redirect: 'follow',
            });
            if (assetRes.ok && assetRes.body) {
              res.setHeader(
                'Content-Type',
                assetRes.headers.get('content-type') || 'application/vnd.android.package-archive'
              );
              res.setHeader(
                'Content-Disposition',
                `attachment; filename="${apk.fileName.replace(/"/g, '')}"`
              );
              const contentLength = assetRes.headers.get('content-length');
              if (contentLength) {
                res.setHeader('Content-Length', contentLength);
              }
              const buffer = Buffer.from(await assetRes.arrayBuffer());
              return res.status(200).send(buffer);
            }
          } catch (err: any) {
            console.warn('[LatestAPK] Failed streaming private GitHub APK asset:', err?.message || err);
          }
          const localReleaseApk = path.join(__dirname, 'public', 'HalabaCityFC-v1.0-release.apk');
          if (fs.existsSync(localReleaseApk)) {
            return res.redirect('/HalabaCityFC-v1.0-release.apk');
          }
          return res.redirect(`https://github.com/${repo}/releases/latest`);
        }
        return res.redirect(apk.downloadUrl);
      }

      const { githubAssetApiUrl: _internalAssetUrl, ...publicApk } = apk;
      return res.json({
        success: true,
        ...publicApk,
        ...(fromCache ? { fromCache: true } : {}),
      });
    };

    if (!forceRefresh && cachedApkInfo && cachedApkKey === cacheKey && now - cachedApkInfo.cachedAt < 60 * 1000) {
      return sendApkResponse(cachedApkInfo, true);
    }

    let githubApk: typeof cachedApkInfo = null;
    try {
      const ghHeaders: Record<string, string> = {
        'User-Agent': 'HalabaCityFC-App',
        Accept: 'application/vnd.github+json',
      };
      if (githubToken) {
        ghHeaders.Authorization = `Bearer ${githubToken}`;
      }

      const ghRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=10`, {
        headers: ghHeaders,
      });

      if (ghRes.ok) {
        const releases = await ghRes.json();
        let isPrivateRepo = false;
        if (githubToken) {
          try {
            const repoRes = await fetch(`https://api.github.com/repos/${repo}`, { headers: ghHeaders });
            if (repoRes.ok) {
              const repoMeta: any = await repoRes.json();
              isPrivateRepo = Boolean(repoMeta?.private);
            }
          } catch {
            isPrivateRepo = true;
          }
        }

        if (Array.isArray(releases) && releases.length > 0) {
          for (const rel of releases) {
            if (rel?.draft) continue;
            const apkAssets = Array.isArray(rel.assets)
              ? rel.assets.filter(
                  (a: any) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk')
                )
              : [];
            const apkAsset =
              apkAssets.find((a: any) => !a.name.toLowerCase().includes('debug')) || apkAssets[0];

            if (apkAsset && typeof apkAsset.browser_download_url === 'string') {
              const sizeMB = (apkAsset.size / (1024 * 1024)).toFixed(1);
              const useProxy = Boolean(githubToken && isPrivateRepo && apkAsset.url);
              githubApk = {
                downloadUrl: useProxy
                  ? `${origin}/api/latest-apk?download=1`
                  : apkAsset.browser_download_url,
                fileName: apkAsset.name,
                version: rel.tag_name || rel.name || 'latest',
                sizeBytes: apkAsset.size,
                sizeFormatted: `${sizeMB} MB`,
                publishedAt: apkAsset.updated_at || rel.published_at || rel.created_at || new Date().toISOString(),
                source: 'github-release',
                cachedAt: now,
                ...(useProxy ? { githubAssetApiUrl: apkAsset.url } : {}),
              };
              break;
            }
          }
        }
      } else {
        console.warn(`[LatestAPK] GitHub API returned status ${ghRes.status}`);
      }
    } catch (err: any) {
      console.warn('[LatestAPK] Error fetching GitHub releases:', err.message);
    }

    let manifestApk: typeof cachedApkInfo = null;
    try {
      const manifestPath = path.join(__dirname, 'public', 'apk-manifest.json');
      if (fs.existsSync(manifestPath)) {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
        const fileName =
          typeof manifest?.fileName === 'string' && manifest.fileName.trim()
            ? manifest.fileName.trim()
            : 'HalabaCityFC-v1.0-release.apk';
        const rawDownloadUrl =
          typeof manifest?.downloadUrl === 'string' && manifest.downloadUrl.trim()
            ? manifest.downloadUrl.trim()
            : '';

        if (
          !fileName.toLowerCase().includes('debug') &&
          !rawDownloadUrl.toLowerCase().includes('debug')
        ) {
          const downloadUrl = rawDownloadUrl
            ? rawDownloadUrl.startsWith('http')
              ? rawDownloadUrl
              : `${origin}${rawDownloadUrl.startsWith('/') ? rawDownloadUrl : `/${rawDownloadUrl}`}`
            : `${origin}/${fileName}`;
          const sizeBytes =
            typeof manifest?.sizeBytes === 'number' && manifest.sizeBytes > 0
              ? manifest.sizeBytes
              : 0;
          manifestApk = {
            downloadUrl,
            fileName,
            version:
              typeof manifest?.version === 'string' && manifest.version.trim()
                ? manifest.version.trim()
                : 'latest',
            sizeBytes,
            sizeFormatted:
              typeof manifest?.sizeFormatted === 'string' && manifest.sizeFormatted.trim()
                ? manifest.sizeFormatted.trim()
                : sizeBytes > 0
                ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                : 'Release APK',
            publishedAt:
              typeof manifest?.publishedAt === 'string' && manifest.publishedAt.trim()
                ? manifest.publishedAt.trim()
                : new Date(0).toISOString(),
            source: 'github-actions-manifest',
            cachedAt: now,
          };
        }
      }
    } catch (err: any) {
      console.warn('[LatestAPK] Error reading local apk-manifest.json:', err?.message || err);
    }

    const localReleaseApkPath = path.join(__dirname, 'public', 'HalabaCityFC-v1.0-release.apk');
    const fallbackDownloadUrl = fs.existsSync(localReleaseApkPath)
      ? `${origin}/HalabaCityFC-v1.0-release.apk`
      : `https://github.com/${repo}/releases/latest/download/HalabaCityFC-v1.0-release.apk`;

    const defaultApk: NonNullable<typeof cachedApkInfo> = {
      downloadUrl: fallbackDownloadUrl,
      fileName: 'HalabaCityFC-v1.0-release.apk',
      version: 'latest',
      sizeBytes: 0,
      sizeFormatted: 'Release APK',
      publishedAt: new Date(0).toISOString(),
      source: 'fallback',
      cachedAt: now,
    };

    let finalApk = defaultApk;
    if (githubApk && manifestApk) {
      finalApk =
        toTimestamp(githubApk.publishedAt) >= toTimestamp(manifestApk.publishedAt)
          ? githubApk
          : manifestApk;
    } else if (githubApk) {
      finalApk = githubApk;
    } else if (manifestApk) {
      finalApk = manifestApk;
    }

    cachedApkInfo = finalApk;
    cachedApkKey = cacheKey;
    return sendApkResponse(finalApk, false);
  });

  async function resolveExpressAuthoritativeProduct(
    itemId: string
  ): Promise<{ ok: true; name: string; price: number } | { ok: false; status: number; error: string }> {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(itemId)) {
      return { ok: false, status: 400, error: 'Invalid shop product ID format.' };
    }

    const projectId = (process.env.VITE_FIREBASE_PROJECT_ID || 'halabafc').trim();
    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/products/${encodeURIComponent(itemId)}`;

    try {
      const docRes = await fetch(docUrl, { method: 'GET', headers: { Accept: 'application/json' } });
      if (docRes.ok) {
        const docJson = (await docRes.json()) as any;
        const fields = docJson?.fields;
        if (fields) {
          const inStock = fields.inStock?.booleanValue !== undefined ? Boolean(fields.inStock.booleanValue) : true;
          if (!inStock) {
            return { ok: false, status: 400, error: 'Selected shop product is currently out of stock.' };
          }
          const rawPrice =
            typeof fields.price?.doubleValue === 'number'
              ? fields.price.doubleValue
              : fields.price?.integerValue !== undefined
              ? Number(fields.price.integerValue)
              : NaN;
          const price = normalizeEtbAmount(rawPrice);
          if (price !== null && price > 0) {
            const name =
              fields.name?.stringValue ||
              fields.name?.mapValue?.fields?.en?.stringValue ||
              'Halaba FC Merchandise';
            return { ok: true, name: String(name), price };
          }
        }
      }
    } catch {
      // Fall through to local catalog only when in local sandbox mode
    }

    if (allowSandboxMode && devProductsCatalog.has(itemId)) {
      const devProd = devProductsCatalog.get(itemId)!;
      if (!devProd.inStock) {
        return { ok: false, status: 400, error: 'Selected shop product is currently out of stock.' };
      }
      return {
        ok: true,
        name: devProd.name.en || 'Halaba FC Merchandise',
        price: devProd.price,
      };
    }

    return {
      ok: false,
      status: 404,
      error: 'Unknown or unconfigured shop product.',
    };
  }

  /**
   * POST /api/initialize-payment
   * Initializes a Chapa transaction for membership, jersey shop checkout, or supporter donation.
   */
  app.post('/api/initialize-payment', paymentRateLimit, async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const resolvedType = normalizePaymentType(body.type ?? body.paymentType);
      if (!resolvedType) {
        return res.status(400).json({
          success: false,
          error: 'Invalid or missing payment type. Allowed types: SHOP_ORDER, DONATION, MEMBERSHIP.',
        });
      }

      if (body.currency !== undefined && body.currency !== null && body.currency !== '') {
        if (String(body.currency).trim().toUpperCase() !== ALLOWED_CURRENCY) {
          return res.status(400).json({
            success: false,
            error: 'Unsupported currency. Only ETB is accepted.',
          });
        }
      }

      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
      const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const cleanPhone = rawPhone.replace(/[^\d+]/g, '');
      const digitCount = cleanPhone.replace(/\D/g, '').length;

      if (fullName.length < 2 || digitCount < 8 || digitCount > 15) {
        return res.status(400).json({
          success: false,
          error: 'Full name and a valid phone number are required.',
        });
      }

      const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';
      if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid email address format.',
        });
      }

      const safePhotoUrl = body.photoUrl ? sanitizeImageUrl(body.photoUrl, 900000) : '';
      if (body.photoUrl && safePhotoUrl === null) {
        return res.status(400).json({
          success: false,
          error: 'Invalid member photo format.',
        });
      }

      const hasClientAmount =
        body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== '';
      const parsedClientAmount = hasClientAmount ? normalizeEtbAmount(body.amount) : null;
      if (hasClientAmount && parsedClientAmount === null) {
        return res.status(400).json({
          success: false,
          error: 'Invalid payment amount. Must be a positive ETB number.',
        });
      }

      let expectedAmount = 0;
      let resolvedTier = 'STANDARD';
      let normalizedShopDetails: PendingTransaction['shopOrderDetails'];
      let normalizedDonationDetails: PendingTransaction['donationDetails'];
      let paymentTitle = '';
      let paymentDesc = '';

      if (resolvedType === 'MEMBERSHIP') {
        const normalizedTier = normalizeMembershipTier(body.tier ?? body.membershipTier);
        if (!normalizedTier) {
          return res.status(400).json({
            success: false,
            error: 'Invalid membership tier. Allowed tiers: SUPPORTER, STANDARD, PREMIUM.',
          });
        }
        resolvedTier = normalizedTier;
        expectedAmount = MEMBERSHIP_TIER_PRICES[normalizedTier];
        if (parsedClientAmount !== null && !amountsMatch(parsedClientAmount, expectedAmount)) {
          return res.status(400).json({
            success: false,
            error: `Membership fee for ${normalizedTier} must be ${expectedAmount} ETB.`,
          });
        }
        paymentTitle = `Halaba FC ${normalizedTier} Membership`;
        paymentDesc = `Official membership registration fee (${expectedAmount} ETB)`;
      } else if (resolvedType === 'DONATION') {
        if (
          parsedClientAmount === null ||
          parsedClientAmount < MIN_DONATION_ETB ||
          parsedClientAmount > MAX_DONATION_ETB
        ) {
          return res.status(400).json({
            success: false,
            error: `A valid donation amount between ${MIN_DONATION_ETB} and ${MAX_DONATION_ETB} ETB is required.`,
          });
        }
        expectedAmount = parsedClientAmount;
        const purpose =
          (typeof body.donationDetails?.purpose === 'string' && body.donationDetails.purpose.trim()) ||
          (typeof body.purpose === 'string' && body.purpose.trim()) ||
          'General Club Support';
        normalizedDonationDetails = {
          purpose: purpose.slice(0, 160),
          supporterName: fullName.slice(0, 160),
        };
        paymentTitle = 'Halaba City FC Supporter Donation';
        paymentDesc = `Club Donation: ${normalizedDonationDetails.purpose} (${expectedAmount} ETB)`;
      } else {
        const shopObj =
          body.shopOrderDetails && typeof body.shopOrderDetails === 'object' ? body.shopOrderDetails : {};
        const itemId = typeof (shopObj.itemId ?? body.itemId) === 'string'
          ? String(shopObj.itemId ?? body.itemId).trim()
          : '';
        if (!itemId) {
          return res.status(400).json({
            success: false,
            error: 'A valid shop itemId is required for shop orders.',
          });
        }
        const qty = Number(shopObj.quantity ?? body.quantity ?? 1);
        if (!Number.isInteger(qty) || qty < MIN_SHOP_QUANTITY || qty > MAX_SHOP_QUANTITY) {
          return res.status(400).json({
            success: false,
            error: `Quantity must be a whole number between ${MIN_SHOP_QUANTITY} and ${MAX_SHOP_QUANTITY}.`,
          });
        }

        const productLookup = await resolveExpressAuthoritativeProduct(itemId);
        if (productLookup.ok === false) {
          return res.status(productLookup.status).json({
            success: false,
            error: productLookup.error,
          });
        }

        expectedAmount = Math.round(productLookup.price * qty * 100) / 100;
        if (parsedClientAmount !== null && !amountsMatch(parsedClientAmount, expectedAmount)) {
          return res.status(400).json({
            success: false,
            error: 'Submitted order total does not match authoritative product price and quantity.',
          });
        }

        const size = typeof shopObj.size === 'string' && shopObj.size.trim() ? shopObj.size.trim() : 'Standard';
        const city =
          (typeof shopObj.city === 'string' && shopObj.city.trim()) ||
          (typeof body.cityOrRegion === 'string' && body.cityOrRegion.trim()) ||
          'Halaba Kulito';
        normalizedShopDetails = {
          itemId,
          itemName: productLookup.name,
          quantity: qty,
          size: size.slice(0, 32),
          streetAddress: typeof shopObj.streetAddress === 'string' ? shopObj.streetAddress.trim().slice(0, 240) : '',
          city: city.slice(0, 120),
          subcityOrRegion:
            typeof shopObj.subcityOrRegion === 'string' && shopObj.subcityOrRegion.trim()
              ? shopObj.subcityOrRegion.trim().slice(0, 120)
              : city.slice(0, 120),
        };
        paymentTitle = `Halaba FC Shop: ${productLookup.name}`.slice(0, 50);
        paymentDesc = `Merchandise order: ${productLookup.name} (Size: ${size}, Qty: ${qty}) - ${expectedAmount} ETB`;
      }

      const nameParts = fullName.split(/\s+/);
      const firstName = (nameParts[0] || 'Halaba').slice(0, 80);
      const lastName = (nameParts.slice(1).join(' ') || 'Supporter').slice(0, 80);

      const txRef = generateServerTxRef(resolvedType);
      const userEmail = rawEmail || `supporter-${txRef.slice(-8)}@halabacitysc.com`;
      const baseUrl = resolveSafeCallbackBaseUrl(req, PORT);

      const chapaPayload = {
        amount: String(expectedAmount),
        currency: ALLOWED_CURRENCY,
        email: userEmail,
        first_name: firstName,
        last_name: lastName,
        phone_number: cleanPhone,
        tx_ref: txRef,
        callback_url: `${baseUrl}/api/verify-payment/${encodeURIComponent(txRef)}`,
        return_url: `${baseUrl}/?tx_ref=${encodeURIComponent(txRef)}&payment_completed=true&payment_type=${encodeURIComponent(resolvedType)}`,
        'customization[title]': paymentTitle,
        'customization[description]': paymentDesc,
      };

      console.log(`[Chapa Init] Initializing ${resolvedType} payment for tx_ref=${txRef}, amount=${expectedAmount} ETB`);

      let checkoutUrl = '';
      let isSandbox = false;
      let chapaResponseData: any = null;

      if (isChapaConfigured) {
        try {
          const chapaRes = await fetch('https://api.chapa.co/v1/transaction/initialize', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${CHAPA_SECRET_KEY}`,
            },
            body: JSON.stringify(chapaPayload),
          });

          const chapaJson = await chapaRes.json();

          if (
            chapaRes.ok &&
            chapaJson.status === 'success' &&
            isValidChapaCheckoutUrl(chapaJson.data?.checkout_url)
          ) {
            checkoutUrl = chapaJson.data.checkout_url;
            chapaResponseData = chapaJson.data;
          } else {
            return res.status(502).json({
              success: false,
              error: 'Payment gateway rejected initialization request. Please try again.',
            });
          }
        } catch {
          return res.status(502).json({
            success: false,
            error: 'Unable to reach Chapa payment gateway. Please try again later.',
          });
        }
      } else {
        if (!allowSandboxMode) {
          return res.status(503).json({
            success: false,
            error: 'Chapa payment gateway is not configured on the server.',
          });
        }
        isSandbox = true;
        checkoutUrl = `/?chapa_modal=1&tx_ref=${txRef}&amount=${encodeURIComponent(String(expectedAmount))}&type=${encodeURIComponent(resolvedType)}&tier=${encodeURIComponent(resolvedTier)}`;
      }

      const verifyToken = crypto.randomUUID();
      const now = new Date().toISOString();

      const transactionRecord: PendingTransaction = {
        id: crypto.randomUUID(),
        tx_ref: txRef,
        amount: String(expectedAmount),
        tier: resolvedTier,
        type: resolvedType,
        fullName: fullName.slice(0, 160),
        firstName,
        lastName,
        email: userEmail.slice(0, 160),
        phone: cleanPhone.slice(0, 32),
        cityOrRegion: String(
          normalizedShopDetails?.city || body.cityOrRegion || 'Halaba Kulito'
        ).slice(0, 120),
        dateOfBirth: typeof body.dateOfBirth === 'string' ? body.dateOfBirth.slice(0, 32) : '',
        gender: typeof body.gender === 'string' ? body.gender.slice(0, 32) : '',
        preferredLanguage:
          typeof body.preferredLanguage === 'string' ? body.preferredLanguage.slice(0, 16) : 'en',
        photoUrl: safePhotoUrl || '',
        shopOrderDetails: normalizedShopDetails,
        donationDetails: normalizedDonationDetails,
        status: 'PENDING',
        isSandbox,
        verifyToken,
        createdAt: now,
        updatedAt: now,
        chapaData: chapaResponseData,
      };

      storePendingTransaction(txRef, transactionRecord);

      return res.json({
        success: true,
        checkout_url: checkoutUrl,
        tx_ref: txRef,
        verify_token: verifyToken,
        amount: String(expectedAmount),
        expectedAmount,
        currency: ALLOWED_CURRENCY,
        paymentType: resolvedType,
        type: resolvedType,
        ...(resolvedType === 'MEMBERSHIP' ? { tier: resolvedTier } : {}),
        isSandbox,
        message: 'Payment initialized successfully. Complete payment on Chapa to verify.',
      });
    } catch (error: any) {
      console.error('[Error in /api/initialize-payment]:', error);
      return res.status(500).json({
        success: false,
        error: 'Failed to initialize payment with Chapa',
      });
    }
  });

  /**
   * GET & POST /api/verify-payment/:tx_ref
   */
  const handleVerify = async (txRefRaw: string, req: Request, res: Response) => {
    const txRef = typeof txRefRaw === 'string' ? txRefRaw.trim() : '';
    if (!txRef || !/^[a-zA-Z0-9_-]{8,100}$/.test(txRef)) {
      return res.status(400).json({
        success: false,
        verified: false,
        error: 'Invalid or missing transaction reference (tx_ref).',
      });
    }

    const transaction = pendingTransactions.get(txRef);
    if (!transaction) {
      return res.status(404).json({
        success: false,
        verified: false,
        error: 'Transaction not found for the supplied reference.',
      });
    }

    const providedToken =
      (typeof req.body?.verify_token === 'string' && req.body.verify_token) ||
      (typeof req.headers['x-verify-token'] === 'string' && req.headers['x-verify-token']) ||
      (typeof req.query.token === 'string' && req.query.token) ||
      '';
    const hasSessionToken = safeTokenMatch(providedToken, transaction.verifyToken);
    const hasAdminAuth = !hasSessionToken ? (await isAdminBearerRequest(req)).ok : false;
    const includeFullDetails = hasSessionToken || hasAdminAuth;

    const formatVerifiedPayload = (tx: PendingTransaction, alreadyVerified: boolean) => {
      const type = tx.type;
      const certificateUrl =
        type === 'DONATION' && tx.certificateId
          ? buildCertificateVerificationUrl(tx.certificateId)
          : undefined;
      const base = {
        success: true,
        verified: true,
        alreadyVerified,
        status: 'PAID',
        tx_ref: tx.tx_ref,
        paymentType: type,
        type,
        referenceNumber: tx.referenceNumber,
        amount: String(tx.amount),
        expectedAmount: Number(tx.amount),
        currency: ALLOWED_CURRENCY,
        ...(type === 'MEMBERSHIP' ? { tier: tx.tier } : {}),
        ...(type === 'DONATION' && tx.certificateId
          ? { certificateId: tx.certificateId, certificateUrl }
          : {}),
        verifiedAt: tx.verifiedAt,
      };
      if (!includeFullDetails) {
        return base;
      }
      return {
        ...base,
        order:
          type === 'SHOP_ORDER'
            ? {
                orderNumber: tx.referenceNumber,
                itemId: tx.shopOrderDetails?.itemId || 'unknown',
                itemName: tx.shopOrderDetails?.itemName || 'Halaba FC Merchandise',
                quantity: tx.shopOrderDetails?.quantity || 1,
                size: tx.shopOrderDetails?.size || 'Standard',
                amount: Number(tx.amount),
                fullName: tx.fullName,
                email: tx.email,
                phone: tx.phone,
                streetAddress: tx.shopOrderDetails?.streetAddress || '',
                city: tx.shopOrderDetails?.city || tx.cityOrRegion,
                subcityOrRegion: tx.shopOrderDetails?.subcityOrRegion || '',
                status: tx.fulfillmentStatus === 'DELIVERED' ? 'DELIVERED' : 'PAID',
                tx_ref: tx.tx_ref,
                verifiedAt: tx.verifiedAt,
              }
            : undefined,
        donation:
          type === 'DONATION'
            ? {
                donationNumber: tx.referenceNumber,
                fullName: tx.fullName,
                email: tx.email,
                phone: tx.phone,
                amount: Number(tx.amount),
                purpose: tx.donationDetails?.purpose || 'General Club Support',
                status: 'COMPLETED',
                tx_ref: tx.tx_ref,
                verifiedAt: tx.verifiedAt,
                ...(tx.certificateId ? { certificateId: tx.certificateId, certificateUrl } : {}),
              }
            : undefined,
        member:
          type === 'MEMBERSHIP'
            ? {
                fullName: tx.fullName,
                dateOfBirth: tx.dateOfBirth || '',
                gender: tx.gender || '',
                phone: tx.phone,
                email: tx.email,
                cityOrRegion: tx.cityOrRegion,
                membershipType: tx.tier,
                preferredLanguage: tx.preferredLanguage || 'en',
                photoUrl: tx.photoUrl || undefined,
                referenceNumber: tx.referenceNumber,
                amountPaid: String(tx.amount),
                tx_ref: tx.tx_ref,
                status: 'APPROVED',
                verifiedAt: tx.verifiedAt,
              }
            : undefined,
      };
    };

    if (transaction.status === 'PAID' && transaction.referenceNumber) {
      return res.json(formatVerifiedPayload(transaction, true));
    }

    if (transaction.status === 'CANCELLED') {
      return res.json({
        success: false,
        verified: false,
        status: 'CANCELLED',
        tx_ref: transaction.tx_ref,
        paymentType: transaction.type,
        type: transaction.type,
        message: 'Payment was cancelled and cannot be completed.',
      });
    }

    if (!transaction.isSandbox && isChapaConfigured) {
      try {
        const verifyRes = await fetch(
          `https://api.chapa.co/v1/transaction/verify/${encodeURIComponent(txRef)}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${CHAPA_SECRET_KEY}`,
              Accept: 'application/json',
            },
          }
        );

        const verifyJson = await verifyRes.json();
        if (!verifyRes.ok) {
          return res.status(502).json({
            success: false,
            verified: false,
            error: 'Payment gateway verification request failed.',
          });
        }

        const topStatus = String(verifyJson?.status || '').trim().toLowerCase();
        const dataStatus = String(verifyJson?.data?.status || '').trim().toLowerCase();

        if (dataStatus === 'failed' || (topStatus === 'failed' && !dataStatus)) {
          transaction.status = 'FAILED';
          transaction.updatedAt = new Date().toISOString();
          pendingTransactions.set(txRef, transaction);
          return res.json({
            success: false,
            verified: false,
            status: 'FAILED',
            tx_ref: transaction.tx_ref,
            paymentType: transaction.type,
            type: transaction.type,
            message: 'Payment failed on the payment gateway.',
          });
        }

        if (dataStatus === 'cancelled' || dataStatus === 'canceled') {
          transaction.status = 'CANCELLED';
          transaction.updatedAt = new Date().toISOString();
          pendingTransactions.set(txRef, transaction);
          return res.json({
            success: false,
            verified: false,
            status: 'CANCELLED',
            tx_ref: transaction.tx_ref,
            paymentType: transaction.type,
            type: transaction.type,
            message: 'Payment was cancelled on the payment gateway.',
          });
        }

        if (topStatus === 'success' && dataStatus === 'success') {
          const returnedTxRef = String(verifyJson.data?.tx_ref || '').trim();
          const returnedCurrency = String(verifyJson.data?.currency || '').trim().toUpperCase();
          const paidAmount = normalizeEtbAmount(verifyJson.data?.amount);
          const expectedAmount = Number(transaction.amount);

          if (
            returnedTxRef !== transaction.tx_ref ||
            returnedCurrency !== ALLOWED_CURRENCY ||
            paidAmount === null ||
            !amountsMatch(paidAmount, expectedAmount)
          ) {
            return res.status(422).json({
              success: false,
              verified: false,
              error: 'Payment verification failed integrity checks (tx_ref, currency, or amount mismatch).',
            });
          }

          transaction.status = 'PAID';
          transaction.referenceNumber = generateVerificationReference(transaction.type);
          if (transaction.type === 'DONATION' && !transaction.certificateId) {
            transaction.certificateId = generateDonationCertificateId();
          }
          transaction.verifiedAt = new Date().toISOString();
          transaction.updatedAt = transaction.verifiedAt;
          transaction.chapaData = verifyJson.data;
          pendingTransactions.set(txRef, transaction);

          return res.json(formatVerifiedPayload(transaction, false));
        }

        return res.json({
          success: false,
          verified: false,
          status: transaction.status,
          tx_ref: transaction.tx_ref,
          paymentType: transaction.type,
          type: transaction.type,
          message: 'Payment has not been completed or verified yet on Chapa.',
        });
      } catch {
        return res.status(502).json({
          success: false,
          verified: false,
          error: 'Unable to reach Chapa verification endpoint. Please try again later.',
        });
      }
    }

    return res.json({
      success: false,
      verified: false,
      status: transaction.status,
      isSandbox: transaction.isSandbox,
      paymentType: transaction.type,
      type: transaction.type,
      tx_ref: transaction.tx_ref,
      message: 'Payment has not been completed or verified yet. Please complete the payment first.',
    });
  };

  app.get('/api/verify-payment/:tx_ref', paymentRateLimit, async (req: Request, res: Response) => {
    const txRef = Array.isArray(req.params.tx_ref) ? req.params.tx_ref[0] : req.params.tx_ref;
    await handleVerify(txRef || '', req, res);
  });

  app.post('/api/verify-payment', paymentRateLimit, async (req: Request, res: Response) => {
    const txRef = typeof req.body?.tx_ref === 'string' ? req.body.tx_ref : '';
    await handleVerify(txRef, req, res);
  });

  /**
   * POST /api/complete-sandbox-payment (Local dev without CHAPA_SECRET_KEY only)
   */
  app.post('/api/complete-sandbox-payment', paymentRateLimit, (req: Request, res: Response) => {
    if (!allowSandboxMode) {
      return res.status(403).json({
        success: false,
        error: 'Sandbox payment completion is disabled in production or while Chapa gateway is configured.',
      });
    }

    const { tx_ref, method, verify_token } = req.body || {};
    if (typeof tx_ref !== 'string' || !tx_ref.trim()) {
      return res.status(400).json({ success: false, error: 'tx_ref is required' });
    }

    const transaction = pendingTransactions.get(tx_ref.trim());
    if (!transaction) {
      return res.status(404).json({ success: false, error: 'Transaction not found' });
    }

    if (!transaction.isSandbox) {
      return res.status(403).json({
        success: false,
        error: 'Sandbox completion is not permitted for Chapa transactions.',
      });
    }

    if (!safeTokenMatch(verify_token, transaction.verifyToken)) {
      return res.status(403).json({
        success: false,
        error: 'Invalid or missing transaction verification token.',
      });
    }

    if (transaction.status === 'PAID') {
      return res.status(409).json({
        success: false,
        error: 'Transaction has already been completed.',
      });
    }

    const refNumber = generateVerificationReference(transaction.type);
    const certificateId =
      transaction.type === 'DONATION'
        ? transaction.certificateId || generateDonationCertificateId()
        : undefined;
    const certificateUrl = certificateId
      ? buildCertificateVerificationUrl(certificateId)
      : undefined;
    const now = new Date().toISOString();
    transaction.status = 'PAID';
    transaction.referenceNumber = refNumber;
    if (certificateId) {
      transaction.certificateId = certificateId;
    }
    transaction.paymentMethod = typeof method === 'string' && method.trim() ? method.trim() : 'Telebirr';
    transaction.verifiedAt = now;
    transaction.updatedAt = now;

    pendingTransactions.set(transaction.tx_ref, transaction);

    return res.json({
      success: true,
      verified: true,
      status: 'PAID',
      paymentType: transaction.type,
      type: transaction.type,
      referenceNumber: refNumber,
      amount: String(transaction.amount),
      expectedAmount: Number(transaction.amount),
      currency: ALLOWED_CURRENCY,
      tier: transaction.tier,
      ...(certificateId ? { certificateId, certificateUrl } : {}),
      verifiedAt: transaction.verifiedAt,
      order:
        transaction.type === 'SHOP_ORDER'
          ? {
              orderNumber: refNumber,
              itemId: transaction.shopOrderDetails?.itemId || 'unknown',
              itemName: transaction.shopOrderDetails?.itemName || 'Halaba Jersey',
              quantity: transaction.shopOrderDetails?.quantity || 1,
              size: transaction.shopOrderDetails?.size || 'Standard',
              amount: Number(transaction.amount),
              fullName: transaction.fullName,
              email: transaction.email,
              phone: transaction.phone,
              streetAddress: transaction.shopOrderDetails?.streetAddress || '',
              city: transaction.shopOrderDetails?.city || transaction.cityOrRegion,
              subcityOrRegion: transaction.shopOrderDetails?.subcityOrRegion || '',
              status: 'PAID',
              tx_ref: transaction.tx_ref,
              verifiedAt: transaction.verifiedAt,
            }
          : undefined,
      donation:
        transaction.type === 'DONATION'
          ? {
              donationNumber: refNumber,
              fullName: transaction.fullName,
              email: transaction.email,
              phone: transaction.phone,
              amount: Number(transaction.amount),
              purpose: transaction.donationDetails?.purpose || 'General Club Support',
              status: 'COMPLETED',
              tx_ref: transaction.tx_ref,
              verifiedAt: transaction.verifiedAt,
              ...(certificateId ? { certificateId, certificateUrl } : {}),
            }
          : undefined,
      member:
        transaction.type === 'MEMBERSHIP'
          ? {
              fullName: transaction.fullName,
              dateOfBirth: transaction.dateOfBirth,
              gender: transaction.gender,
              phone: transaction.phone,
              email: transaction.email,
              cityOrRegion: transaction.cityOrRegion,
              membershipType: transaction.tier,
              preferredLanguage: transaction.preferredLanguage,
              photoUrl: transaction.photoUrl,
              referenceNumber: refNumber,
              amountPaid: String(transaction.amount),
              tx_ref: transaction.tx_ref,
              status: 'APPROVED',
              verifiedAt: transaction.verifiedAt,
            }
          : undefined,
      message: 'Sandbox payment completed and verified.',
    });
  });

  /**
   * GET /api/payment-status/:tx_ref
   */
  app.get('/api/payment-status/:tx_ref', (req: Request, res: Response) => {
    const txRef = Array.isArray(req.params.tx_ref) ? req.params.tx_ref[0] : req.params.tx_ref;
    const transaction = txRef ? pendingTransactions.get(txRef) : undefined;
    if (!transaction) {
      return res.status(404).json({ success: false, found: false, error: 'Transaction not found.' });
    }
    return res.json({
      success: true,
      found: true,
      tx_ref: transaction.tx_ref,
      status: transaction.status,
      paymentType: transaction.type,
      type: transaction.type,
      amount: String(transaction.amount),
      expectedAmount: Number(transaction.amount),
      currency: ALLOWED_CURRENCY,
      tier: transaction.type === 'MEMBERSHIP' ? transaction.tier : undefined,
      isSandbox: transaction.isSandbox,
      referenceNumber: transaction.status === 'PAID' ? transaction.referenceNumber : null,
      createdAt: transaction.createdAt,
      updatedAt: transaction.updatedAt,
      verifiedAt: transaction.verifiedAt || null,
    });
  });

  function formatExpressShopOrder(tx: PendingTransaction) {
    let status: 'PENDING' | 'PAID' | 'DELIVERED' | 'FAILED' | 'CANCELLED' = 'PENDING';
    if (tx.status === 'PAID') {
      status = tx.fulfillmentStatus === 'DELIVERED' ? 'DELIVERED' : 'PAID';
    } else if (tx.status === 'FAILED') {
      status = 'FAILED';
    } else if (tx.status === 'CANCELLED') {
      status = 'CANCELLED';
    }
    return {
      id: tx.id,
      orderNumber: tx.referenceNumber || tx.tx_ref,
      itemId: tx.shopOrderDetails?.itemId || 'unknown',
      itemName: tx.shopOrderDetails?.itemName || 'Halaba FC Jersey',
      quantity: tx.shopOrderDetails?.quantity || 1,
      size: tx.shopOrderDetails?.size || 'Standard',
      amount: Number(tx.amount),
      fullName: tx.fullName,
      email: tx.email,
      phone: tx.phone,
      streetAddress: tx.shopOrderDetails?.streetAddress || '',
      city: tx.shopOrderDetails?.city || tx.cityOrRegion,
      subcityOrRegion: tx.shopOrderDetails?.subcityOrRegion || '',
      status,
      tx_ref: tx.tx_ref,
      createdAt: tx.createdAt,
      verifiedAt: tx.verifiedAt,
    };
  }

  /**
   * GET /api/products & POST /api/products (Express local dev parity)
   */
  app.get('/api/products', (_req: Request, res: Response) => {
    const products = Array.from(devProductsCatalog.values());
    products.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
    return res.json({
      success: true,
      configured: true,
      source: 'express-dev',
      count: products.length,
      products,
    });
  });

  app.get('/api/products/:id', (req: Request, res: Response) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const found = id ? devProductsCatalog.get(id) : undefined;
    if (!found) {
      return res.status(404).json({ success: false, error: 'Product not found.' });
    }
    return res.json({ success: true, configured: true, product: found });
  });

  const upsertExpressDevProduct = (raw: Record<string, unknown>, idOverride?: string): DevShopProduct | { error: string } => {
    const id =
      idOverride ||
      (typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `shop-${Date.now()}`);
    if (!/^[a-zA-Z0-9._-]{1,128}$/.test(id)) {
      return { error: 'Invalid product ID.' };
    }
    const name = normalizeLocalizedText(raw.name, '');
    if (!name.en && !name.am && !name.om) {
      return { error: 'Product name is required.' };
    }
    const description = normalizeLocalizedText(raw.description, name.en);
    const rawPrice = Number(raw.price);
    if (!Number.isFinite(rawPrice) || rawPrice <= 0) {
      return { error: 'Product price must be greater than 0 ETB.' };
    }
    const price = Math.round(rawPrice * 100) / 100;
    if (price <= 0) {
      return { error: 'Product price must be greater than 0 ETB.' };
    }
    const rawImg = cleanString(raw.imageUrl, 900000);
    let imageUrl = '';
    if (rawImg) {
      const safe = sanitizeImageUrl(rawImg, 900000);
      if (!safe) return { error: 'Invalid product imageUrl scheme or format.' };
      imageUrl = safe;
    }
    const availableSizes = Array.isArray(raw.availableSizes)
      ? raw.availableSizes.map((s) => String(s).trim()).filter(Boolean)
      : ['S', 'M', 'L', 'XL'];
    const rawCat = typeof raw.category === 'string' ? raw.category.trim().toUpperCase() : 'JERSEY';
    const category =
      rawCat === 'KIT' || rawCat === 'ACCESSORY' ? (rawCat as 'KIT' | 'ACCESSORY') : 'JERSEY';

    const saved: DevShopProduct = {
      id,
      name,
      description,
      price,
      imageUrl,
      availableSizes: availableSizes.length > 0 ? availableSizes : ['S', 'M', 'L', 'XL'],
      category,
      inStock: raw.inStock !== undefined ? Boolean(toDbBool(raw.inStock)) : true,
      featured: raw.featured !== undefined ? Boolean(toDbBool(raw.featured)) : false,
    };
    devProductsCatalog.set(id, saved);
    return saved;
  };

  app.post('/api/products', requireExpressShopManagerAuth, (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    if (body.action === 'reset' && Array.isArray(body.products)) {
      let restored = 0;
      for (const item of body.products.slice(0, 100)) {
        if (!item || typeof item !== 'object') continue;
        const result = upsertExpressDevProduct(item as Record<string, unknown>);
        if (!('error' in result)) restored++;
      }
      return res.json({ success: true, configured: true, restored });
    }
    const result = upsertExpressDevProduct(body);
    if ('error' in result) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.status(201).json({ success: true, configured: true, product: result });
  });

  const handleExpressProductUpdate = (req: Request, res: Response) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const existing = id ? devProductsCatalog.get(id) : undefined;
    const merged = { ...(existing || {}), ...((req.body || {}) as Record<string, unknown>), id };
    const result = upsertExpressDevProduct(merged, id);
    if ('error' in result) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return res.json({ success: true, configured: true, product: result });
  };
  app.put('/api/products/:id', requireExpressShopManagerAuth, handleExpressProductUpdate);
  app.patch('/api/products/:id', requireExpressShopManagerAuth, handleExpressProductUpdate);

  app.delete('/api/products/:id', requireExpressShopManagerAuth, (req: Request, res: Response) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (id) devProductsCatalog.delete(id);
    return res.json({ success: true, configured: true, deletedId: id });
  });

  /**
   * Sales Manager Authentication & Account Provisioning (Express Dev Parity)
   */
  const salesLoginRateLimit = createExpressRateLimiter('sales-login', 10, 60_000);
  app.post('/api/sales/auth/login', salesLoginRateLimit, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const username = normalizeSalesUsername(body.username ?? body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      return res.status(400).json({
        success: false,
        error: 'Valid sales username/email and password are required.',
      });
    }

    let matchedAccount: DevSalesAccount | undefined;
    devSalesAccounts.forEach((acc) => {
      if (acc.username.toLowerCase() === username) {
        matchedAccount = acc;
      }
    });

    let identity: { id: string; username: string; displayName: string; fromDb: boolean } | null = null;
    if (matchedAccount) {
      const valid = await verifySalesPassword(password, matchedAccount.passwordHash);
      if (!valid) {
        return res.status(401).json({ success: false, error: 'Invalid sales username or password.' });
      }
      if (!matchedAccount.isActive) {
        return res.status(403).json({
          success: false,
          error: 'This sales account is currently disabled by club administration.',
        });
      }
      identity = {
        id: matchedAccount.id,
        username: matchedAccount.username,
        displayName: matchedAccount.displayName,
        fromDb: true,
      };
    } else {
      const envUsername = normalizeSalesUsername(process.env.SALES_LOGIN_EMAIL);
      const envPassword = process.env.SALES_LOGIN_PASSWORD || '';
      if (
        envUsername &&
        envPassword &&
        constantTimeEqualStrings(username, envUsername) &&
        constantTimeEqualStrings(password, envPassword)
      ) {
        identity = {
          id: 'env-sales',
          username: envUsername,
          displayName: 'Shop Sales Manager',
          fromDb: false,
        };
      }
    }

    if (!identity) {
      return res.status(401).json({ success: false, error: 'Invalid sales username or password.' });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + SALES_SESSION_TTL_MS).toISOString();
    const token = generateSalesBearerToken();
    const tokenHash = await sha256HexString(token);

    devSalesSessions.set(tokenHash, {
      tokenHash,
      accountId: identity.id,
      username: identity.username,
      displayName: identity.displayName,
      expiresAt,
    });
    if (identity.fromDb && matchedAccount) {
      matchedAccount.lastLoginAt = now.toISOString();
    }

    return res.json({
      success: true,
      token,
      expiresAt,
      account: {
        id: identity.id,
        username: identity.username,
        displayName: identity.displayName,
        role: 'SALES',
      },
    });
  });

  app.get('/api/sales/auth/me', requireExpressShopManagerAuth, (req: Request, res: Response) => {
    const actor = (req as any).shopActor;
    return res.json({
      success: true,
      authenticated: true,
      account: actor,
    });
  });

  app.post('/api/sales/auth/logout', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const match = String(authHeader).match(/^Bearer\s+(\S+)$/i);
    if (match && match[1].startsWith(SALES_TOKEN_PREFIX)) {
      const tokenHash = await sha256HexString(match[1]);
      devSalesSessions.delete(tokenHash);
    }
    return res.json({ success: true });
  });

  app.get('/api/sales/account', requireExpressAdminAuth, (_req: Request, res: Response) => {
    const envUsername = normalizeSalesUsername(process.env.SALES_LOGIN_EMAIL);
    const envConfigured = Boolean(
      envUsername && process.env.SALES_LOGIN_PASSWORD && process.env.SALES_LOGIN_PASSWORD.length >= 8
    );
    const accounts = Array.from(devSalesAccounts.values()).map((acc) => ({
      id: acc.id,
      username: acc.username,
      displayName: acc.displayName,
      isActive: acc.isActive,
      createdBy: acc.createdBy,
      createdAt: acc.createdAt,
      updatedAt: acc.updatedAt,
      lastLoginAt: acc.lastLoginAt,
    }));
    return res.json({
      success: true,
      accounts,
      envFallbackConfigured: envConfigured,
      envFallbackUsername: envConfigured ? envUsername : null,
    });
  });

  app.put('/api/sales/account', requireExpressAdminAuth, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const username = normalizeSalesUsername(body.username ?? body.email);
    if (!username) {
      return res.status(400).json({
        success: false,
        error: 'Sales username or email must be 3-100 safe characters (letters, numbers, . _ @ -).',
      });
    }
    const displayName = cleanString(body.displayName, 80) || 'Shop Sales Manager';
    const isActive = body.isActive === undefined ? true : Boolean(body.isActive);
    const requestedId = cleanString(body.id, 128);
    const rawPassword = typeof body.password === 'string' ? body.password : '';
    const now = new Date().toISOString();
    const actorEmail = (req as any).adminActorEmail || 'admin';

    let existing: DevSalesAccount | undefined;
    if (requestedId && devSalesAccounts.has(requestedId)) {
      existing = devSalesAccounts.get(requestedId);
    } else {
      devSalesAccounts.forEach((acc) => {
        if (acc.username.toLowerCase() === username) existing = acc;
      });
    }

    if (existing) {
      let nextHash = existing.passwordHash;
      let revokeSessions = !isActive;
      if (rawPassword.length > 0) {
        const pwCheck = validateSalesPasswordStrength(rawPassword);
        if (!pwCheck.ok || !pwCheck.password) {
          return res.status(400).json({ success: false, error: pwCheck.error });
        }
        nextHash = await hashSalesPassword(pwCheck.password);
        revokeSessions = true;
      }
      existing.username = username;
      existing.displayName = displayName;
      existing.passwordHash = nextHash;
      existing.isActive = isActive;
      existing.updatedAt = now;
      if (revokeSessions) {
        devSalesSessions.forEach((sess, key) => {
          if (sess.accountId === existing!.id) devSalesSessions.delete(key);
        });
      }
      return res.json({
        success: true,
        account: {
          id: existing.id,
          username: existing.username,
          displayName: existing.displayName,
          isActive: existing.isActive,
          createdBy: existing.createdBy,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
          lastLoginAt: existing.lastLoginAt,
        },
      });
    }

    const pwCheck = validateSalesPasswordStrength(rawPassword);
    if (!pwCheck.ok || !pwCheck.password) {
      return res.status(400).json({ success: false, error: pwCheck.error });
    }
    const id = `sales-${crypto.randomUUID()}`;
    const created: DevSalesAccount = {
      id,
      username,
      displayName,
      passwordHash: await hashSalesPassword(pwCheck.password),
      isActive,
      createdBy: actorEmail,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    };
    devSalesAccounts.set(id, created);
    return res.json({
      success: true,
      account: {
        id: created.id,
        username: created.username,
        displayName: created.displayName,
        isActive: created.isActive,
        createdBy: created.createdBy,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        lastLoginAt: created.lastLoginAt,
      },
    });
  });

  app.delete('/api/sales/account', requireExpressAdminAuth, (req: Request, res: Response) => {
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!id) {
      return res.status(400).json({ success: false, error: 'Query parameter id is required.' });
    }
    devSalesSessions.forEach((sess, key) => {
      if (sess.accountId === id) devSalesSessions.delete(key);
    });
    const deleted = devSalesAccounts.delete(id);
    return res.json({ success: true, deleted });
  });

  /**
   * GET /api/sales/notifications & POST /api/sales/notifications/ack
   */
  app.get('/api/sales/notifications', requireExpressShopManagerAuth, (_req: Request, res: Response) => {
    const notifications: any[] = [];
    pendingTransactions.forEach((tx) => {
      if (tx.type === 'SHOP_ORDER' && tx.status === 'PAID') {
        const acknowledgedAt = devSalesNotificationAcks.get(tx.id);
        notifications.push({
          id: tx.id,
          tx_ref: tx.tx_ref,
          orderNumber: tx.referenceNumber || tx.tx_ref,
          itemId: tx.shopOrderDetails?.itemId || 'unknown',
          itemName: tx.shopOrderDetails?.itemName || 'Halaba FC Jersey',
          quantity: tx.shopOrderDetails?.quantity || 1,
          size: tx.shopOrderDetails?.size || 'Standard',
          amount: Number(tx.amount),
          fullName: tx.fullName,
          phone: tx.phone,
          city: tx.shopOrderDetails?.city || tx.cityOrRegion,
          streetAddress: tx.shopOrderDetails?.streetAddress || '',
          orderStatus: tx.fulfillmentStatus === 'DELIVERED' ? 'DELIVERED' : 'PAID',
          paidAt: tx.verifiedAt || tx.updatedAt || tx.createdAt,
          isRead: Boolean(acknowledgedAt),
          ...(acknowledgedAt ? { acknowledgedAt } : {}),
        });
      }
    });
    notifications.sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''));
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    const pendingDeliveryCount = notifications.filter((n) => n.orderStatus === 'PAID').length;
    return res.json({
      success: true,
      unreadCount,
      pendingDeliveryCount,
      totalPaidCount: notifications.length,
      notifications,
    });
  });

  app.post('/api/sales/notifications/ack', requireExpressShopManagerAuth, (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const now = new Date().toISOString();
    if (body.markAll === true) {
      pendingTransactions.forEach((tx) => {
        if (tx.type === 'SHOP_ORDER' && tx.status === 'PAID' && !devSalesNotificationAcks.has(tx.id)) {
          devSalesNotificationAcks.set(tx.id, now);
        }
      });
      return res.json({ success: true, acknowledgedAll: true, acknowledgedAt: now });
    }
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    if (!orderId) {
      return res.status(400).json({ success: false, error: 'A valid orderId or markAll flag is required.' });
    }
    let matched: PendingTransaction | undefined;
    pendingTransactions.forEach((tx) => {
      if (
        tx.type === 'SHOP_ORDER' &&
        (tx.id === orderId || tx.tx_ref === orderId || tx.referenceNumber === orderId)
      ) {
        matched = tx;
      }
    });
    if (!matched) {
      return res.status(404).json({ success: false, error: 'Paid shop order not found.' });
    }
    if (matched.status !== 'PAID') {
      return res.status(409).json({ success: false, error: 'Only verified PAID shop orders can be acknowledged.' });
    }
    devSalesNotificationAcks.set(matched.id, now);
    return res.json({ success: true, orderId: matched.id, tx_ref: matched.tx_ref, acknowledgedAt: now });
  });

  /**
   * GET /api/shop-orders (Sales Manager or Admin Authenticated)
   */
  app.get('/api/shop-orders', requireExpressShopManagerAuth, (_req: Request, res: Response) => {
    const orders: any[] = [];
    pendingTransactions.forEach((tx) => {
      if (tx.type === 'SHOP_ORDER') {
        orders.push(formatExpressShopOrder(tx));
      }
    });
    orders.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ success: true, count: orders.length, orders });
  });

  /**
   * PATCH / PUT /api/shop-orders/:id (Sales Manager or Admin Authenticated)
   */
  const handleExpressShopOrderStatusUpdate = (req: Request, res: Response) => {
    const identifier = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const nextStatus = typeof req.body?.status === 'string' ? req.body.status.trim().toUpperCase() : '';
    if (nextStatus !== 'DELIVERED' && nextStatus !== 'PAID') {
      return res.status(400).json({ success: false, error: 'Allowed statuses: PAID, DELIVERED.' });
    }
    let matched: PendingTransaction | undefined;
    pendingTransactions.forEach((tx) => {
      if (
        tx.type === 'SHOP_ORDER' &&
        (tx.id === identifier || tx.tx_ref === identifier || tx.referenceNumber === identifier)
      ) {
        matched = tx;
      }
    });
    if (!matched) {
      return res.status(404).json({ success: false, error: 'Shop order not found.' });
    }
    if (matched.status !== 'PAID') {
      return res.status(409).json({
        success: false,
        error: 'Only Chapa-verified PAID shop orders can be marked as delivered.',
      });
    }
    matched.fulfillmentStatus = nextStatus === 'DELIVERED' ? 'DELIVERED' : undefined;
    matched.updatedAt = new Date().toISOString();
    pendingTransactions.set(matched.tx_ref, matched);
    return res.json({ success: true, order: formatExpressShopOrder(matched) });
  };
  app.patch('/api/shop-orders/:id', requireExpressShopManagerAuth, handleExpressShopOrderStatusUpdate);
  app.put('/api/shop-orders/:id', requireExpressShopManagerAuth, handleExpressShopOrderStatusUpdate);

  /**
   * GET /api/donations (Admin Authenticated Only)
   */
  app.get('/api/donations', requireExpressAdminAuth, (_req: Request, res: Response) => {
    const donations: any[] = [];
    pendingTransactions.forEach((tx) => {
      if (tx.type === 'DONATION') {
        const status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' =
          tx.status === 'PAID'
            ? 'COMPLETED'
            : tx.status === 'FAILED'
            ? 'FAILED'
            : tx.status === 'CANCELLED'
            ? 'CANCELLED'
            : 'PENDING';
        donations.push({
          id: tx.id,
          donationNumber: tx.referenceNumber || tx.tx_ref,
          fullName: tx.fullName,
          email: tx.email,
          phone: tx.phone,
          amount: Number(tx.amount),
          purpose: tx.donationDetails?.purpose || 'General Club Support',
          status,
          tx_ref: tx.tx_ref,
          createdAt: tx.createdAt,
          verifiedAt: tx.verifiedAt,
          ...(tx.status === 'PAID' && tx.certificateId
            ? {
                certificateId: tx.certificateId,
                certificateUrl: buildCertificateVerificationUrl(tx.certificateId),
              }
            : {}),
        });
      }
    });
    donations.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ success: true, count: donations.length, donations });
  });

  /**
   * GET /api/donation-certificate/:certificate_id (Public non-PII verification)
   */
  app.get('/api/donation-certificate/:certificate_id', paymentRateLimit, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawId = Array.isArray(req.params.certificate_id)
      ? req.params.certificate_id[0]
      : req.params.certificate_id;
    const certId = typeof rawId === 'string' ? rawId.trim().toUpperCase() : '';
    if (!certId || !CERTIFICATE_ID_REGEX.test(certId)) {
      return res.status(400).json({
        success: false,
        valid: false,
        error: 'Invalid certificate ID format.',
      });
    }

    let matched: PendingTransaction | undefined;
    pendingTransactions.forEach((tx) => {
      if (
        tx.type === 'DONATION' &&
        tx.status === 'PAID' &&
        tx.certificateId &&
        tx.certificateId.toUpperCase() === certId
      ) {
        matched = tx;
      }
    });

    if (!matched) {
      return res.status(404).json({
        success: false,
        valid: false,
        error: 'Certificate not found or associated donation is not verified.',
      });
    }

    return res.json({
      success: true,
      valid: true,
      certificateId: matched.certificateId,
      clubName: 'HALABA City FC',
      amount: Number(matched.amount),
      currency: ALLOWED_CURRENCY,
      purpose: matched.donationDetails?.purpose || 'General Club Support',
      donationDate: matched.verifiedAt || matched.createdAt,
      verifiedAt: matched.verifiedAt || matched.createdAt,
      verificationUrl: buildCertificateVerificationUrl(matched.certificateId!),
    });
  });

  /**
   * GET /api/membership-payments (Admin Authenticated Only)
   */
  app.get('/api/membership-payments', requireExpressAdminAuth, (_req: Request, res: Response) => {
    const payments: any[] = [];
    pendingTransactions.forEach((tx) => {
      if (tx.type === 'MEMBERSHIP') {
        payments.push({
          id: tx.id,
          tx_ref: tx.tx_ref,
          referenceNumber: tx.referenceNumber || null,
          paymentStatus: tx.status,
          tier: tx.tier,
          amount: Number(tx.amount),
          fullName: tx.fullName,
          phone: tx.phone,
          email: tx.email,
          cityOrRegion: tx.cityOrRegion,
          dateOfBirth: tx.dateOfBirth || '',
          gender: tx.gender || undefined,
          preferredLanguage: tx.preferredLanguage || 'en',
          createdAt: tx.createdAt,
          verifiedAt: tx.verifiedAt,
        });
      }
    });
    payments.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ success: true, count: payments.length, payments });
  });

  /**
   * POST /api/admin/clear-records (Admin Authenticated Only)
   */
  app.post('/api/admin/clear-records', requireExpressAdminAuth, (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const clearMemberships = body.memberships !== false;
    const clearShopOrders = body.shopOrders !== false;
    const clearDonations = body.donations !== false;

    const clearedTypes: string[] = [];
    if (clearMemberships) clearedTypes.push('MEMBERSHIP');
    if (clearShopOrders) clearedTypes.push('SHOP_ORDER');
    if (clearDonations) clearedTypes.push('DONATION');

    let deletedTransactions = 0;
    let deletedCertificates = 0;
    let deletedNotificationAcks = 0;

    pendingTransactions.forEach((tx, key) => {
      if (clearedTypes.includes(tx.type)) {
        if (tx.type === 'DONATION' && tx.certificateId) {
          deletedCertificates++;
        }
        pendingTransactions.delete(key);
        deletedTransactions++;
      }
    });

    if (clearShopOrders) {
      deletedNotificationAcks = devSalesNotificationAcks.size;
      devSalesNotificationAcks.clear();
    }

    return res.json({
      success: true,
      deletedTransactions,
      deletedCertificates,
      deletedNotificationAcks,
      clearedTypes,
    });
  });

  /**
   * GET /api/club-badge
   * Same-origin allowlisted proxy for club crest images and server-side badge lookups.
   */
  const BADGE_FILE_REGEX = /^[A-Za-z0-9_-]{1,120}\.(?:png|jpe?g|webp)$/i;
  app.get('/api/club-badge', publicProxyRateLimit, async (req: Request, res: Response) => {
    const badgeFile = typeof req.query.b === 'string' ? req.query.b.trim() : '';
    const teamQuery = typeof req.query.team === 'string' ? req.query.team.trim() : '';
    const teamIdParam = typeof req.query.id === 'string' ? req.query.id.trim() : '';

    if (teamQuery || teamIdParam) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      try {
        let apiUrl: string;
        if (/^\d{1,16}$/.test(teamIdParam)) {
          apiUrl = `https://www.thesportsdb.com/api/v1/json/123/lookupteam.php?id=${encodeURIComponent(teamIdParam)}`;
        } else if (teamQuery.length >= 2 && teamQuery.length <= 80) {
          apiUrl = `https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=${encodeURIComponent(teamQuery)}`;
        } else {
          return res.status(400).json({ success: false, badgeUrl: null });
        }

        const upstream = await fetch(apiUrl);
        if (!upstream.ok) {
          return res.json({ success: true, badgeUrl: null });
        }
        const data = (await upstream.json()) as any;
        const teamObj = data?.teams?.[0];
        const rawBadge = teamObj?.strBadge || teamObj?.strTeamBadge || null;
        const proxiedBadge = toProxiedBadgeUrl(typeof rawBadge === 'string' ? rawBadge : null) || null;
        return res.json({ success: true, badgeUrl: proxiedBadge });
      } catch {
        return res.json({ success: true, badgeUrl: null });
      }
    }

    if (!BADGE_FILE_REGEX.test(badgeFile)) {
      return res.status(400).send('Invalid badge identifier');
    }

    try {
      let upstreamRes = await fetch(`https://r2.thesportsdb.com/images/media/team/badge/${badgeFile}`);
      if (upstreamRes.status === 404) {
        upstreamRes = await fetch(`https://www.thesportsdb.com/images/media/team/badge/${badgeFile}`);
      }
      if (!upstreamRes.ok) {
        return res.status(upstreamRes.status === 404 ? 404 : 502).send('Badge not found');
      }
      const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) {
        return res.status(502).send('Invalid upstream image type');
      }
      const buffer = Buffer.from(await upstreamRes.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=604800');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(buffer);
    } catch {
      return res.status(502).send('Failed to load badge');
    }
  });

  // In-memory cache for dev standings from live league feed
  let cachedStandings: any[] | null = null;
  let cachedStandingsSeason = '2026-2027';
  let lastStandingsSyncTime = 0;

  /**
   * GET /api/standings/live (plus legacy alias /api/standings/sportsdb for older APKs)
   * Fetches official Ethiopian Premier League standings from the upstream league feed
   */
  const handleStandingsLive = async (req: Request, res: Response) => {
    try {
      const season = typeof req.query.season === 'string' && req.query.season.trim() ? req.query.season.trim() : '2026-2027';
      const strict = req.query.strict === '1' || req.query.strict === 'true';
      const bypassCache = req.query.refresh === '1';

      const now = Date.now();
      if (
        !bypassCache &&
        cachedStandings &&
        cachedStandings.length >= 18 &&
        cachedStandingsSeason === season &&
        now - lastStandingsSyncTime < 600000
      ) {
        const cachedHalaba = cachedStandings.find((t: any) => t.isHalaba || t.teamId === 'halaba');
        return res.json({
          success: true,
          liveFetched: true,
          source: 'Official League Feed (Cached)',
          league: 'Ethiopian Premier League',
          season,
          round: `Round ${cachedHalaba?.played || 7} Completed`,
          count: cachedStandings.length,
          standings: cachedStandings,
        });
      }

      console.log('[League Sync] Fetching official Ethiopian Premier League table...');
      const result = await fetchOfficialSportsDbStandings({
        season,
        requireLiveSuccess: strict,
      });

      if (!result.ok) {
        if (!bypassCache && cachedStandings && cachedStandings.length >= 18 && cachedStandingsSeason === season) {
          const cachedHalaba = cachedStandings.find((t: any) => t.isHalaba || t.teamId === 'halaba');
          return res.json({
            success: true,
            liveFetched: true,
            source: 'Official League Feed (Cached)',
            league: 'Ethiopian Premier League',
            season,
            round: `Round ${cachedHalaba?.played || 7} Completed`,
            count: cachedStandings.length,
            standings: cachedStandings,
          });
        }
        return res.status(502).json({
          success: false,
          liveFetched: false,
          error: result.error || 'Failed to sync official league standings',
        });
      }

      if (result.liveFetched && result.standings.length >= 18) {
        cachedStandings = result.standings;
        cachedStandingsSeason = season;
        lastStandingsSyncTime = Date.now();
      }

      const liveHalaba = result.standings.find((t) => t.isHalaba || t.teamId === 'halaba');
      if (!result.liveFetched) {
        res.setHeader('Cache-Control', 'no-store');
      }

      return res.json({
        success: true,
        liveFetched: result.liveFetched,
        source: result.source,
        league: 'Ethiopian Premier League',
        season,
        round: `Round ${liveHalaba?.played || 9} Completed`,
        count: result.standings.length,
        standings: result.standings,
      });
    } catch (err: any) {
      console.warn('[Notice fetching live standings]:', err?.message || err);
      return res.status(500).json({
        success: false,
        liveFetched: false,
        error: 'Failed to sync official league standings',
      });
    }
  };
  app.get('/api/standings/live', publicProxyRateLimit, handleStandingsLive);
  app.get('/api/standings/sportsdb', publicProxyRateLimit, handleStandingsLive);

  // In-memory cache for Halaba City fixtures from live league feed
  let cachedHalabaFixtures: MatchFixtureRecord[] | null = null;
  let lastFixturesSyncTime = 0;

  /**
   * GET /api/fixtures/live (plus legacy alias /api/fixtures/sportsdb for older APKs)
   * Fetches official Halaba City FC fixtures and results (Ethiopian Premier League, Season 2026-2027)
   * Strictly filters and delivers ONLY fixtures and results involving Halaba City FC.
   */
  const handleFixturesLive = async (req: Request, res: Response) => {
    try {
      const now = Date.now();
      const bypassCache = req.query.refresh === '1';
      const hasLiveCached = Boolean(cachedHalabaFixtures?.some((m) => m.status === 'LIVE'));
      const cacheTtlMs = hasLiveCached ? 30000 : 180000;
      if (!bypassCache && cachedHalabaFixtures && cachedHalabaFixtures.length > 0 && now - lastFixturesSyncTime < cacheTtlMs) {
        return res.json({
          success: true,
          source: 'Official League Feed (Cached)',
          season: '2026-2027',
          league: 'Ethiopian Premier League',
          count: cachedHalabaFixtures.length,
          fixtures: cachedHalabaFixtures,
        });
      }

      const result = await fetchOfficialHalabaFixtures({
        season: '2026-2027',
        nowMs: now,
        seedMatches: cachedHalabaFixtures && cachedHalabaFixtures.length > 0 ? cachedHalabaFixtures : undefined,
      });

      if (!result.liveFetched && cachedHalabaFixtures && cachedHalabaFixtures.length > 0) {
        return res.json({
          success: true,
          liveFetched: false,
          source: 'Official League Feed (Cached)',
          season: '2026-2027',
          league: 'Ethiopian Premier League',
          count: cachedHalabaFixtures.length,
          fixtures: cachedHalabaFixtures,
        });
      }

      if (result.liveFetched || !cachedHalabaFixtures || cachedHalabaFixtures.length === 0) {
        cachedHalabaFixtures = result.fixtures;
        lastFixturesSyncTime = Date.now();
      }

      return res.json({
        success: true,
        liveFetched: result.liveFetched,
        source: result.source,
        season: '2026-2027',
        league: 'Ethiopian Premier League',
        count: result.fixtures.length,
        fixtures: result.fixtures,
      });
    } catch (err: any) {
      console.warn('[Error in /api/fixtures/live]:', err?.message || err);
      if (cachedHalabaFixtures && cachedHalabaFixtures.length > 0) {
        return res.json({
          success: true,
          source: 'Official League Feed (Cached)',
          season: '2026-2027',
          league: 'Ethiopian Premier League',
          count: cachedHalabaFixtures.length,
          fixtures: cachedHalabaFixtures,
        });
      }
      return res.status(500).json({
        success: false,
        error: 'Failed to sync Halaba fixtures from live feed',
      });
    }
  };
  app.get('/api/fixtures/live', publicProxyRateLimit, handleFixturesLive);
  app.get('/api/fixtures/sportsdb', publicProxyRateLimit, handleFixturesLive);

  // Dynamic Sitemap.xml in Node/Express
  app.get('/sitemap.xml', async (_req: Request, res: Response) => {
    try {
      const xml = await generateDynamicSitemapXml(null);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.status(200).send(xml);
    } catch {
      res.status(500).send('');
    }
  });

  // Vite Integration
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && !process.env.VITE_DEV) {
    app.use(express.static(path.join(__dirname, 'dist'), { index: false }));
    app.get('*', async (req: Request, res: Response) => {
      try {
        const htmlPath = path.join(__dirname, 'dist', 'index.html');
        const rawHtml = fs.readFileSync(htmlPath, 'utf8');
        const { route, isKnownPublicRoute, isAdminRoute } = resolveEdgeRoute(req.path);
        const snapshot = await loadEdgeClubSnapshot(null, { includeProducts: route === 'shop' });
        const seo = buildEdgeSeoOutput(route, isKnownPublicRoute, isAdminRoute, snapshot);
        if (isAdminRoute || !isKnownPublicRoute) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.status(200).send(applySeoToHtmlString(rawHtml, seo));
      } catch {
        res.sendFile(path.join(__dirname, 'dist', 'index.html'));
      }
    });
  } else {
    // Disable HMR/WS in middleware mode and wait for dependency optimization cleanly before serving requests
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: HOST,
        port: PORT,
        hmr: false,
        ws: false,
        watch: {
          ignored: [
            '**/public/ota/**',
            '**/public/update-check.json',
            '**/dist/**',
            '**/.git/**',
            '**/android/**',
          ],
        },
      },
      appType: 'spa',
    });
    const viteCacheRoot = path.join(__dirname, 'node_modules', '.vite');
    const viteMetaPath = path.join(viteCacheRoot, 'deps', '_metadata.json');
    for (let attempt = 0; attempt < 80; attempt++) {
      const hasMeta = fs.existsSync(viteMetaPath);
      const hasTemp =
        fs.existsSync(viteCacheRoot) &&
        fs.readdirSync(viteCacheRoot).some((entry) => entry.startsWith('deps_temp_'));
      if (hasMeta && !hasTemp) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await Promise.allSettled([
      vite.warmupRequest('/src/main.tsx'),
      vite.warmupRequest('/src/firebase.ts'),
      vite.warmupRequest('/src/pages/AboutPage.tsx'),
      vite.warmupRequest('/src/pages/FixturesPage.tsx'),
      vite.warmupRequest('/src/pages/StandingsPage.tsx'),
      vite.warmupRequest('/src/pages/NewsPage.tsx'),
      vite.warmupRequest('/src/pages/ShopPage.tsx'),
      vite.warmupRequest('/src/pages/ContactPage.tsx'),
      vite.warmupRequest('/src/pages/MembershipPage.tsx'),
      vite.warmupRequest('/src/pages/CertificateVerifyPage.tsx'),
      vite.warmupRequest('/src/pages/AdminPage.tsx'),
      vite.warmupRequest('/src/pages/SalesPage.tsx'),
    ]);
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`⚽ Halaba City FC Server listening on http://${HOST}:${PORT}`);
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`[Server Notice] Port ${PORT} already in use. Retrying or keeping running...`);
    } else {
      console.error('[Server Listen Error]:', err);
    }
  });
}

startServer().catch((err) => {
  console.error('[Failed to start server]:', err);
});
