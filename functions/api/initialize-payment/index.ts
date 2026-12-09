import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
  parseRequestJson,
} from '../../../cf-lib/d1';
import { PaymentHttpError, initializeChapaPayment } from '../../../cf-lib/payments';
import { enforceApiRateLimit } from '../../../cf-lib/rateLimit';

export async function onRequestOptions(context: PagesContext) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestPost(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'POST, OPTIONS');

  const rateLimited = enforceApiRateLimit(
    context.request,
    'payment-initialize',
    30,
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

  try {
    const result = await initializeChapaPayment(
      context.request,
      context.env,
      db,
      parsed.data
    );
    return jsonResponse(result.payload, result.status, headers);
  } catch (err: unknown) {
    if (err instanceof PaymentHttpError) {
      return errorResponse(err.message, err.status, headers);
    }
    const message = err instanceof Error ? err.message : 'Payment initialization failed.';
    return errorResponse(message, 500, headers);
  }
}
