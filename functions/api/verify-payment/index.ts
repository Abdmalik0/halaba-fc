import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
  parseRequestJson,
} from '../../../cf-lib/d1';
import { PaymentHttpError, verifyChapaPayment } from '../../../cf-lib/payments';
import { enforceApiRateLimit } from '../../../cf-lib/rateLimit';

export async function onRequestOptions(context: PagesContext) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestPost(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'POST, OPTIONS');

  const rateLimited = enforceApiRateLimit(
    context.request,
    'payment-verify',
    60,
    60_000,
    headers
  );
  if (rateLimited) return rateLimited;

  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  const parsed = await parseRequestJson<Record<string, unknown>>(context.request);
  if (!parsed.ok || !parsed.data) {
    return errorResponse(parsed.error || 'Invalid JSON request body.', parsed.status || 400, headers);
  }

  const txRef = typeof parsed.data.tx_ref === 'string' ? parsed.data.tx_ref : '';
  const verifyToken =
    typeof parsed.data.verify_token === 'string' ? parsed.data.verify_token : undefined;

  try {
    const result = await verifyChapaPayment(
      context.request,
      context.env,
      db,
      txRef,
      { verifyToken }
    );
    return jsonResponse(result.payload, result.status, headers);
  } catch (err: unknown) {
    if (err instanceof PaymentHttpError) {
      return errorResponse(err.message, err.status, headers, { verified: false });
    }
    const message = err instanceof Error ? err.message : 'Payment verification failed.';
    return errorResponse(message, 500, headers, { verified: false });
  }
}
