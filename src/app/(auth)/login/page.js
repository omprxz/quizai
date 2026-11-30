'use client';

import { Suspense, useId, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import showToast from '@/components/showToast';
import PasswordInput from '@/components/PasswordInput';
import SocialSigninButton from '@/components/socialSignin/socialSignin';
import { emailSchema } from '@/lib/validation';

const ERROR_MESSAGES = {
  CredentialsSignin: 'Invalid email or password.',
  EMAIL_NOT_VERIFIED: 'Please verify your email address before signing in.',
  OAuthAccountNotLinked:
    'This social account email is not verified or belongs to an existing account. Sign in with your original method.',
  OAuthCallbackError:
    'Unable to complete Google sign-in due to a server error. Please try again.',
  AccessDenied: 'Sign-in was cancelled or denied.',
};

function sanitizeCallbackUrl(raw) {
  if (!raw || typeof raw !== 'string') return '/dashboard';
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return '/dashboard';
}

function LoginForm() {
  const searchParams = useSearchParams();
  const emailId = useId();

  const rawCallback = searchParams?.get('callbackUrl') || searchParams?.get('target') || '/dashboard';
  const callbackUrl = sanitizeCallbackUrl(rawCallback);
  const urlError = searchParams?.get('error');
  const urlCode = searchParams?.get('code');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(
    (urlCode && ERROR_MESSAGES[urlCode]) || (urlError && ERROR_MESSAGES[urlError]) || ''
  );
  const [unverifiedEmail, setUnverifiedEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setFieldErrors({});

    const emailCheck = emailSchema.safeParse(email);
    const errors = {};
    if (!emailCheck.success) {
      errors.email = emailCheck.error.issues[0]?.message || 'Invalid email address';
    }
    if (!password) {
      errors.password = 'Password is required';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setLoading(true);
    try {
      const result = await signIn('credentials', {
        email: emailCheck.data,
        password,
        redirect: false,
        callbackUrl,
      });

      if (result?.error) {
        if (result.code === 'EMAIL_NOT_VERIFIED') {
          setUnverifiedEmail(emailCheck.data);
          setFormError(ERROR_MESSAGES.EMAIL_NOT_VERIFIED);
        } else {
          setFormError(ERROR_MESSAGES[result.code] || ERROR_MESSAGES[result.error] || 'Invalid email or password.');
        }
        return;
      }

      showToast.success('Welcome back!');
      window.location.assign(callbackUrl);
    } catch {
      setFormError('Unable to sign in right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedEmail || resending) return;
    setResending(true);
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: unverifiedEmail }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast.success(data.message || 'Verification email sent');
      } else {
        showToast.error(data.message || 'Unable to resend link');
      }
    } catch {
      showToast.error('Network error while resending verification link');
    } finally {
      setResending(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-base-200 px-4 py-12">
      <div className="card w-full max-w-md bg-base-100 shadow-xl border border-base-300">
        <div className="card-body gap-4">
          <div className="text-center space-y-1">
            <h1 className="text-2xl font-bold tracking-tight">Sign in to QuizAI</h1>
            <p className="text-sm text-base-content/70">
              Continue learning, creating, and competing
            </p>
          </div>

          {formError && (
            <div className="alert alert-error text-sm py-2.5" role="alert">
              <div className="flex flex-col gap-1.5 w-full">
                <span>{formError}</span>
                {unverifiedEmail && (
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resending}
                    className="btn btn-xs btn-outline self-start"
                  >
                    {resending ? 'Sending...' : 'Resend verification link'}
                  </button>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            <div className="form-control w-full">
              <label htmlFor={emailId} className="label py-1">
                <span className="label-text font-medium">Email</span>
              </label>
              <input
                id={emailId}
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(fieldErrors.email)}
                className={`input input-bordered w-full ${fieldErrors.email ? 'input-error' : ''}`}
                required
              />
              {fieldErrors.email && (
                <p className="text-error text-xs mt-1" role="alert">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <PasswordInput
              label="Password"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              error={fieldErrors.password}
            />

            <div className="flex justify-end">
              <Link href="/password/reset" className="link link-primary text-xs font-medium">
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full"
            >
              {loading ? (
                <>
                  <span className="loading loading-spinner loading-sm" />
                  Signing in...
                </>
              ) : (
                'Sign in'
              )}
            </button>
          </form>

          <div className="divider text-xs text-base-content/60 my-1">or continue with</div>

          <SocialSigninButton callbackUrl={callbackUrl} />

          <p className="text-center text-sm text-base-content/70 mt-2">
            New to QuizAI?{' '}
            <Link
              href={`/register${callbackUrl !== '/dashboard' ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ''}`}
              className="link link-primary font-semibold"
            >
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <span className="loading loading-spinner loading-lg text-primary" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
