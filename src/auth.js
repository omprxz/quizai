import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import GitHub from 'next-auth/providers/github';
import Facebook from 'next-auth/providers/facebook';
import Twitter from 'next-auth/providers/twitter';
import Google from 'next-auth/providers/google';
import bcrypt from 'bcryptjs';
import { authConfig } from '@/auth.config';
import connectDb from '@/lib/db';
import User from '@/models/user';
import { getEnv } from '@/lib/env';
import { normalizeEmail } from '@/lib/validation';
import { isProviderEmailVerified, resolveOAuthSignIn } from '@/lib/authLinking';
import { checkRateLimit } from '@/lib/rateLimit';

class EmailUnverifiedError extends CredentialsSignin {
  code = 'EMAIL_NOT_VERIFIED';
}

function buildProviders() {
  const env = getEnv();
  const providers = [];

  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
    providers.push(
      GitHub({
        clientId: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
        userinfo: {
          url: 'https://api.github.com/user',
          async request({ tokens }) {
            const profile = await fetch('https://api.github.com/user', {
              headers: {
                Authorization: `Bearer ${tokens.access_token}`,
                'User-Agent': 'quizai-authjs',
              },
            }).then((r) => r.json());

            const emailsRes = await fetch('https://api.github.com/user/emails', {
              headers: {
                Authorization: `Bearer ${tokens.access_token}`,
                'User-Agent': 'quizai-authjs',
              },
            });
            if (emailsRes.ok) {
              const emails = await emailsRes.json();
              if (Array.isArray(emails)) {
                const verifiedPrimary =
                  emails.find((e) => e.primary && e.verified) ||
                  emails.find((e) => e.verified);
                if (verifiedPrimary) {
                  profile.email = verifiedPrimary.email;
                  profile.email_verified = true;
                } else {
                  profile.email_verified = false;
                }
              }
            }
            return profile;
          },
        },
      })
    );
  }

  if (env.FACEBOOK_CLIENT_ID && env.FACEBOOK_CLIENT_SECRET) {
    providers.push(
      Facebook({
        clientId: env.FACEBOOK_CLIENT_ID,
        clientSecret: env.FACEBOOK_CLIENT_SECRET,
      })
    );
  }

  if (env.TWITTER_CLIENT_ID && env.TWITTER_CLIENT_SECRET) {
    providers.push(
      Twitter({
        clientId: env.TWITTER_CLIENT_ID,
        clientSecret: env.TWITTER_CLIENT_SECRET,
      })
    );
  }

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
    },
  },
});
