/**
 * Runs before EVERYTHING under /admin (the CMS pages and its API).
 * Lock 1: Cloudflare Access must have signed the visitor in with an allowed Gmail address.
 * We verify Cloudflare's signed token here too, so a mistake in the Access settings still fails closed.
 * Lock 2 (the owner username + password) is checked by the API in functions/admin/api/[[path]].js.
 */
import { verifyOwner, ownerOnlyPage } from '../../lib/access.js';

export async function onRequest(context) {
  const { request, env } = context;
  const v = await verifyOwner(request, env);
  if (!v.ok) {
    if (new URL(request.url).pathname.startsWith('/admin/api/')) {
      return new Response(JSON.stringify({ ok: false, error: v.reason, code: 'ACCESS' }), {
        status: v.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
      });
    }
    return ownerOnlyPage(v.reason, v.status);
  }
  context.data.ownerEmail = v.email;
  const res = await context.next();
  // the CMS must never be cached by browsers or Cloudflare, and never framed by another site
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', 'no-store');
  out.headers.set('X-Robots-Tag', 'noindex, nofollow');
  out.headers.set('X-Frame-Options', 'DENY');
  return out;
}
