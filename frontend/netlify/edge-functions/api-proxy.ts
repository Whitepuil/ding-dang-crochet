// Netlify Edge Function: Proxies /api/* requests to AWS EC2 Nginx origin
// while hiding the EC2 IP from the browser and injecting X-Origin-Secret.

export default async (request: Request): Promise<Response> => {
  const backendOrigin = Deno.env.get('BACKEND_ORIGIN');
  const originSecret = Deno.env.get('ORIGIN_SECRET');

  if (!backendOrigin || !originSecret) {
    return new Response(
      JSON.stringify({ error: 'Proxy not configured on Netlify (missing BACKEND_ORIGIN or ORIGIN_SECRET)' }),
      { status: 502, headers: { 'content-type': 'application/json' } }
    );
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = `${backendOrigin.replace(/\/$/, '')}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers(request.headers);
  headers.set('X-Origin-Secret', originSecret);
  headers.delete('host');

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  const upstream = await fetch(targetUrl, init);
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers,
  });
};
