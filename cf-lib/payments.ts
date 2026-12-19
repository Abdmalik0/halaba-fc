/**
 * Shared Chapa Payment Backend Module for HALABA City FC (Stage 1)
 *
 * Designed for Cloudflare Pages Functions using standard Web APIs and Web Crypto
 * (no Node-only dependencies). Enforces server-side pricing validation,
 * unpredictable CSPRNG tx_ref generation, durable D1 transaction records,
 * server-to-server Chapa verification, and atomic duplicate/concurrency protection.
 */

import {
  CloudflareEnv,
  D1Database,
  cleanString,
  detectTableSchema,
  fromDbBool,
  isDevPreviewEnvironment,
  isValidId,
  normalizeLocalizedText,
  nowIso,
  safeJsonParse,
} from './d1';
import { requireAdminAuth } from './firebaseAuth';
import { ensureSalesSchema } from './salesAuth';

export type PaymentType = 'SHOP_ORDER' | 'DONATION' | 'MEMBERSHIP';
export type PaymentTransactionStatus = 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
export type MembershipTierCode = 'SUPPORTER' | 'STANDARD' | 'PREMIUM';

export const ALLOWED_CURRENCY = 'ETB' as const;

export const ALLOWED_PAYMENT_TYPES = new Set<PaymentType>([
  'SHOP_ORDER',
  'DONATION',
  'MEMBERSHIP',
]);

export const MEMBERSHIP_TIER_PRICES: Record<MembershipTierCode, number> = {
  SUPPORTER: 200,
  STANDARD: 500,
  PREMIUM: 1000,
};

export const MIN_DONATION_ETB = 1;
export const MAX_DONATION_ETB = 1_000_000;
export const MIN_SHOP_QUANTITY = 1;
export const MAX_SHOP_QUANTITY = 20;

const PRODUCT_CANDIDATE_TABLES = [
  'products',
  'shop_products',
  'shop_items',
  'merchandise',
] as const;

const DEFAULT_FIREBASE_PROJECT_ID = 'halabafc';
const CANONICAL_SITE_ORIGIN = 'https://halabacitysc.com';
const CHAPA_INITIALIZE_URL = 'https://api.chapa.co/v1/transaction/initialize';
const CHAPA_VERIFY_BASE_URL = 'https://api.chapa.co/v1/transaction/verify';
const TX_REF_REGEX = /^[a-zA-Z0-9_-]{8,100}$/;
export const CERTIFICATE_ID_REGEX = /^HCFC-CERT-[A-Z0-9]{8,24}$/i;

export interface DonationCertificateRow {
  id: string;
  certificate_id: string;
  tx_ref: string;
  payment_transaction_id: string;
  reference_number: string | null;
  donor_name: string | null;
  amount: number;
  currency: string;
  purpose: string | null;
  donation_date: string;
  created_at: string;
}

const PRODUCTION_BASE_HOSTS: RegExp[] = [
  /^(?:www\.)?halabacitysc\.com$/i,
  /^(?:[a-z0-9-]+\.)?halaba-fc\.pages\.dev$/i,
  /^halaba-fc\.pages\.dev$/i,
];

const DEV_PREVIEW_BASE_HOSTS: RegExp[] = [
  /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/i,
  /^ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i,
  /^[a-z0-9-]+\.europe-west2\.run\.app$/i,
];

export class PaymentHttpError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'PaymentHttpError';
    this.status = status;
    this.code = code;
  }
}

export interface PaymentTransactionRow {
  id: string;
  tx_ref: string;
  payment_type: PaymentType;
  status: PaymentTransactionStatus;
  expected_amount: number;
  paid_amount: number | null;
  currency: string;
  reference_number: string | null;
  verify_token_hash: string;
  item_id: string | null;
  quantity: number | null;
  membership_tier: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  purpose: string | null;
  metadata_json: string | null;
  chapa_status: string | null;
  chapa_reference: string | null;
  checkout_url: string | null;
  failure_reason: string | null;
  is_live_mode: number;
  created_at: string;
  updated_at: string;
  verified_at: string | null;
}

export interface ResolvedChapaConfig {
  configured: boolean;
  isLiveMode: boolean;
  secretKey: string;
}

export interface AuthoritativeProduct {
  id: string;
  name: string;
  price: number;
  inStock: boolean;
  source: 'cloudflare-d1' | 'firestore';
}

export interface PaymentModuleOptions {
  fetcher?: typeof fetch;
}

export function isValidChapaSecretKey(secretKey: unknown): secretKey is string {
  if (typeof secretKey !== 'string') return false;
  const trimmed = secretKey.trim();
  return (
    trimmed.length >= 16 &&
    trimmed.startsWith('CHASECK') &&
    !trimmed.includes('sample_secret_key')
  );
}

export function resolveChapaConfig(env?: CloudflareEnv): ResolvedChapaConfig {
  const rawKey = typeof env?.CHAPA_SECRET_KEY === 'string' ? env.CHAPA_SECRET_KEY.trim() : '';
  if (!isValidChapaSecretKey(rawKey)) {
    return {
      configured: false,
      isLiveMode: false,
      secretKey: '',
    };
  }
  const isTestKey = rawKey.startsWith('CHASECK_TEST-');
  return {
    configured: true,
    isLiveMode: !isTestKey,
    secretKey: rawKey,
  };
}

export function isValidChapaCheckoutUrl(urlStr: unknown): urlStr is string {
  if (typeof urlStr !== 'string' || !urlStr.trim()) return false;
  try {
    const parsed = new URL(urlStr.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'checkout.chapa.co' || host.endsWith('.chapa.co');
  } catch {
    return false;
  }
}

export function resolvePublicBaseUrl(request: Request, env?: CloudflareEnv): string {
  const configured = typeof env?.PUBLIC_BASE_URL === 'string'
    ? env.PUBLIC_BASE_URL.trim().replace(/\/+$/, '')
    : '';

  if (configured) {
    try {
      const parsed = new URL(configured);
      const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocal)) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed PUBLIC_BASE_URL and fall back safely
    }
  }

  try {
    const reqUrl = new URL(request.url);
    const host = reqUrl.host.trim();
    const isProdHost = PRODUCTION_BASE_HOSTS.some((re) => re.test(host));
    const isDevHost =
      isDevPreviewEnvironment(request, env) &&
      DEV_PREVIEW_BASE_HOSTS.some((re) => re.test(host));

    if (isProdHost || isDevHost) {
      const isLocal = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(host);
      const protocol = isLocal && reqUrl.protocol === 'http:' ? 'http:' : 'https:';
      return `${protocol}//${host}`;
    }
  } catch {
    // Fall back to canonical production domain
  }

  return 'https://halabacitysc.com';
}

