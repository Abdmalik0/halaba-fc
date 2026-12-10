import {
  PagesContext,
  ensureDb,
  errorResponse,
  getPublicCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
} from '../../../cf-lib/d1';
import { PaymentHttpError, verifyDonationCertificateById } from '../../../cf-lib/payments';
import { enforceApiRateLimit } from '../../../cf-lib/rateLimit';

export async function onRequestOptions(context: PagesContext<{ certificate_id: string }>) {
  return handleOptionsRequest(context.request, context.env, false);
}

export async function onRequestGet(context: PagesContext<{ certificate_id: string }>) {
  const headers = getPublicCorsHeaders('no-store');

  const rateLimited = enforceApiRateLimit(
    context.request,
    'donation-certificate-verify',
    60,
    60_000,
    headers
  );
  if (rateLimited) return rateLimited;

  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  const certificateId = context.params?.certificate_id || '';

  try {
    const result = await verifyDonationCertificateById(db, certificateId);
    return jsonResponse(result.payload, result.status, headers);
  } catch (err: unknown) {
    if (err instanceof PaymentHttpError) {
      return errorResponse(err.message, err.status, headers, { valid: false });
    }
    const message = err instanceof Error ? err.message : 'Failed to verify certificate.';
    return errorResponse(message, 500, headers, { valid: false });
  }
}
