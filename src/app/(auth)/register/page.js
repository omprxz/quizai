'use client';

import { Suspense, useId, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import showToast from '@/components/showToast';
import PasswordInput from '@/components/PasswordInput';
import SocialSigninButton from '@/components/socialSignin/socialSignin';
import { emailSchema } from '@/lib/validation';
import { assertStrongPassword } from '@/lib/password';

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams?.get('callbackUrl') || '/dashboard';
  const nameId = useId();
  const emailId = useId();

  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState('');

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setFieldErrors({});

    const errors = {};
    if (formData.name.trim().length < 2) {
      errors.name = 'Name must be at least 2 characters';
    }
    const emailCheck = emailSchema.safeParse(formData.email);
    if (!emailCheck.success) {
      errors.email = emailCheck.error.issues[0]?.message || 'Invalid email address';
    }
    const pwCheck = assertStrongPassword(formData.password);
    if (!pwCheck.ok) {
      errors.password = pwCheck.message;
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.name.trim(),
          email: emailCheck.data,
          password: formData.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.message || 'Unable to register');
        return;
      }
      setFormData({ name: '', email: '', password: '' });
      if (data?.verificationRequired === false) {
        showToast.success('Account created! You can sign in now.');
        const target =
          callbackUrl && callbackUrl !== '/dashboard'
            ? `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`
            : '/login';
        router.push(target);
        return;
      }
      setRegisteredEmail(emailCheck.data);
      showToast.success('Account created! Check your email to verify.');
    } catch {
      setFormError('Network error while creating account');
    } finally {
      setLoading(false);
    }
  };

  if (registeredEmail) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-base-200 px-4 py-12">
        <div className="card w-full max-w-md bg-base-100 shadow-xl border border-base-300">
          <div className="card-body text-center gap-4">
            <h1 className="text-2xl font-bold">Verify your email</h1>
            <p className="text-sm text-base-content/80">
              We sent a verification link to <strong>{registeredEmail}</strong>. Open the link in
              your inbox to activate your account.
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <Link href="/verify-email" className="btn btn-primary w-full">
                Enter verification token
              </Link>
              <Link href="/login" className="btn btn-ghost w-full">
                Back to sign in
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-base-200 px-4 py-12">
      <div className="card w-full max-w-md bg-base-100 shadow-xl border border-base-300">
        <div className="card-body gap-4">
          <div className="text-center space-y-1">
            <h1 className="text-2xl font-bold tracking-tight">Create your QuizAI account</h1>
            <p className="text-sm text-base-content/70">
              Generate smarter quizzes, flashcards, and live games
            </p>
          </div>

          {formError && (
            <div className="alert alert-error text-sm py-2.5" role="alert">
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            <div className="form-control w-full">
              <label htmlFor={nameId} className="label py-1">
                <span className="label-text font-medium">Full Name</span>
              </label>
              <input
                id={nameId}
                type="text"
                name="name"
                autoComplete="name"
                placeholder="Ada Lovelace"
                value={formData.name}
                onChange={handleChange}
                aria-invalid={Boolean(fieldErrors.name)}
                className={`input input-bordered w-full ${fieldErrors.name ? 'input-error' : ''}`}
                required
              />
              {fieldErrors.name && (
                <p className="text-error text-xs mt-1" role="alert">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            <div className="form-control w-full">
              <label htmlFor={emailId} className="label py-1">
                <span className="label-text font-medium">Email</span>
              </label>
              <input
                id={emailId}
                type="email"
                name="email"
                autoComplete="email"
                placeholder="ada@example.store"
                value={formData.email}
                onChange={handleChange}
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
              value={formData.password}
              onChange={handleChange}
              autoComplete="new-password"
              showStrengthMeter
              error={fieldErrors.password}
            />

            <button type="submit" disabled={loading} className="btn btn-primary w-full mt-2">
              {loading ? (
                <>
                  <span className="loading loading-spinner loading-sm" />
                  Creating account...
                </>
              ) : (
                'Create account'
              )}
            </button>
          </form>

          <div className="divider text-xs text-base-content/60 my-1">or continue with</div>

          <SocialSigninButton callbackUrl={callbackUrl} />

          <p className="text-center text-sm text-base-content/70 mt-2">
            Already have an account?{' '}
            <Link href="/login" className="link link-primary font-semibold">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <span className="loading loading-spinner loading-lg text-primary" />
        </div>
      }
    >
      <RegisterForm />
    </Suspense>
  );
}
