import {
  PagesContext,
  ensureDb,
  errorResponse,
  getAuthenticatedCorsHeaders,
  handleOptionsRequest,
  jsonResponse,
} from '../../../../cf-lib/d1';
import { requireShopManagerAuth } from '../../../../cf-lib/firebaseAuth';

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
  if (!authResult.ok || !authResult.actor) {
    return authResult.response!;
  }

  return jsonResponse(
    {
      success: true,
      authenticated: true,
      account: {
        id: authResult.actor.id,
        username: authResult.actor.username,
        displayName: authResult.actor.displayName,
        role: authResult.actor.role,
        ...(authResult.actor.expiresAt ? { expiresAt: authResult.actor.expiresAt } : {}),
      },
    },
    200,
    headers
  );
}
