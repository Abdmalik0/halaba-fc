import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
  parseRequestJson,
} from '../../../cf-lib/d1';
import { requireShopManagerAuth } from '../../../cf-lib/firebaseAuth';
import { PaymentHttpError, updateAdminShopOrderStatus } from '../../../cf-lib/payments';
import { enforceApiRateLimit } from '../../../cf-lib/rateLimit';

export async function onRequestOptions(context: PagesContext<{ id: string }>) {
  return handleOptionsRequest(context.request, context.env, true);
}

async function handleStatusUpdate(context: PagesContext<{ id: string }>) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'PATCH, PUT, OPTIONS');
  const authResult = await requireShopManagerAuth(context.request, context.env);
  if (!authResult.ok) return authResult.response!;

  const rateLimited = enforceApiRateLimit(context.request, 'shop-orders-write', 60, 60_000, headers);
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
    const result = await updateAdminShopOrderStatus(db, context.params?.id || '', parsed.data.status);
    return jsonResponse(result, 200, headers);
  } catch (err: unknown) {
    if (err instanceof PaymentHttpError) {
      return errorResponse(err.message, err.status, headers);
    }
    const message = err instanceof Error ? err.message : 'Failed to update shop order status.';
    return errorResponse(message, 500, headers);
  }
}

export async function onRequestPatch(context: PagesContext<{ id: string }>) {
  return handleStatusUpdate(context);
}

export async function onRequestPut(context: PagesContext<{ id: string }>) {
  return handleStatusUpdate(context);
}
