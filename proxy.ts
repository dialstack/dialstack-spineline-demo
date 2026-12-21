import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import logger from './lib/logger';

const isDevelopment = process.env.NODE_ENV === 'development';

/**
 * Next.js proxy for request logging
 *
 * Logs all incoming requests with method and path. It runs before the route,
 * so it cannot see the route's status or duration: it logs a status only for
 * the requests it answers itself.
 *
 * Access logs are disabled in development to reduce noise.
 */
export function proxy(request: NextRequest) {
  // Pages here only render: every POST goes to an /api route, and there are no
  // Server Actions. Next still runs any other method on a page through its
  // Server Action handler, and scanners' forged actions make it throw (500).
  // Adding a `'use server'` action means letting POST through here.
  const isPage = !request.nextUrl.pathname.startsWith('/api/');
  // next-auth takes a credentials provider's callback only as a POST: it throws
  // on any other method (500), which scanners hit. These are the credentials
  // providers in lib/auth.ts; an OAuth provider's callback is a GET.
  const isAuthCallback = /^\/api\/auth\/callback\/(login|signup|updateemail)\/?$/.test(
    request.nextUrl.pathname
  );
  let response: NextResponse;
  if (isPage && request.method !== 'GET' && request.method !== 'HEAD') {
    response = new NextResponse('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD' },
    });
  } else if (isAuthCallback && request.method !== 'POST') {
    response = new NextResponse('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
  } else {
    response = NextResponse.next();
  }

  // Skip access logs in development
  if (isDevelopment) {
    return response;
  }

  const passedThrough = response.headers.get('x-middleware-next') === '1';
  const { method, url, headers } = request;
  const pathname = new URL(url).pathname;

  // Log the request asynchronously (don't block the response)
  Promise.resolve().then(() => {
    logger.info({
      msg: `${method} ${pathname}`,
      method,
      path: pathname,
      status_code: passedThrough ? undefined : response.status.toString(),
      user_agent: headers.get('user-agent') || undefined,
      source_ip: headers.get('x-forwarded-for') || headers.get('x-real-ip') || undefined,
      request: {
        method,
        url: pathname,
        headers: {
          host: headers.get('host') || undefined,
          'user-agent': headers.get('user-agent') || undefined,
          accept: headers.get('accept') || undefined,
          'accept-language': headers.get('accept-language') || undefined,
          'accept-encoding': headers.get('accept-encoding') || undefined,
          connection: headers.get('connection') || undefined,
          'x-forwarded-for': headers.get('x-forwarded-for') || undefined,
          'x-forwarded-proto': headers.get('x-forwarded-proto') || undefined,
          'x-real-ip': headers.get('x-real-ip') || undefined,
        },
      },
      response: passedThrough ? undefined : { statusCode: response.status.toString() },
    });
  });

  return response;
}

// Configure which routes the proxy runs on
export const config = {
  // Match all routes except static files and Next.js internals
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
