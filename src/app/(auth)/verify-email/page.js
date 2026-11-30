'use client';

import { Suspense, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import showToast from '@/components/showToast';
import { emailSchema } from '@/lib/validation';

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const initialEmail = searchParams?.get('email') || '';
  const initialToken = searchParams?.get('token') || '';

  const emailId = useId();
  const tokenId = useId();

  const [email, setEmail] = useState(initialEmail);
  const [token, setToken] = useState(initialToken);
  const [status, setStatus] = useState(initialEmail && initialToken ? 'verifying' : 'idle');
  const [message, setMessage] = useState('');
  const [resending, setResending] = useState(false);

  const verify = async (targetEmail, targetToken) => {
    setStatus('verifying');
    setMessage('');
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, token: targetToken }),
      });
      const data = await res.json();
      if (res.ok) {
        setStatus('verified');
        setMessage(data.message || 'Email verified successfully.');
        showToast.success('Email verified!');
      } else {
        setStatus('error');
        setMessage(data.message || 'Verification failed.');
      }
    } catch {
      setStatus('error');
      setMessage('Network error while verifying email.');
    }
  };

  useEffect(() => {
    if (!initialEmail || !initialToken) return;
    let active = true;
    fetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: initialEmail, token: initialToken }),
    })
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok) {
          setStatus('verified');
          setMessage(data.message || 'Email verified successfully.');
          showToast.success('Email verified!');
        } else {
          setStatus('error');
          setMessage(data.message || 'Verification failed.');
        }
      })
      .catch(() => {
        if (!active) return;
        setStatus('error');
        setMessage('Network error while verifying email.');
      });
    return () => {
      active = false;
    };
  }, [initialEmail, initialToken]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const check = emailSchema.safeParse(email);
    if (!check.success) {
      setStatus('error');
      setMessage('Please enter a valid email address.');
      return;
    }
    if (!token.trim()) {
      setStatus('error');
      setMessage('Please enter your verification token.');
      return;
    }
    verify(check.data, token.trim());
  };

  const handleResend = async () => {
    const check = emailSchema.safeParse(email);
    if (!check.success) {
      showToast.error('Enter your email first');
      return;
    }
    setResending(true);
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: check.data }),
      });
      const data = await res.json();
      showToast.success(data.message || 'Verification link sent');
    } catch {
      showToast.error('Unable to resend verification link');
    } finally {
      setResending(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-base-200 px-4 py-12">
      <div className="card w-full max-w-md bg-base-100 shadow-xl border border-base-300">
        <div className="card-body gap-4">
          <h1 className="text-2xl font-bold text-center">Verify your email</h1>

          {status === 'verifying' && (
            <div className="flex flex-col items-center gap-3 py-6">
              <span className="loading loading-spinner loading-lg text-primary" />
              <p className="text-sm text-base-content/70">Verifying your token...</p>
            </div>
          )}

          {status === 'verified' && (
            <div className="space-y-4 text-center">
              <div className="alert alert-success text-sm">{message}</div>
              <Link href="/login" className="btn btn-primary w-full">
                Continue to Sign in
              </Link>
            </div>
          )}

          {(status === 'idle' || status === 'error') && (
            <>
              {status === 'error' && message && (
                <div className="alert alert-error text-sm" role="alert">
                  <span>{message}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="form-control">
                  <label htmlFor={emailId} className="label py-1">
                    <span className="label-text font-medium">Email</span>
                  </label>
                  <input
                    id={emailId}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="input input-bordered w-full"
                    required
                  />
                </div>
                <div className="form-control">
                  <label htmlFor={tokenId} className="label py-1">
                    <span className="label-text font-medium">Verification Token</span>
                  </label>
                  <input
                    id={tokenId}
                    type="text"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="Paste verification token"
                    className="input input-bordered w-full font-mono text-xs"
                    required
                  />
                </div>
                <button type="submit" className="btn btn-primary w-full">
                  Verify Email
                </button>
              </form>

              <button
                type="button"
                onClick={handleResend}
                disabled={resending}
                className="btn btn-ghost btn-sm w-full"
              >
                {resending ? 'Sending...' : 'Resend verification link'}
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <span className="loading loading-spinner loading-lg text-primary" />
        </div>
      }
    >
      <VerifyEmailInner />
    </Suspense>
  );
}
