import NextAuth from 'next-auth';
import { authConfig } from '@/auth.config';

const { auth } = NextAuth(authConfig);

export default async function middleware(request, event) {
  const response = await auth(request, event);
  if (!response) return response;

  const isPrefetch =
    request.headers.get('next-router-prefetch') === '1' ||
    Boolean(request.headers.get('next-router-segment-prefetch')) ||
    request.nextUrl.searchParams.has('_rsc');

  if (isPrefetch) {
    // Strip session-rolling Set-Cookie headers on background RSC/router prefetches
    // so an in-flight prefetch can never resurrect a session cleared by logout.
    const headers = new Headers(response.headers);
    const setCookies =
      typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
    if (setCookies.length > 0) {
      headers.delete('set-cookie');
      for (const c of setCookies) {
        if (
          !c.startsWith('authjs.session-token=') &&
          !c.startsWith('__Secure-authjs.session-token=')
        ) {
          headers.append('set-cookie', c);
        }
      }
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|manifest.json|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)',
  ],
};