export function generateServerTxRef(paymentType: PaymentType): string {
  const prefix =
    paymentType === 'SHOP_ORDER'
      ? 'halaba-shop'
      : paymentType === 'DONATION'
      ? 'halaba-donate'
      : 'halaba-mem';

  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${hex}`;
}

export function generateVerificationReference(paymentType: PaymentType): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();

  if (paymentType === 'SHOP_ORDER') {
    return `HCFC-SHOP-${token}`;
  }
  if (paymentType === 'DONATION') {
    return `HCFC-DON-${token}`;
  }
  return `HCFC-2026-M${token}`;
}

export function generateDonationCertificateId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `HCFC-CERT-${token}`;
}

export function buildCertificateVerificationUrl(certificateId: string): string {
  return `${CANONICAL_SITE_ORIGIN}/verify-certificate?id=${encodeURIComponent(certificateId)}`;
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function constantTimeEqual(a: string, b: string): boolean {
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

export function amountsMatch(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.round(a * 100) === Math.round(b * 100);
}

export function normalizeEtbAmount(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  const rounded = Math.round(num * 100) / 100;
  if (Math.abs(num - rounded) > 1e-6) return null;
  return rounded;
}

export function normalizePaymentType(rawType: unknown): PaymentType | null {
  if (typeof rawType !== 'string') return null;
  const upper = rawType.trim().toUpperCase();
  if (upper === 'SHOP_ORDER' || upper === 'DONATION' || upper === 'MEMBERSHIP') {
    return upper;
  }
  return null;
}

export function normalizeMembershipTier(rawTier: unknown): MembershipTierCode | null {
  if (typeof rawTier !== 'string') return null;
  const upper = rawTier.trim().toUpperCase();
  if (upper === 'SUPPORTER' || upper === 'STANDARD' || upper === 'PREMIUM') {
    return upper;
  }
  return null;
}

interface FirestoreTypedValue {
  stringValue?: string;
  integerValue?: string | number;
  doubleValue?: number;
  booleanValue?: boolean;
  mapValue?: { fields?: Record<string, FirestoreTypedValue> };
}

function readFirestoreNumber(val?: FirestoreTypedValue): number | null {
  if (!val) return null;
  if (typeof val.doubleValue === 'number' && Number.isFinite(val.doubleValue)) {
    return val.doubleValue;
  }
  if (val.integerValue !== undefined) {
    const parsed = Number(val.integerValue);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function readFirestoreProductName(val?: FirestoreTypedValue, fallback = 'Halaba FC Merchandise'): string {
  if (!val) return fallback;
  if (typeof val.stringValue === 'string' && val.stringValue.trim()) {
    return val.stringValue.trim();
  }
  const en = val.mapValue?.fields?.en?.stringValue;
  if (typeof en === 'string' && en.trim()) {
    return en.trim();
  }
  return fallback;
}

export async function resolveAuthoritativeShopProduct(
  db: D1Database,
  env: CloudflareEnv,
  itemId: string,
  fetcher: typeof fetch = fetch
): Promise<AuthoritativeProduct> {
  if (!isValidId(itemId)) {
    throw new PaymentHttpError(400, 'Invalid shop product ID format.');
  }

  // 1. Primary authoritative lookup: Cloudflare D1 product table if present
  const schema = await detectTableSchema(db, 'products_schema', PRODUCT_CANDIDATE_TABLES);
  if (schema.tableName) {
    const row = await db
      .prepare(`SELECT * FROM "${schema.tableName}" WHERE "id" = ? LIMIT 1`)
      .bind(itemId)
      .first<Record<string, unknown>>();

    if (!row) {
      throw new PaymentHttpError(404, 'Unknown shop product.');
    }

    const nameObj = normalizeLocalizedText(row.name_json ?? row.name, 'Halaba FC Merchandise');
    const price = normalizeEtbAmount(row.price);
    const inStock = fromDbBool(row.in_stock ?? row.inStock, true);

    if (!inStock) {
      throw new PaymentHttpError(400, 'Selected shop product is currently out of stock.');
    }
    if (price === null || price <= 0) {
      throw new PaymentHttpError(422, 'Selected shop product does not have a valid server price.');
    }

    return {
      id: String(row.id || itemId),
      name: nameObj.en || 'Halaba FC Merchandise',
      price,
      inStock,
      source: 'cloudflare-d1',
    };
  }

  // 2. Secondary authoritative lookup: Public Firestore /products/{itemId} document
  const projectId = (env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/products/${encodeURIComponent(itemId)}`;

  let docRes: Response;
  try {
    docRes = await fetcher(docUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new PaymentHttpError(
      503,
      'Authoritative shop product catalog is currently unavailable. Please try again later.'
    );
  }

  if (docRes.status === 404) {
    // Distinguish whether Firestore products catalog has items vs is unseeded
    try {
      const listUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/products?pageSize=1`;
      const listRes = await fetcher(listUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (listRes.ok) {
        const listJson = (await listRes.json()) as { documents?: unknown[] };
        if (!Array.isArray(listJson?.documents) || listJson.documents.length === 0) {
          throw new PaymentHttpError(
            503,
            'Authoritative shop product pricing is not configured in D1 or Firestore yet.'
          );
        }
      }
    } catch (err) {
      if (err instanceof PaymentHttpError) throw err;
    }
    throw new PaymentHttpError(404, 'Unknown shop product.');
  }

  if (!docRes.ok) {
    throw new PaymentHttpError(
      503,
      'Authoritative shop product catalog could not be verified. Please try again later.'
    );
  }

  const docJson = (await docRes.json()) as {
    fields?: Record<string, FirestoreTypedValue>;
  };
  const fields = docJson?.fields;
  if (!fields || typeof fields !== 'object') {
    throw new PaymentHttpError(422, 'Product record is missing pricing fields.');
  }

  const inStock =
    fields.inStock?.booleanValue !== undefined ? fields.inStock.booleanValue : true;
  if (!inStock) {
    throw new PaymentHttpError(400, 'Selected shop product is currently out of stock.');
  }

  const price = normalizeEtbAmount(readFirestoreNumber(fields.price));
  if (price === null || price <= 0) {
    throw new PaymentHttpError(422, 'Selected shop product does not have a valid server price.');
  }

  return {
    id: itemId,
    name: readFirestoreProductName(fields.name, 'Halaba FC Merchandise'),
    price,
    inStock,
    source: 'firestore',
  };
}

export interface ValidatedPaymentInitInput {
  paymentType: PaymentType;
  expectedAmount: number;
  currency: 'ETB';
  fullName: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  cityOrRegion: string;
  itemId: string | null;
  quantity: number | null;
  membershipTier: MembershipTierCode | null;
  purpose: string | null;
  metadata: Record<string, unknown>;
  title: string;
  description: string;
}

export async function validatePaymentInitializationInput(
  db: D1Database,
  env: CloudflareEnv,
  body: Record<string, unknown>,
  fetcher: typeof fetch = fetch
): Promise<ValidatedPaymentInitInput> {
  const paymentType = normalizePaymentType(body.type ?? body.paymentType);
  if (!paymentType) {
    throw new PaymentHttpError(
      400,
      'Invalid or missing payment type. Allowed types: SHOP_ORDER, DONATION, MEMBERSHIP.'
    );
  }

  if (body.currency !== undefined && body.currency !== null && body.currency !== '') {
    const requestedCurrency = String(body.currency).trim().toUpperCase();
    if (requestedCurrency !== ALLOWED_CURRENCY) {
      throw new PaymentHttpError(400, 'Unsupported currency. Only ETB is accepted.');
    }
  }

  const fullName = cleanString(body.fullName, 160);
  if (!fullName || fullName.length < 2) {
    throw new PaymentHttpError(400, 'Full name is required (minimum 2 characters).');
  }

  const rawPhone = cleanString(body.phone, 40);
  const cleanPhone = rawPhone ? rawPhone.replace(/[^\d+]/g, '') : '';
  const digitCount = cleanPhone.replace(/\D/g, '').length;
  if (!cleanPhone || digitCount < 8 || digitCount > 15) {
    throw new PaymentHttpError(400, 'A valid phone number is required.');
  }

  const rawEmail = cleanString(body.email, 160);
  let email = '';
  if (rawEmail) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      throw new PaymentHttpError(400, 'Invalid email address format.');
    }
    email = rawEmail;
  }

  const nameParts = fullName.split(/\s+/);
  const firstName = (nameParts[0] || 'Halaba').slice(0, 80);
  const lastName = (nameParts.slice(1).join(' ') || 'Supporter').slice(0, 80);
  const cityOrRegion = cleanString(body.cityOrRegion, 120) || 'Halaba Kulito';

  const hasClientAmount =
    body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== '';
  let parsedClientAmount: number | null = null;
  if (hasClientAmount) {
    parsedClientAmount = normalizeEtbAmount(body.amount);
    if (parsedClientAmount === null) {
      throw new PaymentHttpError(400, 'Invalid payment amount. Must be a positive ETB number.');
    }
  }

  if (paymentType === 'MEMBERSHIP') {
    const tier = normalizeMembershipTier(body.tier ?? body.membershipTier);
    if (!tier) {
      throw new PaymentHttpError(
        400,
        'Invalid membership tier. Allowed tiers: SUPPORTER, STANDARD, PREMIUM.'
      );
    }

    const expectedAmount = MEMBERSHIP_TIER_PRICES[tier];
    if (parsedClientAmount !== null && !amountsMatch(parsedClientAmount, expectedAmount)) {
      throw new PaymentHttpError(
        400,
        `Payment amount does not match authoritative ${tier} membership fee (${expectedAmount} ETB).`
      );
    }

    const dateOfBirth = cleanString(body.dateOfBirth, 32) || '';
    const gender = cleanString(body.gender, 32) || '';
    const preferredLanguage = cleanString(body.preferredLanguage, 16) || 'en';

    return {
      paymentType,
      expectedAmount,
      currency: ALLOWED_CURRENCY,
      fullName,
      firstName,
      lastName,
      phone: cleanPhone,
      email,
      cityOrRegion,
      itemId: null,
      quantity: null,
      membershipTier: tier,
      purpose: `${tier} Membership`,
      metadata: {
        tier,
        dateOfBirth,
        gender,
        preferredLanguage,
        cityOrRegion,
      },
      title: `Halaba FC ${tier} Membership`,
      description: `Official membership registration fee (${expectedAmount} ETB)`,
    };
  }

  if (paymentType === 'DONATION') {
    if (parsedClientAmount === null) {
      throw new PaymentHttpError(
        400,
        `A valid donation amount between ${MIN_DONATION_ETB} and ${MAX_DONATION_ETB} ETB is required.`
      );
    }
    if (parsedClientAmount < MIN_DONATION_ETB || parsedClientAmount > MAX_DONATION_ETB) {
      throw new PaymentHttpError(
        400,
        `Donation amount must be between ${MIN_DONATION_ETB} and ${MAX_DONATION_ETB} ETB.`
      );
    }

    const donationObj =
      body.donationDetails && typeof body.donationDetails === 'object' && !Array.isArray(body.donationDetails)
        ? (body.donationDetails as Record<string, unknown>)
        : {};
    const purpose =
      cleanString(donationObj.purpose ?? body.purpose, 160) || 'General Club Support';

    return {
      paymentType,
      expectedAmount: parsedClientAmount,
      currency: ALLOWED_CURRENCY,
      fullName,
      firstName,
      lastName,
      phone: cleanPhone,
      email,
      cityOrRegion,
      itemId: null,
      quantity: null,
      membershipTier: null,
      purpose,
      metadata: {
        purpose,
        supporterName: fullName,
      },
      title: 'Halaba City FC Supporter Donation',
      description: `Club Donation: ${purpose} (${parsedClientAmount} ETB)`,
    };
  }

  // SHOP_ORDER
  const shopObj =
    body.shopOrderDetails && typeof body.shopOrderDetails === 'object' && !Array.isArray(body.shopOrderDetails)
      ? (body.shopOrderDetails as Record<string, unknown>)
      : {};

  const itemId = cleanString(shopObj.itemId ?? body.itemId, 128);
  if (!itemId || !isValidId(itemId)) {
    throw new PaymentHttpError(400, 'A valid shop itemId is required for shop orders.');
  }

  const rawQuantity = shopObj.quantity ?? body.quantity ?? 1;
  const quantityNum = Number(rawQuantity);
  if (
    !Number.isInteger(quantityNum) ||
    quantityNum < MIN_SHOP_QUANTITY ||
    quantityNum > MAX_SHOP_QUANTITY
  ) {
    throw new PaymentHttpError(
      400,
      `Quantity must be a whole number between ${MIN_SHOP_QUANTITY} and ${MAX_SHOP_QUANTITY}.`
    );
  }

  const product = await resolveAuthoritativeShopProduct(db, env, itemId, fetcher);
  const expectedAmount = Math.round(product.price * quantityNum * 100) / 100;

  if (parsedClientAmount !== null && !amountsMatch(parsedClientAmount, expectedAmount)) {
    throw new PaymentHttpError(
      400,
      'Submitted order total does not match authoritative product price and quantity.'
    );
  }

  const size = cleanString(shopObj.size ?? body.size, 32) || 'Standard';
  const streetAddress = cleanString(shopObj.streetAddress, 240) || '';
  const city = cleanString(shopObj.city, 120) || cityOrRegion;
  const subcityOrRegion = cleanString(shopObj.subcityOrRegion, 120) || city;

  return {
    paymentType,
    expectedAmount,
    currency: ALLOWED_CURRENCY,
    fullName,
    firstName,
    lastName,
    phone: cleanPhone,
    email,
    cityOrRegion: city,
    itemId: product.id,
    quantity: quantityNum,
    membershipTier: null,
    purpose: `Shop Order: ${product.name}`,
    metadata: {
      itemId: product.id,
      itemName: product.name,
      unitPrice: product.price,
      quantity: quantityNum,
      pricingSource: product.source,
      size,
      streetAddress,
      city,
      subcityOrRegion,
    },
    title: `Halaba FC Shop: ${product.name}`.slice(0, 50),
    description: `Merchandise order: ${product.name} (Size: ${size}, Qty: ${quantityNum}) - ${expectedAmount} ETB`,
  };
}

export interface InitializePaymentResult {
  status: number;
  payload: Record<string, unknown>;
}

export async function initializeChapaPayment(
  request: Request,
  env: CloudflareEnv,
  db: D1Database,
  body: Record<string, unknown>,
  options?: PaymentModuleOptions
): Promise<InitializePaymentResult> {
  const fetcher = options?.fetcher || fetch;
  const chapaConfig = resolveChapaConfig(env);

  if (!chapaConfig.configured) {
    throw new PaymentHttpError(
      503,
      'Payment gateway is not configured on the server.'
    );
  }

  const validated = await validatePaymentInitializationInput(db, env, body, fetcher);

  const txId = crypto.randomUUID();
  const txRef = generateServerTxRef(validated.paymentType);
  const verifyToken = crypto.randomUUID();
  const verifyTokenHash = await sha256Hex(verifyToken);
  const timestamp = nowIso();
  const payerEmail =
    validated.email || `supporter-${txRef.slice(-8)}@halabacitysc.com`;

  // Persist PENDING transaction record in D1 BEFORE invoking Chapa
  await db
    .prepare(
      `INSERT INTO payment_transactions (
        id, tx_ref, payment_type, status, expected_amount, currency,
        verify_token_hash, item_id, quantity, membership_tier,
        customer_name, customer_phone, customer_email, purpose,
        metadata_json, is_live_mode, created_at, updated_at
      ) VALUES (?, ?, ?, 'PENDING', ?, 'ETB', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      txId,
      txRef,
      validated.paymentType,
      validated.expectedAmount,
      verifyTokenHash,
      validated.itemId,
      validated.quantity,
      validated.membershipTier,
      validated.fullName,
      validated.phone,
      payerEmail,
      validated.purpose,
      JSON.stringify(validated.metadata),
      chapaConfig.isLiveMode ? 1 : 0,
      timestamp,
      timestamp
    )
    .run();

  const baseUrl = resolvePublicBaseUrl(request, env);
  const chapaPayload = {
    amount: String(validated.expectedAmount),
    currency: ALLOWED_CURRENCY,
    email: payerEmail,
    first_name: validated.firstName,
    last_name: validated.lastName,
    phone_number: validated.phone,
    tx_ref: txRef,
    callback_url: `${baseUrl}/api/verify-payment/${encodeURIComponent(txRef)}`,
    return_url: `${baseUrl}/?tx_ref=${encodeURIComponent(txRef)}&payment_completed=true&payment_type=${encodeURIComponent(validated.paymentType)}`,
    'customization[title]': validated.title,
    'customization[description]': validated.description,
  };

  let chapaRes: Response;
  let chapaJson: { status?: unknown; message?: unknown; data?: { checkout_url?: unknown } } | null = null;

  try {
    chapaRes = await fetcher(CHAPA_INITIALIZE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${chapaConfig.secretKey}`,
      },
      body: JSON.stringify(chapaPayload),
    });
    chapaJson = (await chapaRes.json()) as {
      status?: unknown;
      message?: unknown;
      data?: { checkout_url?: unknown };
    };
  } catch {
    await db
      .prepare(
        `UPDATE payment_transactions
         SET status = 'FAILED', chapa_status = 'network_error', failure_reason = ?, updated_at = ?
         WHERE tx_ref = ? AND status = 'PENDING'`
      )
      .bind('Chapa gateway request failed', nowIso(), txRef)
      .run();

    throw new PaymentHttpError(
      502,
      'Unable to reach Chapa payment gateway. Please try again later.'
    );
  }

  const checkoutUrl = chapaJson?.data?.checkout_url;
  if (
    !chapaRes.ok ||
    chapaJson?.status !== 'success' ||
    !isValidChapaCheckoutUrl(checkoutUrl)
  ) {
    await db
      .prepare(
        `UPDATE payment_transactions
         SET status = 'FAILED', chapa_status = ?, failure_reason = ?, updated_at = ?
         WHERE tx_ref = ? AND status = 'PENDING'`
      )
      .bind(
        `http_${chapaRes.status}`,
        'Chapa initialization rejected by payment gateway',
        nowIso(),
        txRef
      )
      .run();

    throw new PaymentHttpError(
      502,
      'Payment gateway rejected initialization request. Please try again.'
    );
  }

  await db
    .prepare(
      `UPDATE payment_transactions
       SET chapa_status = 'initialized', checkout_url = ?, updated_at = ?
       WHERE tx_ref = ?`
    )
    .bind(checkoutUrl, nowIso(), txRef)
    .run();

  return {
    status: 200,
    payload: {
      success: true,
      tx_ref: txRef,
      verify_token: verifyToken,
      checkout_url: checkoutUrl,
      amount: String(validated.expectedAmount),
      expectedAmount: validated.expectedAmount,
      currency: ALLOWED_CURRENCY,
      paymentType: validated.paymentType,
      type: validated.paymentType,
      ...(validated.membershipTier ? { tier: validated.membershipTier } : {}),
      isSandbox: false,
      message: 'Payment initialized successfully. Complete payment on Chapa to verify.',
    },
  };
}

function isMissingCertificateTableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return msg.includes('no such table') && msg.includes('donation_certificates');
}

export async function ensureDonationCertificateForRow(
  db: D1Database,
  row: PaymentTransactionRow
): Promise<DonationCertificateRow | null> {
  if (row.payment_type !== 'DONATION' || row.status !== 'PAID') {
    return null;
  }

  try {
    const existing = await db
      .prepare('SELECT * FROM donation_certificates WHERE tx_ref = ? LIMIT 1')
      .bind(row.tx_ref)
      .first<DonationCertificateRow>();

    if (existing) {
      return existing;
    }

    const metadata = safeJsonParse<Record<string, unknown>>(row.metadata_json, {});
    const purpose =
      row.purpose ||
      (typeof metadata.purpose === 'string' && metadata.purpose
        ? metadata.purpose
        : 'General Club Support');
    const amount = Number(row.paid_amount ?? row.expected_amount) || row.expected_amount;
    const donationDate = row.verified_at || row.updated_at || nowIso();
    const createdAt = nowIso();
    const certRowId = crypto.randomUUID();
    const certificateId = generateDonationCertificateId();

    await db
      .prepare(
        `INSERT INTO donation_certificates (
          id, certificate_id, tx_ref, payment_transaction_id, reference_number,
          donor_name, amount, currency, purpose, donation_date, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ETB', ?, ?, ?)
        ON CONFLICT(tx_ref) DO NOTHING`
      )
      .bind(
        certRowId,
        certificateId,
        row.tx_ref,
        row.id,
        row.reference_number,
        row.customer_name || null,
        amount,
        purpose,
        donationDate,
        createdAt
      )
      .run();

    const persisted = await db
      .prepare('SELECT * FROM donation_certificates WHERE tx_ref = ? LIMIT 1')
      .bind(row.tx_ref)
      .first<DonationCertificateRow>();

    return persisted || null;
  } catch (err) {
    if (isMissingCertificateTableError(err)) {
      return null;
    }
    throw err;
  }
}

export async function verifyDonationCertificateById(
  db: D1Database,
  certificateIdRaw: string
): Promise<VerifyPaymentResult> {
  const certificateId = typeof certificateIdRaw === 'string' ? certificateIdRaw.trim().toUpperCase() : '';
  if (!certificateId || !CERTIFICATE_ID_REGEX.test(certificateId)) {
    throw new PaymentHttpError(400, 'Invalid certificate ID format.');
  }

  let row: {
    certificate_id: string;
    amount: number;
    currency: string;
    purpose: string | null;
    donation_date: string;
    paid_amount: number | null;
    verified_at: string | null;
  } | null = null;

  try {
    row = await db
      .prepare(
        `SELECT
           dc.certificate_id,
           dc.amount,
           dc.currency,
           dc.purpose,
           dc.donation_date,
           pt.paid_amount,
           pt.verified_at
         FROM donation_certificates dc
         INNER JOIN payment_transactions pt
           ON pt.tx_ref = dc.tx_ref AND pt.id = dc.payment_transaction_id
         WHERE UPPER(dc.certificate_id) = ?
           AND pt.payment_type = 'DONATION'
           AND pt.status = 'PAID'
         LIMIT 1`
      )
      .bind(certificateId)
      .first<{
        certificate_id: string;
        amount: number;
        currency: string;
        purpose: string | null;
        donation_date: string;
        paid_amount: number | null;
        verified_at: string | null;
      }>();
  } catch (err) {
    if (isMissingCertificateTableError(err)) {
      throw new PaymentHttpError(
        503,
        'Certificate verification storage is not initialized yet.'
      );
    }
    throw err;
  }

  if (!row) {
    return {
      status: 404,
      payload: {
        success: false,
        valid: false,
        error: 'Certificate not found or associated donation is not verified.',
      },
    };
  }

  const verifiedAmount = Number(row.paid_amount ?? row.amount) || 0;
  const donationDate = row.verified_at || row.donation_date;

  return {
    status: 200,
    payload: {
      success: true,
      valid: true,
      certificateId: row.certificate_id,
      clubName: 'HALABA City FC',
      amount: verifiedAmount,
      currency: ALLOWED_CURRENCY,
      purpose: row.purpose || 'General Club Support',
      donationDate,
      verifiedAt: donationDate,
      verificationUrl: buildCertificateVerificationUrl(row.certificate_id),
    },
  };
}

function formatReceiptDetails(
  row: PaymentTransactionRow,
  certificate?: DonationCertificateRow | null
) {
  const metadata = safeJsonParse<Record<string, unknown>>(row.metadata_json, {});
  if (row.payment_type === 'SHOP_ORDER') {
    return {
      order: {
        orderNumber: row.reference_number,
        itemId: row.item_id || metadata.itemId || 'unknown',
        itemName: metadata.itemName || 'Halaba FC Merchandise',
        quantity: row.quantity || metadata.quantity || 1,
        size: metadata.size || 'Standard',
        amount: row.paid_amount ?? row.expected_amount,
        fullName: row.customer_name || '',
        email: row.customer_email || '',
        phone: row.customer_phone || '',
        streetAddress: metadata.streetAddress || '',
        city: metadata.city || 'Halaba Kulito',
        subcityOrRegion: metadata.subcityOrRegion || '',
        status: 'PAID',
        tx_ref: row.tx_ref,
        verifiedAt: row.verified_at,
      },
    };
  }
  if (row.payment_type === 'DONATION') {
    const certificateId = certificate?.certificate_id;
    return {
      donation: {
        donationNumber: row.reference_number,
        fullName: row.customer_name || '',
        email: row.customer_email || '',
        phone: row.customer_phone || '',
        amount: row.paid_amount ?? row.expected_amount,
        purpose: row.purpose || metadata.purpose || 'General Club Support',
        status: 'COMPLETED',
        tx_ref: row.tx_ref,
        verifiedAt: row.verified_at,
        ...(certificateId
          ? {
              certificateId,
              certificateUrl: buildCertificateVerificationUrl(certificateId),
            }
          : {}),
      },
    };
  }
  return {
    member: {
      fullName: row.customer_name || '',
      dateOfBirth: metadata.dateOfBirth || '',
      gender: metadata.gender || '',
      phone: row.customer_phone || '',
      email: row.customer_email || '',
      cityOrRegion: metadata.cityOrRegion || 'Halaba Kulito',
      membershipType: row.membership_tier || metadata.tier || 'STANDARD',
      preferredLanguage: metadata.preferredLanguage || 'en',
      referenceNumber: row.reference_number,
      amountPaid: String(row.paid_amount ?? row.expected_amount),
      tx_ref: row.tx_ref,
      status: 'APPROVED',
      verifiedAt: row.verified_at,
    },
  };
}

function buildVerifiedResponsePayload(
  row: PaymentTransactionRow,
  includeFullDetails: boolean,
  alreadyVerified: boolean,
  certificate?: DonationCertificateRow | null
): Record<string, unknown> {
  return {
    success: true,
    verified: true,
    alreadyVerified,
    status: 'PAID',
    tx_ref: row.tx_ref,
    paymentType: row.payment_type,
    type: row.payment_type,
    referenceNumber: row.reference_number,
    amount: String(row.paid_amount ?? row.expected_amount),
    expectedAmount: row.expected_amount,
    currency: row.currency,
    ...(row.membership_tier ? { tier: row.membership_tier } : {}),
    ...(certificate
      ? {
          certificateId: certificate.certificate_id,
          certificateUrl: buildCertificateVerificationUrl(certificate.certificate_id),
        }
      : {}),
    verifiedAt: row.verified_at,
    ...(includeFullDetails ? formatReceiptDetails(row, certificate) : {}),
  };
}

async function isAuthorizedForReceiptPii(
  request: Request,
  env: CloudflareEnv,
  row: PaymentTransactionRow,
  providedVerifyToken?: string
): Promise<boolean> {
  const tokenFromHeader = request.headers.get('X-Verify-Token') || '';
  const urlToken = new URL(request.url).searchParams.get('token') || '';
  const candidateToken = (providedVerifyToken || tokenFromHeader || urlToken).trim();

  if (candidateToken) {
    const candidateHash = await sha256Hex(candidateToken);
    if (constantTimeEqual(candidateHash, row.verify_token_hash)) {
      return true;
    }
  }

  if (request.headers.get('Authorization')) {
    const adminCheck = await requireAdminAuth(request, env);
    if (adminCheck.ok) {
      return true;
    }
  }

  return false;
}

export interface VerifyPaymentResult {
  status: number;
  payload: Record<string, unknown>;
}

export async function verifyChapaPayment(
  request: Request,
  env: CloudflareEnv,
  db: D1Database,
  txRefRaw: string,
  options?: PaymentModuleOptions & { verifyToken?: string }
): Promise<VerifyPaymentResult> {
  const txRef = typeof txRefRaw === 'string' ? txRefRaw.trim() : '';
  if (!txRef || !TX_REF_REGEX.test(txRef)) {
    throw new PaymentHttpError(400, 'Invalid or missing transaction reference (tx_ref).');
  }

  const existing = await db
    .prepare('SELECT * FROM payment_transactions WHERE tx_ref = ? LIMIT 1')
    .bind(txRef)
    .first<PaymentTransactionRow>();

  if (!existing) {
    throw new PaymentHttpError(404, 'Transaction not found for the supplied reference.');
  }

  const includeFullDetails = await isAuthorizedForReceiptPii(
    request,
    env,
    existing,
    options?.verifyToken
  );

  // Idempotent return if already durably verified as PAID
  if (existing.status === 'PAID' && existing.reference_number) {
    const certificate =
      existing.payment_type === 'DONATION'
        ? await ensureDonationCertificateForRow(db, existing)
        : null;
    return {
      status: 200,
      payload: buildVerifiedResponsePayload(existing, includeFullDetails, true, certificate),
    };
  }

  if (existing.status === 'CANCELLED') {
    return {
      status: 200,
      payload: {
        success: false,
        verified: false,
        status: 'CANCELLED',
        tx_ref: existing.tx_ref,
        paymentType: existing.payment_type,
        type: existing.payment_type,
        message: 'Payment was cancelled and cannot be completed.',
      },
    };
  }

  const chapaConfig = resolveChapaConfig(env);
  if (!chapaConfig.configured) {
    throw new PaymentHttpError(503, 'Payment gateway is not configured on the server.');
  }

  const fetcher = options?.fetcher || fetch;
  let verifyRes: Response;
  let verifyJson: {
    status?: unknown;
    message?: unknown;
    data?: Record<string, unknown>;
  } | null = null;

  try {
    verifyRes = await fetcher(`${CHAPA_VERIFY_BASE_URL}/${encodeURIComponent(txRef)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${chapaConfig.secretKey}`,
        Accept: 'application/json',
      },
    });
    verifyJson = (await verifyRes.json()) as {
      status?: unknown;
      message?: unknown;
      data?: Record<string, unknown>;
    };
  } catch {
    throw new PaymentHttpError(
      502,
      'Unable to reach Chapa verification endpoint. Please try again later.'
    );
  }

  if (!verifyRes.ok || !verifyJson || typeof verifyJson !== 'object') {
    throw new PaymentHttpError(
      502,
      'Payment gateway verification request failed.'
    );
  }

  const data = verifyJson.data;
  const topStatus = typeof verifyJson.status === 'string' ? verifyJson.status.trim().toLowerCase() : '';
  const dataStatus =
    data && typeof data.status === 'string' ? data.status.trim().toLowerCase() : '';

  if (dataStatus === 'failed' || (topStatus === 'failed' && !dataStatus)) {
    const timestamp = nowIso();
    await db
      .prepare(
        `UPDATE payment_transactions
         SET status = 'FAILED', chapa_status = 'failed', failure_reason = ?, updated_at = ?
         WHERE tx_ref = ? AND status = 'PENDING'`
      )
      .bind('Chapa reported payment failed', timestamp, txRef)
      .run();

    return {
      status: 200,
      payload: {
        success: false,
        verified: false,
        status: 'FAILED',
        tx_ref: existing.tx_ref,
        paymentType: existing.payment_type,
        type: existing.payment_type,
        message: 'Payment failed on the payment gateway.',
      },
    };
  }

  if (dataStatus === 'cancelled' || dataStatus === 'canceled') {
    const timestamp = nowIso();
    await db
      .prepare(
        `UPDATE payment_transactions
         SET status = 'CANCELLED', chapa_status = 'cancelled', failure_reason = ?, updated_at = ?
         WHERE tx_ref = ? AND status = 'PENDING'`
      )
      .bind('Chapa reported payment cancelled', timestamp, txRef)
      .run();

    return {
      status: 200,
      payload: {
        success: false,
        verified: false,
        status: 'CANCELLED',
        tx_ref: existing.tx_ref,
        paymentType: existing.payment_type,
        type: existing.payment_type,
        message: 'Payment was cancelled on the payment gateway.',
      },
    };
  }

  if (topStatus !== 'success' || dataStatus !== 'success' || !data) {
    await db
      .prepare(
        `UPDATE payment_transactions
         SET chapa_status = ?, updated_at = ?
         WHERE tx_ref = ? AND status = 'PENDING'`
      )
      .bind(dataStatus || topStatus || 'pending', nowIso(), txRef)
      .run();

    return {
      status: 200,
      payload: {
        success: false,
        verified: false,
        status: existing.status,
        tx_ref: existing.tx_ref,
        paymentType: existing.payment_type,
        type: existing.payment_type,
        message: 'Payment has not been completed or verified yet on Chapa.',
      },
    };
  }

  // Strict server-side integrity validation against Chapa verification response
  const returnedTxRef = typeof data.tx_ref === 'string' ? data.tx_ref.trim() : '';
  if (returnedTxRef !== existing.tx_ref) {
    await db
      .prepare(
        `UPDATE payment_transactions
         SET chapa_status = 'mismatch_tx_ref', failure_reason = ?, updated_at = ?
         WHERE tx_ref = ? AND status = 'PENDING'`
      )
      .bind('Gateway verification tx_ref mismatch', nowIso(), txRef)
      .run();

    throw new PaymentHttpError(
      422,
      'Payment verification failed: transaction reference mismatch.'
    );
  }

  const returnedCurrency = typeof data.currency === 'string' ? data.currency.trim().toUpperCase() : '';
  if (returnedCurrency !== ALLOWED_CURRENCY) {
    await db
      .prepare(
        `UPDATE payment_transactions
         SET chapa_status = 'mismatch_currency', failure_reason = ?, updated_at = ?
         WHERE tx_ref = ? AND status = 'PENDING'`
      )
      .bind('Gateway verification currency mismatch', nowIso(), txRef)
      .run();

    throw new PaymentHttpError(
      422,
      'Payment verification failed: currency mismatch (ETB required).'
    );
  }

  const paidAmount = normalizeEtbAmount(data.amount);
  if (paidAmount === null || !amountsMatch(paidAmount, existing.expected_amount)) {
    await db
      .prepare(
        `UPDATE payment_transactions
         SET chapa_status = 'mismatch_amount', failure_reason = ?, updated_at = ?
         WHERE tx_ref = ? AND status = 'PENDING'`
      )
      .bind('Gateway verification amount mismatch', nowIso(), txRef)
      .run();

    throw new PaymentHttpError(
      422,
      'Payment verification failed: paid amount does not match expected total.'
    );
  }

  const referenceNumber = generateVerificationReference(existing.payment_type);
  const chapaReference =
    typeof data.reference === 'string'
      ? data.reference.trim().slice(0, 128)
      : typeof data.ref_id === 'string'
      ? data.ref_id.trim().slice(0, 128)
      : null;
  const timestamp = nowIso();

  // Atomic conditional transition: guarantees exactly one winner even under concurrency
  const updateResult = await db
    .prepare(
      `UPDATE payment_transactions
       SET status = 'PAID',
           paid_amount = ?,
           reference_number = ?,
           chapa_status = 'success',
           chapa_reference = ?,
           failure_reason = NULL,
           verified_at = ?,
           updated_at = ?
       WHERE tx_ref = ? AND status IN ('PENDING', 'FAILED')`
    )
    .bind(
      paidAmount,
      referenceNumber,
      chapaReference,
      timestamp,
      timestamp,
      txRef
    )
    .run();

  const updatedRow = await db
    .prepare('SELECT * FROM payment_transactions WHERE tx_ref = ? LIMIT 1')
    .bind(txRef)
    .first<PaymentTransactionRow>();

  if (!updatedRow || updatedRow.status !== 'PAID') {
    throw new PaymentHttpError(500, 'Failed to persist verified payment state.');
  }

  const certificate =
    updatedRow.payment_type === 'DONATION'
      ? await ensureDonationCertificateForRow(db, updatedRow)
      : null;

  const wonTransition = Number(updateResult.meta?.changes ?? 0) === 1;
  return {
    status: 200,
    payload: buildVerifiedResponsePayload(updatedRow, includeFullDetails, !wonTransition, certificate),
  };
}

export async function getPaymentTransactionStatus(
  db: D1Database,
  txRefRaw: string
): Promise<VerifyPaymentResult> {
  const txRef = typeof txRefRaw === 'string' ? txRefRaw.trim() : '';
  if (!txRef || !TX_REF_REGEX.test(txRef)) {
    throw new PaymentHttpError(400, 'Invalid or missing transaction reference (tx_ref).');
  }

  const row = await db
    .prepare(
      `SELECT tx_ref, payment_type, status, expected_amount, currency,
              reference_number, membership_tier, created_at, updated_at, verified_at
       FROM payment_transactions
       WHERE tx_ref = ?
       LIMIT 1`
    )
    .bind(txRef)
    .first<{
      tx_ref: string;
      payment_type: PaymentType;
      status: PaymentTransactionStatus;
      expected_amount: number;
      currency: string;
      reference_number: string | null;
      membership_tier: string | null;
      created_at: string;
      updated_at: string;
      verified_at: string | null;
    }>();

  if (!row) {
    return {
      status: 404,
      payload: {
        success: false,
        found: false,
        error: 'Transaction not found.',
      },
    };
  }

  return {
    status: 200,
    payload: {
      success: true,
      found: true,
      tx_ref: row.tx_ref,
      paymentType: row.payment_type,
      type: row.payment_type,
      status: row.status,
      amount: String(row.expected_amount),
      expectedAmount: row.expected_amount,
      currency: row.currency,
      referenceNumber: row.status === 'PAID' ? row.reference_number : null,
      ...(row.membership_tier ? { tier: row.membership_tier } : {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      verifiedAt: row.verified_at,
    },
  };
}

function mapShopOrderRow(row: PaymentTransactionRow) {
  const metadata = safeJsonParse<Record<string, unknown>>(row.metadata_json, {});
  const fulfillmentStatus =
    typeof metadata.fulfillmentStatus === 'string'
      ? metadata.fulfillmentStatus.trim().toUpperCase()
      : '';

  let orderStatus: 'PENDING' | 'PAID' | 'DELIVERED' | 'FAILED' | 'CANCELLED' = 'PENDING';
  if (row.status === 'PAID') {
    orderStatus = fulfillmentStatus === 'DELIVERED' ? 'DELIVERED' : 'PAID';
  } else if (row.status === 'FAILED') {
    orderStatus = 'FAILED';
  } else if (row.status === 'CANCELLED') {
    orderStatus = 'CANCELLED';
  }

  return {
    id: row.id,
    orderNumber: row.reference_number || row.tx_ref,
    itemId: row.item_id || (typeof metadata.itemId === 'string' ? metadata.itemId : 'unknown'),
    itemName:
      typeof metadata.itemName === 'string' && metadata.itemName
        ? metadata.itemName
        : 'Halaba FC Merchandise',
    quantity:
      typeof row.quantity === 'number' && row.quantity > 0
        ? row.quantity
        : Number(metadata.quantity) || 1,
    size: typeof metadata.size === 'string' && metadata.size ? metadata.size : 'Standard',
    amount: Number(row.paid_amount ?? row.expected_amount) || 0,
    fullName: row.customer_name || '',
    email: row.customer_email || '',
    phone: row.customer_phone || '',
    streetAddress: typeof metadata.streetAddress === 'string' ? metadata.streetAddress : '',
    city: typeof metadata.city === 'string' && metadata.city ? metadata.city : 'Halaba Kulito',
    subcityOrRegion:
      typeof metadata.subcityOrRegion === 'string' ? metadata.subcityOrRegion : '',
    createdAt: row.created_at,
    status: orderStatus,
    tx_ref: row.tx_ref,
    verifiedAt: row.verified_at || undefined,
  };
}

export async function listAdminShopOrders(db: D1Database) {
  const res = await db
    .prepare(
      `SELECT * FROM payment_transactions
       WHERE payment_type = 'SHOP_ORDER'
       ORDER BY created_at DESC
       LIMIT 200`
    )
    .all<PaymentTransactionRow>();

  const orders = (res.results || []).map(mapShopOrderRow);
  return {
    success: true,
    count: orders.length,
    orders,
  };
}

export async function updateAdminShopOrderStatus(
  db: D1Database,
  orderIdOrTxRef: string,
  nextStatusRaw: unknown
) {
  const identifier = cleanString(orderIdOrTxRef, 128);
  if (!identifier || !isValidId(identifier)) {
    throw new PaymentHttpError(400, 'Invalid shop order identifier.');
  }

  const nextStatus =
    typeof nextStatusRaw === 'string' ? nextStatusRaw.trim().toUpperCase() : '';
  if (nextStatus !== 'DELIVERED' && nextStatus !== 'PAID') {
    throw new PaymentHttpError(400, 'Allowed shop order fulfillment statuses: PAID, DELIVERED.');
  }

  const row = await db
    .prepare(
      `SELECT * FROM payment_transactions
       WHERE payment_type = 'SHOP_ORDER'
         AND (id = ? OR tx_ref = ? OR reference_number = ?)
       LIMIT 1`
    )
    .bind(identifier, identifier, identifier)
    .first<PaymentTransactionRow>();

  if (!row) {
    throw new PaymentHttpError(404, 'Shop order not found.');
  }

  if (row.status !== 'PAID') {
    throw new PaymentHttpError(
      409,
      'Only Chapa-verified PAID shop orders can be marked as delivered.'
    );
  }

  const metadata = safeJsonParse<Record<string, unknown>>(row.metadata_json, {});
  const timestamp = nowIso();
  if (nextStatus === 'DELIVERED') {
    metadata.fulfillmentStatus = 'DELIVERED';
    metadata.deliveredAt = timestamp;
  } else {
    delete metadata.fulfillmentStatus;
    delete metadata.deliveredAt;
  }

  const updateRes = await db
    .prepare(
      `UPDATE payment_transactions
       SET metadata_json = ?, updated_at = ?
       WHERE id = ? AND payment_type = 'SHOP_ORDER' AND status = 'PAID'`
    )
    .bind(JSON.stringify(metadata), timestamp, row.id)
    .run();

  if (Number(updateRes.meta?.changes ?? 0) !== 1) {
    throw new PaymentHttpError(409, 'Order state changed concurrently; please refresh.');
  }

  const updated = await db
    .prepare('SELECT * FROM payment_transactions WHERE id = ? LIMIT 1')
    .bind(row.id)
    .first<PaymentTransactionRow>();

  return {
    success: true,
    order: updated ? mapShopOrderRow(updated) : mapShopOrderRow({ ...row, metadata_json: JSON.stringify(metadata) }),
  };
}

export async function listAdminDonations(db: D1Database) {
  const res = await db
    .prepare(
      `SELECT * FROM payment_transactions
       WHERE payment_type = 'DONATION'
       ORDER BY created_at DESC
       LIMIT 200`
    )
    .all<PaymentTransactionRow>();

  const certByTxRef = new Map<string, string>();
  try {
    const certRes = await db
      .prepare('SELECT tx_ref, certificate_id FROM donation_certificates LIMIT 500')
      .all<{ tx_ref: string; certificate_id: string }>();
    for (const c of certRes.results || []) {
      if (c.tx_ref && c.certificate_id) {
        certByTxRef.set(c.tx_ref, c.certificate_id);
      }
    }
  } catch (err) {
    if (!isMissingCertificateTableError(err)) {
      throw err;
    }
  }

  const donations = (res.results || []).map((row) => {
    const metadata = safeJsonParse<Record<string, unknown>>(row.metadata_json, {});
    const status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' =
      row.status === 'PAID'
        ? 'COMPLETED'
        : row.status === 'FAILED'
        ? 'FAILED'
        : row.status === 'CANCELLED'
        ? 'CANCELLED'
        : 'PENDING';
    const certificateId = row.status === 'PAID' ? certByTxRef.get(row.tx_ref) : undefined;

    return {
      id: row.id,
      donationNumber: row.reference_number || row.tx_ref,
      fullName: row.customer_name || '',
      email: row.customer_email || undefined,
      phone: row.customer_phone || '',
      amount: Number(row.paid_amount ?? row.expected_amount) || 0,
      purpose:
        row.purpose ||
        (typeof metadata.purpose === 'string' && metadata.purpose
          ? metadata.purpose
          : 'General Club Support'),
      tx_ref: row.tx_ref,
      createdAt: row.created_at,
      status,
      verifiedAt: row.verified_at || undefined,
      ...(certificateId
        ? {
            certificateId,
            certificateUrl: buildCertificateVerificationUrl(certificateId),
          }
        : {}),
    };
  });

  return {
    success: true,
    count: donations.length,
    donations,
  };
}

export async function listAdminMembershipPayments(db: D1Database) {
  const res = await db
    .prepare(
      `SELECT * FROM payment_transactions
       WHERE payment_type = 'MEMBERSHIP'
       ORDER BY created_at DESC
       LIMIT 250`
    )
    .all<PaymentTransactionRow>();

  const payments = (res.results || []).map((row) => {
    const metadata = safeJsonParse<Record<string, unknown>>(row.metadata_json, {});
    return {
      id: row.id,
      tx_ref: row.tx_ref,
      referenceNumber: row.reference_number,
      paymentStatus: row.status,
      tier:
        row.membership_tier ||
        (typeof metadata.tier === 'string' ? metadata.tier : 'STANDARD'),
      amount: Number(row.paid_amount ?? row.expected_amount) || 0,
      fullName: row.customer_name || '',
      phone: row.customer_phone || '',
      email: row.customer_email || undefined,
      cityOrRegion:
        typeof metadata.cityOrRegion === 'string' && metadata.cityOrRegion
          ? metadata.cityOrRegion
          : 'Halaba Kulito',
      dateOfBirth: typeof metadata.dateOfBirth === 'string' ? metadata.dateOfBirth : '',
      gender: typeof metadata.gender === 'string' && metadata.gender ? metadata.gender : undefined,
      preferredLanguage:
        typeof metadata.preferredLanguage === 'string' && metadata.preferredLanguage
          ? metadata.preferredLanguage
          : 'en',
      createdAt: row.created_at,
      verifiedAt: row.verified_at || undefined,
    };
  });

  return {
    success: true,
    count: payments.length,
    payments,
  };
}

export interface SalesPaidOrderNotification {
  id: string;
  tx_ref: string;
  orderNumber: string;
  itemId: string;
  itemName: string;
  quantity: number;
  size: string;
  amount: number;
  fullName: string;
  phone: string;
  city: string;
  streetAddress: string;
  orderStatus: 'PAID' | 'DELIVERED';
  paidAt: string;
  isRead: boolean;
  acknowledgedAt?: string;
}

export async function listSalesPaidOrderNotifications(db: D1Database) {
  await ensureSalesSchema(db);

  const res = await db
    .prepare(
      `SELECT pt.*, ack.acknowledged_at
       FROM payment_transactions pt
       LEFT JOIN sales_notification_acks ack
         ON ack.order_id = pt.id
       WHERE pt.payment_type = 'SHOP_ORDER'
         AND pt.status = 'PAID'
       ORDER BY COALESCE(pt.verified_at, pt.updated_at, pt.created_at) DESC
       LIMIT 100`
    )
    .all<PaymentTransactionRow & { acknowledged_at?: string | null }>();

  const notifications: SalesPaidOrderNotification[] = (res.results || []).map((row) => {
    const mapped = mapShopOrderRow(row);
    const acknowledgedAt =
      typeof row.acknowledged_at === 'string' && row.acknowledged_at
        ? row.acknowledged_at
        : undefined;
    return {
      id: mapped.id,
      tx_ref: mapped.tx_ref,
      orderNumber: mapped.orderNumber,
      itemId: mapped.itemId,
      itemName: mapped.itemName,
      quantity: mapped.quantity,
      size: mapped.size,
      amount: mapped.amount,
      fullName: mapped.fullName,
      phone: mapped.phone,
      city: mapped.city,
      streetAddress: mapped.streetAddress,
      orderStatus: mapped.status === 'DELIVERED' ? 'DELIVERED' : 'PAID',
      paidAt: row.verified_at || row.updated_at || row.created_at,
      isRead: Boolean(acknowledgedAt),
      ...(acknowledgedAt ? { acknowledgedAt } : {}),
    };
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const pendingDeliveryCount = notifications.filter((n) => n.orderStatus === 'PAID').length;

  return {
    success: true,
    unreadCount,
    pendingDeliveryCount,
    totalPaidCount: notifications.length,
    notifications,
  };
}

export async function acknowledgeSalesOrderNotifications(
  db: D1Database,
  actorLabel: string,
  input: { orderId?: string; markAll?: boolean }
) {
  await ensureSalesSchema(db);
  const timestamp = nowIso();
  const cleanActor = cleanString(actorLabel, 120) || 'sales';

  if (input.markAll) {
    await db
      .prepare(
        `INSERT INTO sales_notification_acks (order_id, tx_ref, acknowledged_by, acknowledged_at)
         SELECT id, tx_ref, ?, ?
         FROM payment_transactions
         WHERE payment_type = 'SHOP_ORDER' AND status = 'PAID'
         ON CONFLICT(order_id) DO NOTHING`
      )
      .bind(cleanActor, timestamp)
      .run();

    return {
      success: true,
      acknowledgedAll: true,
      acknowledgedAt: timestamp,
    };
  }

  const identifier = cleanString(input.orderId, 128);
  if (!identifier || !isValidId(identifier)) {
    throw new PaymentHttpError(400, 'A valid orderId or markAll flag is required.');
  }

  const row = await db
    .prepare(
      `SELECT id, tx_ref, status
       FROM payment_transactions
       WHERE payment_type = 'SHOP_ORDER'
         AND (id = ? OR tx_ref = ? OR reference_number = ?)
       LIMIT 1`
    )
    .bind(identifier, identifier, identifier)
    .first<{ id: string; tx_ref: string; status: string }>();

  if (!row) {
    throw new PaymentHttpError(404, 'Paid shop order not found.');
  }
  if (row.status !== 'PAID') {
    throw new PaymentHttpError(409, 'Only verified PAID shop orders can be acknowledged.');
  }

  await db
    .prepare(
      `INSERT INTO sales_notification_acks (order_id, tx_ref, acknowledged_by, acknowledged_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(order_id) DO UPDATE SET
         acknowledged_by = excluded.acknowledged_by,
         acknowledged_at = excluded.acknowledged_at`
    )
    .bind(row.id, row.tx_ref, cleanActor, timestamp)
    .run();

  return {
    success: true,
    orderId: row.id,
    tx_ref: row.tx_ref,
    acknowledgedAt: timestamp,
  };
}

export async function clearAdminPaymentRecords(
  db: D1Database,
  options: {
    memberships?: boolean;
    shopOrders?: boolean;
    donations?: boolean;
  } = {}
): Promise<{
  success: boolean;
  deletedTransactions: number;
  deletedCertificates: number;
  deletedNotificationAcks: number;
  clearedTypes: PaymentType[];
}> {
  const clearMemberships = options.memberships !== false;
  const clearShopOrders = options.shopOrders !== false;
  const clearDonations = options.donations !== false;

  const clearedTypes: PaymentType[] = [];
  if (clearMemberships) clearedTypes.push('MEMBERSHIP');
  if (clearShopOrders) clearedTypes.push('SHOP_ORDER');
  if (clearDonations) clearedTypes.push('DONATION');

  let deletedNotificationAcks = 0;
  let deletedCertificates = 0;
  let deletedTransactions = 0;

  if (clearShopOrders) {
    try {
      await ensureSalesSchema(db);
      const res = await db.prepare('DELETE FROM sales_notification_acks').run();
      deletedNotificationAcks = Number(res.meta?.changes ?? 0);
    } catch {
      // Optional table may not exist yet in partial schemas
    }
  }

  if (clearDonations) {
    try {
      const res = await db.prepare('DELETE FROM donation_certificates').run();
      deletedCertificates = Number(res.meta?.changes ?? 0);
    } catch {
      // Optional table may not exist yet in partial schemas
    }
  }

  if (clearedTypes.length > 0) {
    try {
      const placeholders = clearedTypes.map(() => '?').join(', ');
      const res = await db
        .prepare(`DELETE FROM payment_transactions WHERE payment_type IN (${placeholders})`)
        .bind(...clearedTypes)
        .run();
      deletedTransactions = Number(res.meta?.changes ?? 0);
    } catch {
      // Optional table may not exist yet
    }
  }

  return {
    success: true,
    deletedTransactions,
    deletedCertificates,
    deletedNotificationAcks,
    clearedTypes,
  };
}

