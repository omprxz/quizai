const PUBLIC_DASHBOARD_PATTERNS = [
  /^\/dashboard\/quiz\/[^/]+\/view\/?$/,
  /^\/dashboard\/user\/[^/]+\/?$/,
  /^\/dashboard\/quiz\/response\/[^/]+\/?$/,
];

const AUTH_PAGES = ['/login', '/register', '/password/reset', '/verify-email'];

export function isPublicDashboardPath(pathname) {
  return PUBLIC_DASHBOARD_PATTERNS.some((re) => re.test(pathname));
}

export function isAuthPage(pathname) {
  return AUTH_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Edge-safe Auth.js config (no Mongoose / Node-only modules).
 */
export const authConfig = {
  secret:
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.JWT_SECRET,
  trustHost: true,
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days
    updateAge: 24 * 60 * 60, // rolling refresh every 24h
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname, search } = request.nextUrl;
      const isLoggedIn = Boolean(auth?.user?.id);

      if (pathname.startsWith('/dashboard') && !isPublicDashboardPath(pathname)) {
        if (!isLoggedIn) {
          const loginUrl = new URL('/login', request.nextUrl.origin);
          const callbackUrl = `${pathname}${search || ''}`;
          loginUrl.searchParams.set('callbackUrl', callbackUrl);
          return Response.redirect(loginUrl);
        }
      }

      const isPrefetch =
        request.headers.get('next-router-prefetch') === '1' ||
        Boolean(request.headers.get('next-router-segment-prefetch'));

      if (isLoggedIn && isAuthPage(pathname) && !isPrefetch) {
        const callbackUrl = request.nextUrl.searchParams.get('callbackUrl');
        const safeTarget =
          callbackUrl && callbackUrl.startsWith('/') && !callbackUrl.startsWith('//')
            ? callbackUrl
            : '/dashboard';
        return Response.redirect(new URL(safeTarget, request.nextUrl.origin));
      }

      return true;
    },
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.name = user.name;
        token.email = user.email;
        token.picture = user.image || null;
        token.role = user.role || 'user';
        token.emailVerified = user.emailVerified || null;
      }
      if (trigger === 'update' && session) {
        if (session.name !== undefined) token.name = session.name;
        if (session.email !== undefined) token.email = session.email;
        if (session.image !== undefined) token.picture = session.image;
      }
      return token;
    },
    async session({ session, token }) {
      if (session?.user && token) {
        session.user.id = token.id;
        session.user.name = token.name;
        session.user.email = token.email;
        session.user.image = token.picture || null;
        session.user.role = token.role || 'user';
        session.user.emailVerified = token.emailVerified || null;
      }
      return session;
    },
  },
};
