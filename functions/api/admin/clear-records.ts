import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
  parseRequestJson,
} from '../../../cf-lib/d1';
import { requireAdminAuth } from '../../../cf-lib/firebaseAuth';
import { clearAdminPaymentRecords } from '../../../cf-lib/payments';
import { enforceApiRateLimit } from '../../../cf-lib/rateLimit';

export async function onRequestOptions(context: PagesContext) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestPost(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'POST, OPTIONS');
  const authResult = await requireAdminAuth(context.request, context.env);
  if (!authResult.ok) return authResult.response!;

  const rateLimited = enforceApiRateLimit(context.request, 'admin-clear-records', 10, 60_000, headers);
  if (rateLimited) return rateLimited;

  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  let body: Record<string, unknown> = {};
  const rawContentType = context.request.headers.get('Content-Type') || '';
  if (rawContentType.includes('application/json')) {
    const parsed = await parseRequestJson<Record<string, unknown>>(context.request);
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status, headers);
    }
    body = parsed.data || {};
  }

  try {
    const result = await clearAdminPaymentRecords(db, {
      memberships: body.memberships !== false,
      shopOrders: body.shopOrders !== false,
      donations: body.donations !== false,
    });
    return jsonResponse(result, 200, headers);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to clear test records.';
    return errorResponse(msg, 500, headers);
  }
}
