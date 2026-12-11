import { apiFetchJson, ApiFetchResult } from './api';

export interface SalesSessionAccount {
  id: string;
  username: string;
  displayName: string;
  role: 'SALES';
}

/**
 * Keep the sales session token strictly in JS memory (never localStorage or sessionStorage)
 * to prevent token persistence across untrusted script contexts.
 */
let inMemorySalesToken: string | null = null;

export function getSalesBearerToken(): string | null {
  return inMemorySalesToken;
}

export function setSalesBearerToken(token: string | null): void {
  inMemorySalesToken = token && token.trim() ? token.trim() : null;
}

export function clearSalesBearerToken(): void {
  inMemorySalesToken = null;
}

export async function salesApiFetchJson<T = Record<string, unknown>>(
  path: string,
  init: RequestInit = {}
): Promise<ApiFetchResult<T>> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemorySalesToken) {
    headers.set('Authorization', `Bearer ${inMemorySalesToken}`);
  }

  const res = await apiFetchJson<T>(path, {
    ...init,
    headers,
  });

  if (res.status === 401 && path !== '/api/sales/auth/login') {
    clearSalesBearerToken();
  }

  return res;
}
