import { NextRequest } from 'next/server';
import { handlers } from '@/auth';
import { getRequestOrigin } from '@/lib/env';

function withPublicOrigin(req) {
  if (process.env.AUTH_URL) return req;
  const origin = getRequestOrigin(req);
  const currentUrl = new URL(req.url);
  const targetUrl = `${origin}${currentUrl.pathname}${currentUrl.search}`;
  if (targetUrl === req.url) return req;
  return new NextRequest(targetUrl, req);
}

export async function GET(req, ctx) {
  return handlers.GET(withPublicOrigin(req), ctx);
}

export async function POST(req, ctx) {
  return handlers.POST(withPublicOrigin(req), ctx);
}
