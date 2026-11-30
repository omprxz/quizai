/** @type {import('next').NextConfig} */

const baseCsp = (frameAncestors) =>
  [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://va.vercel-scripts.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://openrouter.ai https://generativelanguage.googleapis.com https://vitals.vercel-insights.com",
    `frame-ancestors ${frameAncestors}`,
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
  ].join('; ');

const commonHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(self), geolocation=()',
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
];

const strictHeaders = [
  ...commonHeaders,
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: baseCsp("'self'") },
];

const embedHeaders = [
  ...commonHeaders,
  { key: 'Content-Security-Policy', value: baseCsp('*') },
];

const nextConfig = {
  turbopack: {
    root: import.meta.dirname,
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
    ],
  },
  async headers() {
    return [
      {
        source: '/((?!dashboard/quiz/[^/]+/view|room).*)',
        headers: strictHeaders,
      },
      {
        source: '/dashboard/quiz/:quizid/view',
        headers: embedHeaders,
      },
      {
        source: '/room',
        headers: embedHeaders,
      },
      {
        source: '/room/:path*',
        headers: embedHeaders,
      },
    ];
  },
};

export default nextConfig;
