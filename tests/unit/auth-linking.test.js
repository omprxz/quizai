import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import User from '@/models/user';
import { isProviderEmailVerified, resolveOAuthSignIn } from '@/lib/authLinking';

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await User.deleteMany({});
});

describe('OAuth Account Linking & Verification Rules', () => {
  it('checks provider email verification flags safely', () => {
    expect(isProviderEmailVerified('google', { email_verified: true })).toBe(true);
    expect(isProviderEmailVerified('google', { email_verified: false })).toBe(false);
    expect(isProviderEmailVerified('facebook', { email: 'a@b.com' })).toBe(false);
    expect(isProviderEmailVerified('github', { email_verified: true })).toBe(true);
  });

  it('auto-links verified OAuth login to existing user', async () => {
    const existing = await User.create({
      name: 'Ada',
      email: 'ada@example.com',
      emailVerified: new Date(),
    });

    const res = await resolveOAuthSignIn({
      provider: 'github',
      providerAccountId: 'gh-123',
      email: 'ADA@example.com',
      emailVerified: true,
      name: 'Ada Lovelace',
      image: 'https://avatars.githubusercontent.com/u/1',
    });

    expect(res.ok).toBe(true);
    expect(String(res.user._id)).toBe(String(existing._id));
    expect(res.user.oauthAccounts[0].provider).toBe('github');
  });

  it('blocks auto-linking when OAuth email is NOT verified (account takeover prevention)', async () => {
    await User.create({
      name: 'Victim',
      email: 'victim@example.com',
      emailVerified: new Date(),
    });

    const res = await resolveOAuthSignIn({
      provider: 'facebook',
      providerAccountId: 'fb-999',
      email: 'victim@example.com',
      emailVerified: false,
      name: 'Attacker',
    });

    expect(res.ok).toBe(false);
    expect(res.reason).toBe('UNVERIFIED_EMAIL_CONFLICT');
  });

  it('creates and re-matches Twitter OAuth account without email', async () => {
    const first = await resolveOAuthSignIn({
      provider: 'twitter',
      providerAccountId: 'tw-42',
      email: null,
      emailVerified: false,
      name: 'X Learner',
    });
    expect(first.ok).toBe(true);
    expect(first.created).toBe(true);

    const second = await resolveOAuthSignIn({
      provider: 'twitter',
      providerAccountId: 'tw-42',
      email: null,
      emailVerified: false,
      name: 'X Learner',
    });
    expect(second.ok).toBe(true);
    expect(String(second.user._id)).toBe(String(first.user._id));
  });
});
