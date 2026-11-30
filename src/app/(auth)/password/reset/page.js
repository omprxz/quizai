'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import showToast from '@/components/showToast';
import PasswordInput from '@/components/PasswordInput';
import { emailSchema } from '@/lib/validation';
import { assertStrongPassword } from '@/lib/password';

export default function ResetPasswordPage() {
  const router = useRouter();
  const emailId = useId();
  const otpId = useId();

  const [formData, setFormData] = useState({ email: '', otp: '', newPassword: '' });
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    const check = emailSchema.safeParse(formData.email);
    if (!check.success) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/send-reset-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: check.data }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Unable to send reset code');
        return;
      }
      setOtpSent(true);
      showToast.success(data.message || 'Reset code sent if account exists');
    } catch {
      setError('Network error while requesting reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');

    const check = emailSchema.safeParse(formData.email);
    if (!check.success) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!formData.otp.trim()) {
      setError('Please enter the 6-digit code.');
      return;
    }
    const pwCheck = assertStrongPassword(formData.newPassword);
    if (!pwCheck.ok) {
      setError(pwCheck.message);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: check.data,
          otp: formData.otp.trim(),
          newPassword: formData.newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Unable to reset password');
        return;
      }
      showToast.success(data.message || 'Password reset successfully!');
      router.push('/login');
    } catch {
      setError('Network error while resetting password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-base-200 px-4 py-12">
      <div className="card w-full max-w-md bg-base-100 shadow-xl border border-base-300">
        <div className="card-body gap-4">
          <div className="text-center space-y-1">
            <h1 className="text-2xl font-bold">Reset Password</h1>
            <p className="text-sm text-base-content/70">
              {otpSent
                ? 'Enter the 6-digit code from your email and choose a strong new password.'
                : 'Enter your email address to receive a single-use reset code.'}
            </p>
          </div>

          {error && (
            <div className="alert alert-error text-sm py-2.5" role="alert">
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={otpSent ? handleReset : handleSendOtp} className="space-y-3" noValidate>
            <div className="form-control">
              <label htmlFor={emailId} className="label py-1">
                <span className="label-text font-medium">Email</span>
              </label>
              <input
                id={emailId}
                type="email"
                name="email"
                disabled={otpSent}
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
                className="input input-bordered w-full"
                required
              />
            </div>

            {otpSent && (
              <>
                <div className="form-control">
                  <label htmlFor={otpId} className="label py-1">
                    <span className="label-text font-medium">6-Digit Reset Code</span>
                  </label>
                  <input
                    id={otpId}
                    type="text"
                    inputMode="numeric"
                    name="otp"
                    value={formData.otp}
                    onChange={handleChange}
                    placeholder="123456"
                    className="input input-bordered w-full font-mono tracking-widest"
                    required
                  />
                </div>

                <PasswordInput
                  label="New Password"
                  name="newPassword"
                  value={formData.newPassword}
                  onChange={handleChange}
                  autoComplete="new-password"
                  showStrengthMeter
                />
              </>
            )}

            <button type="submit" disabled={loading} className="btn btn-primary w-full">
              {loading ? (
                <>
                  <span className="loading loading-spinner loading-sm" />
                  Please wait...
                </>
              ) : otpSent ? (
                'Reset Password'
              ) : (
                'Send Reset Code'
              )}
            </button>
          </form>

          <div className="flex justify-between text-sm pt-2">
            <Link href="/login" className="link link-primary">
              Back to Sign in
            </Link>
            <Link href="/register" className="link link-primary">
              Create account
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
