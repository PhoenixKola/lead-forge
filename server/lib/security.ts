import type { MiddlewareHandler } from 'hono';
import { HttpError } from './errors.ts';

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://streetviewpixels-pa.googleapis.com https://tiles.openfreemap.org",
  "connect-src 'self' https://tiles.openfreemap.org",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * Binding to localhost is not enough on its own: any website open in the browser can send requests here.
 * The Host check defeats DNS rebinding, the Origin check defeats cross-site writes.
 */
export const localOnly: MiddlewareHandler = async (c, next) => {
  if (!LOCAL_HOST.test(c.req.header('host') ?? ''))
    throw new HttpError(403, 'LeadForge only answers on localhost');
  if (c.req.path.startsWith('/api/')) {
    const origin = c.req.header('origin');
    const site = c.req.header('sec-fetch-site');
    const foreignOrigin =
      origin !== undefined && !(URL.canParse(origin) && LOCAL_HOST.test(new URL(origin).host));
    if (foreignOrigin || site === 'cross-site') throw new HttpError(403, 'Cross-site request blocked');
  }
  await next();
  c.header('Content-Security-Policy', CSP);
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
};
