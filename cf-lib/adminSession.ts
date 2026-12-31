/** Admin-only session age from Firebase's original sign-in claim, not token issue time. */
export const ADMIN_SESSION_SECONDS = 600;

export function adminSessionExpiresAt(authTime: unknown, nowMs = Date.now()): number | null {
  if (typeof authTime !== 'number' || !Number.isSafeInteger(authTime) || authTime <= 0 ||
      authTime * 1000 > nowMs + 300_000) return null;
  const expiresAt = (authTime + ADMIN_SESSION_SECONDS) * 1000;
  return expiresAt > nowMs ? expiresAt : null;
}
