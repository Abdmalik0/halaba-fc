import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
} from '../../../cf-lib/d1';
import { PaymentHttpError, getPaymentTransactionStatus } from '../../../cf-lib/payments';
import { enforceApiRateLimit } from '../../../cf-lib/rateLimit';

export async function onRequestOptions(context: PagesContext<{ tx_ref: string }>) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestGet(context: PagesContext<{ tx_ref: string }>) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'GET, OPTIONS');

  const rateLimited = enforceApiRateLimit(
    context.request,
    'payment-status',
    90,
    60_000,
    headers
  );
  if (rateLimited) return rateLimited;

  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  const txRef = context.params?.tx_ref || '';

  try {
    const result = await getPaymentTransactionStatus(db, txRef);
    return jsonResponse(result.payload, result.status, headers);
  } catch (err: unknown) {
    if (err instanceof PaymentHttpError) {
      return errorResponse(err.message, err.status, headers);
    }
    const message = err instanceof Error ? err.message : 'Failed to inspect payment status.';
    return errorResponse(message, 500, headers);
  }
}
