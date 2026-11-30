'use client';

import { useState, useEffect, useId } from 'react';
import { useSession } from 'next-auth/react';
import { Share2, Copy, Check, Award, Flame, Sparkles } from 'lucide-react';
import showToast from '@/components/showToast';
import PasswordInput from '@/components/PasswordInput';
import ApiKeysPanel from '@/components/ApiKeysPanel';
import { Modal } from '@/components/ui';
import { emailSchema } from '@/lib/validation';
import { assertStrongPassword } from '@/lib/password';

export default function ProfileSettingsPage() {
  const { update } = useSession();
  const nameId = useId();
  const emailId = useId();

  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [leaderboardOptIn, setLeaderboardOptIn] = useState(false);
  const [gamification, setGamification] = useState({ xp: 0, level: 1, streak: 0, badges: [] });
  const [oauthProviders, setOauthProviders] = useState([]);

  const [savingProfile, setSavingProfile] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/user')
      .then((res) => res.json())
      .then((res) => {
        if (!active || !res?.data) return;
        const d = res.data;
        setUserId(d._id || '');
        setName(d.name || '');
        setEmail(d.email || '');
        setLeaderboardOptIn(Boolean(d.leaderboardOptIn));
        setOauthProviders(d.oauthProviders || []);
        setGamification({
          xp: d.xp || 0,
          level: d.level || 1,
          streak: d.streak || 0,
          badges: d.badges || [],
        });
      })
      .catch(() => showToast.error('Failed to load profile'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      showToast.error('Name must be at least 2 characters');
      return;
    }
    const emailCheck = emailSchema.safeParse(email);
    if (!emailCheck.success) {
      showToast.error('Invalid email address');
      return;
    }

    setSavingProfile(true);
    try {
      const res = await fetch('/api/user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: emailCheck.data,
          leaderboardOptIn,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Failed to update profile');
        return;
      }
      await update({ name: name.trim(), email: emailCheck.data });
      showToast.success('Profile updated!');
    } catch {
      showToast.error('Network error updating profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!currentPassword) {
      showToast.error('Current password is required');
      return;
    }
    const pwCheck = assertStrongPassword(newPassword);
    if (!pwCheck.ok) {
      showToast.error(pwCheck.message);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      showToast.error('New passwords do not match');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch('/api/password/modify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to change password');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      showToast.success('Password updated!');
    } catch {
      showToast.error('Network error changing password');
    } finally {
      setSavingPassword(false);
    }
  };

  const profileUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/dashboard/user/${userId}` : '';

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <span className="loading loading-spinner loading-lg text-primary" />
      </div>
    );
  }

  return (
    <main className="max-w-2xl mx-auto px-4 py-8 space-y-6">
      {/* Gamification Overview */}
      <section className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="badge badge-primary badge-lg gap-1">
              <Sparkles className="h-4 w-4" /> Level {gamification.level}
            </span>
            <span className="text-sm font-semibold">{gamification.xp} XP</span>
            <span className="badge badge-accent badge-lg gap-1">
              <Flame className="h-4 w-4" /> {gamification.streak}d streak
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="btn btn-outline btn-sm gap-1.5"
          >
            <Share2 className="h-4 w-4" /> Share Public Profile
          </button>
        </div>

        {gamification.badges.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {gamification.badges.map((b) => (
              <span key={b.id} className="badge badge-secondary badge-outline gap-1">
                <Award className="h-3.5 w-3.5" /> {b.name}
              </span>
            ))}
          </div>
        )}

        {oauthProviders.length > 0 && (
          <p className="text-xs text-base-content/70">
            Linked social accounts: <span className="capitalize">{oauthProviders.join(', ')}</span>
          </p>
        )}
      </section>

      {/* Profile Details */}
      <form
        onSubmit={handleSaveProfile}
        className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-4"
      >
        <h1 className="text-xl font-bold">Profile Settings</h1>

        <div className="form-control">
          <label htmlFor={nameId} className="label py-1">
            <span className="label-text font-medium">Name</span>
          </label>
          <input
            id={nameId}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="input input-bordered w-full"
            required
          />
        </div>

        <div className="form-control">
          <label htmlFor={emailId} className="label py-1">
            <span className="label-text font-medium">Email</span>
          </label>
          <input
            id={emailId}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input input-bordered w-full"
            required
          />
        </div>

        <label className="label cursor-pointer justify-start gap-3">
          <input
            type="checkbox"
            checked={leaderboardOptIn}
            onChange={(e) => setLeaderboardOptIn(e.target.checked)}
            className="checkbox checkbox-primary checkbox-sm"
          />
          <span className="label-text text-sm">
            Show my name and XP on the public QuizAI leaderboard
          </span>
        </label>

        <button type="submit" disabled={savingProfile} className="btn btn-primary w-full sm:w-auto">
          {savingProfile ? 'Saving...' : 'Save Profile'}
        </button>
      </form>

      <ApiKeysPanel />

      {/* Change Password */}
      <form
        onSubmit={handleChangePassword}
        className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-4"
      >
        <h2 className="text-xl font-bold">Change Password</h2>

        <PasswordInput
          label="Current Password"
          name="currentPassword"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          autoComplete="current-password"
        />

        <PasswordInput
          label="New Password"
          name="newPassword"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          autoComplete="new-password"
          showStrengthMeter
        />

        <PasswordInput
          label="Confirm New Password"
          name="confirmNewPassword"
          value={confirmNewPassword}
          onChange={(e) => setConfirmNewPassword(e.target.value)}
          autoComplete="new-password"
        />

        <button type="submit" disabled={savingPassword} className="btn btn-outline w-full sm:w-auto">
          {savingPassword ? 'Updating...' : 'Update Password'}
        </button>
      </form>

      <Modal open={shareOpen} onClose={() => setShareOpen(false)} title="Share Public Profile">
        <p className="text-sm text-base-content/75 mb-3">
          Anyone with this link can view your public quizzes and study achievements (your email is
          always kept private).
        </p>
        <div className="flex gap-2">
          <input type="text" readOnly value={profileUrl} className="input input-bordered input-sm flex-1" />
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(profileUrl);
              setCopied(true);
              showToast.success('Copied!');
            }}
            className="btn btn-primary btn-sm"
            aria-label="Copy profile link"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </button>
        </div>
      </Modal>
    </main>
  );
}
