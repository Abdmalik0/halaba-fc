import {
  PagesContext,
  ensureDb,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
} from '../../../../cf-lib/d1';
import { SALES_TOKEN_PREFIX, revokeSalesBearerToken } from '../../../../cf-lib/salesAuth';

export async function onRequestOptions(context: PagesContext) {
  return handleOptionsRequest(context.request, context.env, true);
}

export async function onRequestPost(context: PagesContext) {
  const headers = getAuthenticatedCorsHeaders(context.request, context.env, 'POST, OPTIONS');
  const db = ensureDb(context.env);
  const authHeader = context.request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);

  if (db && match && match[1].startsWith(SALES_TOKEN_PREFIX)) {
    try {
      await revokeSalesBearerToken(db, match[1]);
    } catch {
      // Best-effort revocation
    }
  }

  return jsonResponse({ success: true }, 200, headers);
}
