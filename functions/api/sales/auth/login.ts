import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
  parseRequestJson,
} from '../../../../cf-lib/d1';
import { enforceApiRateLimit } from '../../../../cf-lib/rateLimit';
import { authenticateSalesLogin } from '../../../../cf-lib/salesAuth';

export async function onRequestOptions(context: PagesContext) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestPost(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'POST, OPTIONS');

  const rateLimited = enforceApiRateLimit(context.request, 'sales-login', 10, 60_000, headers);
  if (rateLimited) return rateLimited;

  const db = ensureDb(context.env);
  if (!db) {
    return errorResponse('D1 database binding is unavailable.', 503, headers);
  }

  const parsed = await parseRequestJson<Record<string, unknown>>(context.request);
  if (!parsed.ok || !parsed.data) {
    return errorResponse(parsed.error || 'Invalid login payload.', parsed.status || 400, headers);
  }

  try {
    const result = await authenticateSalesLogin(
      db,
      context.env,
      parsed.data.username ?? parsed.data.email,
      parsed.data.password
    );

    if (!result.ok) {
      return errorResponse(result.error || 'Invalid sales credentials.', result.status, headers);
    }

    return jsonResponse(
      {
        success: true,
        token: result.token,
        expiresAt: result.expiresAt,
        account: result.account,
      },
      200,
      headers
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Sales authentication failed.';
    return errorResponse(msg, 500, headers);
  }
}
