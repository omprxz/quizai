import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import Google from 'next-auth/providers/google';
import bcrypt from 'bcryptjs';
import { authConfig } from '@/auth.config';
import connectDb from '@/lib/db';
import User from '@/models/user';
import { getEnv } from '@/lib/env';
import { normalizeEmail } from '@/lib/validation';
import { isProviderEmailVerified, resolveOAuthSignIn } from '@/lib/authLinking';
import { checkRateLimit } from '@/lib/rateLimit';
import logger from '@/lib/logger';

class EmailUnverifiedError extends CredentialsSignin {
  code = 'EMAIL_NOT_VERIFIED';
}

function buildProviders() {
  const env = getEnv();
  const providers = [];

  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    providers.push(
      Google({
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      })
    );
  }

  providers.push(
    Credentials({
      name: 'Email & Password',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email);
        const password = typeof credentials?.password === 'string' ? credentials.password : '';

        if (!email || !password) {
          return null;
        }

        const rl = await checkRateLimit({
          key: `login:${email}`,
          limit: 15,
          windowSec: 60 * 15,
        });
        if (!rl.allowed) {
          return null;
        }

        await connectDb();
        const user = await User.findOne({ email }).select('+password');
        if (!user || !user.password) {
          return null;
        }

        const isValid = await bcrypt.compare(password, user.password);
        if (!isValid) {
          return null;
        }

        if (user.emailVerified === null && process.env.REQUIRE_EMAIL_VERIFICATION !== 'false') {
          throw new EmailUnverifiedError();
        }

        return {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          image: user.image || null,
          role: user.role || 'user',
          emailVerified: user.emailVerified || null,
        };
      },
    })
  );

  return providers;
}

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  ...authConfig,
  providers: buildProviders(),
  cookies: {
    sessionToken: {
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
  },
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ user, account, profile }) {
      if (!account || account.provider === 'credentials') {
        return true;
      }

      try {
        await connectDb();
        const emailVerified = isProviderEmailVerified(account.provider, profile);
        const resolution = await resolveOAuthSignIn({
          provider: account.provider,
          providerAccountId: account.providerAccountId,
          email: user.email,
          emailVerified,
          name: user.name,
          image: user.image,
        });

        if (!resolution.ok) {
          return '/login?error=OAuthAccountNotLinked';
        }

        const dbUser = resolution.user;
        user.id = dbUser._id.toString();
        user.name = dbUser.name;
        user.email = dbUser.email;
        user.image = dbUser.image || null;
        user.role = dbUser.role || 'user';
        user.emailVerified = dbUser.emailVerified || null;
        return true;
      } catch (err) {
        logger.error('OAuth signIn callback failed', {
          provider: account.provider,
          message: err?.message || 'Unknown error',
        });
        return '/login?error=OAuthCallbackError';
      }
    },
  },
});
