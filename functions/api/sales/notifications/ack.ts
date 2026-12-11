import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
  parseRequestJson,
} from '../../../../cf-lib/d1';
import { requireShopManagerAuth } from '../../../../cf-lib/firebaseAuth';
import { PaymentHttpError, acknowledgeSalesOrderNotifications } from '../../../../cf-lib/payments';
import { enforceApiRateLimit } from '../../../../cf-lib/rateLimit';

export async function onRequestOptions(context: PagesContext) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestPost(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'POST, OPTIONS');
  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  const authResult = await requireShopManagerAuth(context.request, context.env, db);
  if (!authResult.ok || !authResult.actor) return authResult.response!;

  const rateLimited = enforceApiRateLimit(context.request, 'sales-notifications-ack', 120, 60_000, headers);
  if (rateLimited) return rateLimited;

  const parsed = await parseRequestJson<Record<string, unknown>>(context.request);
  if (!parsed.ok || !parsed.data) {
    return errorResponse(parsed.error || 'Invalid request payload.', parsed.status || 400, headers);
  }

  try {
    const result = await acknowledgeSalesOrderNotifications(
      db,
      authResult.actor.username,
      {
        orderId: typeof parsed.data.orderId === 'string' ? parsed.data.orderId : undefined,
        markAll: parsed.data.markAll === true,
      }
    );
    return jsonResponse(result, 200, headers);
  } catch (err: unknown) {
    if (err instanceof PaymentHttpError) {
      return errorResponse(err.message, err.status, headers);
    }
    const msg = err instanceof Error ? err.message : 'Failed to acknowledge notification.';
    return errorResponse(msg, 500, headers);
  }
}
