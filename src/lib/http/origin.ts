const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const LOCAL_OR_PRIVATE_HOST_RE =
  /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/i;

function normalizeOrigin(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    return u.origin;
  } catch {
    return null;
  }
}

export function getAppOrigin(request: Request): string {
  const urlObj = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || request.headers.get('host')?.trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();

  let requestOrigin = urlObj.origin;
  if (host) {
    const fallbackProto = forwardedHost
      ? LOCAL_OR_PRIVATE_HOST_RE.test(host)
        ? 'http'
        : 'https'
      : urlObj.protocol.replace(':', '') || (LOCAL_OR_PRIVATE_HOST_RE.test(host) ? 'http' : 'https');
    const proto = forwardedProto || fallbackProto;
    const parsed = normalizeOrigin(`${proto}://${host}`);
    if (parsed) requestOrigin = parsed;
  }

  const configured = normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  const vercelOrigin = vercelHost ? normalizeOrigin(`https://${vercelHost}`) : null;

  // 1. Explicit non-localhost NEXT_PUBLIC_APP_URL always wins (custom production domain / tunnel)
  if (configured && !LOCALHOST_ORIGIN_RE.test(configured)) {
    return configured;
  }

  // 2. If accessed via a real domain, Vercel URL, tunnel, or LAN IP, prefer the live request origin
  //    instead of a stale http://localhost:3000 copied from .env.example
  if (!LOCALHOST_ORIGIN_RE.test(requestOrigin)) {
    return requestOrigin;
  }

  // 3. Fall back to Vercel's auto-injected URL if running on Vercel
  if (vercelOrigin && !LOCALHOST_ORIGIN_RE.test(vercelOrigin)) {
    return vercelOrigin;
  }

  return configured || requestOrigin;
}
