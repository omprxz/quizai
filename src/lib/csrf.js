import { NextResponse } from 'next/server';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Verify Origin/Referer header on cookie-authenticated mutations to mitigate CSRF.
 * Allows requests with no Origin header only in non-browser/test API calls when
 * Sec-Fetch-Site is absent or same-origin.
 */
export function verifyCsrfOrigin(req) {
  const method = req.method?.toUpperCase();
  if (!MUTATING_METHODS.has(method)) {
    return null;
  }

  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  const secFetchSite = req.headers.get('sec-fetch-site');

  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'same-site' && secFetchSite !== 'none') {
    return NextResponse.json(
      { success: false, message: 'Cross-site request blocked', code: 'CSRF_FORBIDDEN' },
      { status: 403 }
    );
  }

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        const appUrl = process.env.NEXT_PUBLIC_APP_URL;
        const allowedHost = appUrl ? new URL(appUrl).host : null;
        if (!allowedHost || originHost !== allowedHost) {
          return NextResponse.json(
            { success: false, message: 'Invalid request origin', code: 'CSRF_FORBIDDEN' },
            { status: 403 }
          );
        }
      }
    } catch {
      return NextResponse.json(
        { success: false, message: 'Malformed Origin header', code: 'CSRF_FORBIDDEN' },
        { status: 403 }
      );
    }
  }

  return null;
}
