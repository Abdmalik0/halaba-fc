import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
} from '../../../cf-lib/d1';
import { requireShopManagerAuth } from '../../../cf-lib/firebaseAuth';
import { PaymentHttpError, listAdminShopOrders } from '../../../cf-lib/payments';
import { enforceApiRateLimit } from '../../../cf-lib/rateLimit';

export async function onRequestOptions(context: PagesContext) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestGet(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'GET, OPTIONS');
  const authResult = await requireShopManagerAuth(context.request, context.env);
  if (!authResult.ok) return authResult.response!;

  const rateLimited = enforceApiRateLimit(context.request, 'shop-orders-read', 60, 60_000, headers);
  if (rateLimited) return rateLimited;

  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  try {
    const payload = await listAdminShopOrders(db);
    return jsonResponse(payload, 200, headers);
  } catch (err: unknown) {
    if (err instanceof PaymentHttpError) {
      return errorResponse(err.message, err.status, headers);
    }
    const message = err instanceof Error ? err.message : 'Failed to load shop orders.';
    return errorResponse(message, 500, headers);
  }
}
