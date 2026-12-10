import { apiFetchJson } from './api';
import { DonationCertificateVerification, Language, MembershipTier } from '../types';

export type PaymentFlowType = 'SHOP_ORDER' | 'DONATION' | 'MEMBERSHIP';

export interface PendingPaymentSession {
  tx_ref: string;
  verify_token?: string;
  paymentType: PaymentFlowType;
  amount: number;
  createdAt: number;
  // Membership fields
  fullName?: string;
  dateOfBirth?: string;
  gender?: string;
  phone?: string;
  email?: string;
  cityOrRegion?: string;
  membershipType?: MembershipTier;
  preferredLanguage?: Language;
  photoUrl?: string;
  // Shop fields
  itemId?: string;
  itemName?: string;
  size?: string;
  quantity?: number;
  streetAddress?: string;
  city?: string;
  subcityOrRegion?: string;
  // Donation fields
  purpose?: string;
}

export interface InitializePaymentResponse {
  success: boolean;
  tx_ref: string;
  verify_token?: string;
  checkout_url?: string;
  amount: string;
  expectedAmount: number;
  currency: string;
  paymentType: PaymentFlowType;
  tier?: string;
  isSandbox?: boolean;
  message?: string;
  error?: string;
}

export interface VerifyPaymentResponse {
  success: boolean;
  verified: boolean;
  alreadyVerified?: boolean;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED' | string;
  tx_ref: string;
  paymentType?: PaymentFlowType;
  type?: PaymentFlowType;
  referenceNumber?: string;
  amount?: string;
  expectedAmount?: number;
  currency?: string;
  tier?: string;
  certificateId?: string;
  certificateUrl?: string;
  verifiedAt?: string;
  message?: string;
  error?: string;
  order?: {
    orderNumber: string;
    itemId: string;
    itemName: string;
    quantity?: number;
    size: string;
    amount: number;
    fullName: string;
    email?: string;
    phone: string;
    streetAddress: string;
    city: string;
    subcityOrRegion?: string;
    status: 'PAID' | 'DELIVERED';
    tx_ref: string;
    verifiedAt?: string;
  };
  donation?: {
    donationNumber: string;
    fullName: string;
    email?: string;
    phone: string;
    amount: number;
    purpose: string;
    status: 'COMPLETED';
    tx_ref: string;
    verifiedAt?: string;
    certificateId?: string;
    certificateUrl?: string;
  };
  member?: {
    fullName: string;
    dateOfBirth: string;
    gender?: string;
    phone: string;
    email?: string;
    cityOrRegion: string;
    membershipType: MembershipTier;
    preferredLanguage: Language;
    photoUrl?: string;
    referenceNumber: string;
    amountPaid: number | string;
    tx_ref: string;
    verifiedAt?: string;
  };
}

export interface PaymentStatusResponse {
  success: boolean;
  found?: boolean;
  tx_ref?: string;
  paymentType?: PaymentFlowType;
  type?: PaymentFlowType;
  status?: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
  expectedAmount?: number;
  currency?: string;
  referenceNumber?: string | null;
  tier?: string;
  error?: string;
}

const SESSION_PREFIX = 'halaba_pending_payment_';
const PROCESSED_PREFIX = 'halaba_processed_tx_';
const MAX_SESSION_AGE_MS = 24 * 60 * 60 * 1000;

