import User from '@/models/user';
import { normalizeEmail } from '@/lib/validation';

/**
 * Determine whether the OAuth provider verified the user's email address.
 * Never trust an unverified email for automatic account linking.
 */
export function isProviderEmailVerified(provider, profile) {
  if (!profile) return false;
  if (provider === 'google') {
    return profile.email_verified === true;
  }
  if (provider === 'github') {
    return profile.email_verified === true;
  }
  // Facebook and Twitter/X do not guarantee an email_verified claim in default profiles
  return profile.email_verified === true;
}

/**
 * Resolve or create a User document for an OAuth sign-in.
 * - Matches existing linked (provider, providerAccountId) first.
 * - Auto-links by email ONLY when emailVerified === true.
 * - Rejects unverified email collisions to prevent account takeover.
 */
export async function resolveOAuthSignIn({
  provider,
  providerAccountId,
  email,
  emailVerified,
  name,
  image,
}) {
  if (!provider || !providerAccountId) {
    return { ok: false, reason: 'INVALID_OAUTH_ACCOUNT' };
  }

  const accountIdStr = String(providerAccountId);

  // 1. Existing linked account always signs into that exact user
  const linkedUser = await User.findOne({
    oauthAccounts: {
      $elemMatch: { provider, providerAccountId: accountIdStr },
    },
  });

  if (linkedUser) {
    let dirty = false;
    if (!linkedUser.image && image) {
      linkedUser.image = image;
      dirty = true;
    }
    if (emailVerified && !linkedUser.emailVerified) {
      linkedUser.emailVerified = new Date();
      dirty = true;
    }
    if (dirty) await linkedUser.save();
    return { ok: true, user: linkedUser, linked: true };
  }

  const normalizedEmail = email ? normalizeEmail(email) : null;

  // 2. Email present: check for existing user
  if (normalizedEmail) {
    const existingByEmail = await User.findOne({ email: normalizedEmail });

    if (existingByEmail) {
      if (!emailVerified) {
        // Prevent account takeover via unverified OAuth email claim
        return { ok: false, reason: 'UNVERIFIED_EMAIL_CONFLICT' };
      }

      existingByEmail.oauthAccounts.push({
        provider,
        providerAccountId: accountIdStr,
        linkedAt: new Date(),
      });
      if (!existingByEmail.emailVerified) {
        existingByEmail.emailVerified = new Date();
      }
      if (!existingByEmail.image && image) {
        existingByEmail.image = image;
      }
      await existingByEmail.save();
      return { ok: true, user: existingByEmail, linked: true };
    }
  }

  // 3. Create new user (Twitter OAuth 2.0 may omit email; use non-routable placeholder)
  const fallbackEmail =
    normalizedEmail || `${provider}_${accountIdStr}@users.noreply.quizai.local`;
  const displayName =
    (name && String(name).trim()) ||
    (normalizedEmail ? normalizedEmail.split('@')[0] : `${provider} User`);

  const newUser = await User.create({
    name: displayName.slice(0, 100),
    email: fallbackEmail,
    emailVerified: emailVerified ? new Date() : null,
    image: image || null,
    password: null,
    oauthAccounts: [
      {
        provider,
        providerAccountId: accountIdStr,
        linkedAt: new Date(),
      },
    ],
  });

  return { ok: true, user: newUser, created: true };
}
