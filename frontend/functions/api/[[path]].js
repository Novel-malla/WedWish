/**
 * Cloudflare Pages Function: same-origin proxy for /api/* -> Render backend.
 * Keeps ww_guest_session as a first-party cookie so Chrome Incognito, Safari,
 * and mobile in-app browsers never block it as a third-party cookie.
 */
export async function onRequest(context) {
  const { request, env } = context;
  const backendOrigin = (env.BACKEND_ORIGIN || '').trim().replace(/\/+$/, '');

  if (!backendOrigin) {
    return new Response(
      JSON.stringify({
        error: {
          code: 'CONFIG_ERROR',
          message: 'BACKEND_ORIGIN is not configured in Cloudflare Pages environment.',
          details: null
        }
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      }
    );
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = `${backendOrigin}${incomingUrl.pathname}${incomingUrl.search}`;

  const forwardedHeaders = new Headers(request.headers);
  forwardedHeaders.delete('host');
  forwardedHeaders.set('x-forwarded-host', incomingUrl.host);
  forwardedHeaders.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));

  const init = {
    method: request.method,
    headers: forwardedHeaders,
    redirect: 'manual'
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  const upstream = await fetch(targetUrl, init);
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers
  });
}