function pruneExpiredSessions(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const now = Date.now();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(SESSION_PREFIX)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as Partial<PendingPaymentSession>;
        if (typeof parsed.createdAt === 'number' && now - parsed.createdAt > MAX_SESSION_AGE_MS) {
          localStorage.removeItem(key);
        }
      } catch {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

export function storePendingPaymentSession(session: Omit<PendingPaymentSession, 'createdAt'>): void {
  if (!session.tx_ref) return;
  pruneExpiredSessions();
  try {
    localStorage.setItem(
      `${SESSION_PREFIX}${session.tx_ref}`,
      JSON.stringify({
        ...session,
        createdAt: Date.now(),
      })
    );
  } catch {
    // Fallback: strip large photoUrl if localStorage quota is tight
    try {
      const { photoUrl: _omit, ...compact } = session;
      localStorage.setItem(
        `${SESSION_PREFIX}${session.tx_ref}`,
        JSON.stringify({
          ...compact,
          createdAt: Date.now(),
        })
      );
    } catch {
      // Ignore storage errors
    }
  }
}

export function readPendingPaymentSession(txRef: string): PendingPaymentSession | null {
  if (!txRef) return null;
  try {
    const raw =
      localStorage.getItem(`${SESSION_PREFIX}${txRef}`) ||
      localStorage.getItem(`pending_tx_${txRef}`);
    if (!raw) return null;
    return JSON.parse(raw) as PendingPaymentSession;
  } catch {
    return null;
  }
}

export function clearPendingPaymentSession(txRef: string): void {
  if (!txRef) return;
  try {
    localStorage.removeItem(`${SESSION_PREFIX}${txRef}`);
    localStorage.removeItem(`pending_tx_${txRef}`);
  } catch {
    // Ignore
  }
}

export function hasProcessedVerifiedTx(txRef: string): boolean {
  if (!txRef) return false;
  try {
    return localStorage.getItem(`${PROCESSED_PREFIX}${txRef}`) === '1';
  } catch {
    return false;
  }
}

export function markVerifiedTxProcessed(txRef: string): void {
  if (!txRef) return;
  try {
    localStorage.setItem(`${PROCESSED_PREFIX}${txRef}`, '1');
  } catch {
    // Ignore
  }
}

export async function initializeBackendPayment(
  payload: Record<string, unknown>
): Promise<InitializePaymentResponse> {
  const res = await apiFetchJson<InitializePaymentResponse>('/api/initialize-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.data || !res.data.success) {
    throw new Error(
      res.data?.error || res.error || 'Failed to initialize payment with Chapa gateway.'
    );
  }

  return res.data;
}

export function buildDonationCertificateUrl(certificateId: string): string {
  return `https://halabacitysc.com/verify-certificate?id=${encodeURIComponent(certificateId)}`;
}

export async function verifyDonationCertificate(
  certificateId: string
): Promise<DonationCertificateVerification> {
  const cleanId = certificateId.trim();
  if (!cleanId) {
    return {
      success: false,
      valid: false,
      error: 'Certificate ID is required.',
    };
  }

  const res = await apiFetchJson<DonationCertificateVerification>(
    `/api/donation-certificate/${encodeURIComponent(cleanId)}`,
    { method: 'GET' }
  );

  if (res.data) {
    return res.data;
  }

  return {
    success: false,
    valid: false,
    error: res.error || 'Certificate could not be verified.',
  };
}

export async function verifyBackendPayment(
  txRef: string,
  verifyToken?: string
): Promise<VerifyPaymentResponse> {
  const res = await apiFetchJson<VerifyPaymentResponse>('/api/verify-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tx_ref: txRef,
      ...(verifyToken ? { verify_token: verifyToken } : {}),
    }),
  });

  if (!res.ok || !res.data) {
    throw new Error(
      res.data?.error || res.error || 'Unable to verify payment status with server.'
    );
  }

  return res.data;
}

export async function getBackendPaymentStatus(txRef: string): Promise<PaymentStatusResponse | null> {
  const res = await apiFetchJson<PaymentStatusResponse>(
    `/api/payment-status/${encodeURIComponent(txRef)}`,
    { method: 'GET' }
  );
  if (!res.ok || !res.data) return null;
  return res.data;
}

export async function completeSandboxBackendPayment(
  txRef: string,
  verifyToken?: string,
  method: string = 'Telebirr'
): Promise<VerifyPaymentResponse> {
  const res = await apiFetchJson<VerifyPaymentResponse>('/api/complete-sandbox-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tx_ref: txRef,
      method,
      ...(verifyToken ? { verify_token: verifyToken } : {}),
    }),
  });

  if (!res.ok || !res.data || !res.data.verified) {
    throw new Error(
      res.data?.error || res.error || 'Sandbox payment could not be verified on server.'
    );
  }

  return res.data;
}
