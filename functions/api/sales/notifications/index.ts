import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
} from '../../../../cf-lib/d1';
import { requireShopManagerAuth } from '../../../../cf-lib/firebaseAuth';
import { PaymentHttpError, listSalesPaidOrderNotifications } from '../../../../cf-lib/payments';
import { enforceApiRateLimit } from '../../../../cf-lib/rateLimit';

export async function onRequestOptions(context: PagesContext) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestGet(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'GET, OPTIONS');
  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  const authResult = await requireShopManagerAuth(context.request, context.env, db);
  if (!authResult.ok) return authResult.response!;

  const rateLimited = enforceApiRateLimit(context.request, 'sales-notifications-read', 120, 60_000, headers);
  if (rateLimited) return rateLimited;

  try {
    const payload = await listSalesPaidOrderNotifications(db);
    return jsonResponse(payload, 200, headers);
  } catch (err: unknown) {
    if (err instanceof PaymentHttpError) {
      return errorResponse(err.message, err.status, headers);
    }
    const msg = err instanceof Error ? err.message : 'Failed to load paid shop order notifications.';
    return errorResponse(msg, 500, headers);
  }
}
