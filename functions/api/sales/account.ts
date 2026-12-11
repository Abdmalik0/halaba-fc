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
import { enforceApiRateLimit } from '../../../cf-lib/rateLimit';
import {
  deleteSalesAccountByAdmin,
  listSalesAccountsForAdmin,
  upsertSalesAccountByAdmin,
} from '../../../cf-lib/salesAuth';

export async function onRequestOptions(context: PagesContext) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestGet(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'GET, PUT, DELETE, OPTIONS');
  const authResult = await requireAdminAuth(context.request, context.env);
  if (!authResult.ok) return authResult.response!;

  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  try {
    const data = await listSalesAccountsForAdmin(db, context.env);
    return jsonResponse({ success: true, ...data }, 200, headers);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load sales account configuration.';
    return errorResponse(msg, 500, headers);
  }
}

export async function onRequestPut(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'GET, PUT, DELETE, OPTIONS');
  const authResult = await requireAdminAuth(context.request, context.env);
  if (!authResult.ok || !authResult.user) return authResult.response!;

  const rateLimited = enforceApiRateLimit(context.request, 'sales-account-write', 30, 60_000, headers);
  if (rateLimited) return rateLimited;

  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  const parsed = await parseRequestJson<Record<string, unknown>>(context.request);
  if (!parsed.ok || !parsed.data) {
    return errorResponse(parsed.error || 'Invalid request payload.', parsed.status || 400, headers);
  }

  try {
    const actorEmail = authResult.user.email || authResult.user.uid;
    const account = await upsertSalesAccountByAdmin(db, actorEmail, parsed.data);
    return jsonResponse({ success: true, account }, 200, headers);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to save sales credentials.';
    return errorResponse(msg, 400, headers);
  }
}

export async function onRequestDelete(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'GET, PUT, DELETE, OPTIONS');
  const authResult = await requireAdminAuth(context.request, context.env);
  if (!authResult.ok) return authResult.response!;

  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  const url = new URL(context.request.url);
  const id = url.searchParams.get('id') || '';
  if (!id.trim()) {
    return errorResponse('Query parameter id is required.', 400, headers);
  }

  try {
    const deleted = await deleteSalesAccountByAdmin(db, id);
    return jsonResponse({ success: true, deleted }, 200, headers);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete sales account.';
    return errorResponse(msg, 500, headers);
  }
}
