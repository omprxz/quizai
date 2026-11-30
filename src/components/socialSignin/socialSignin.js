'use client';

import { useEffect, useState } from 'react';
import { signIn, useSession } from 'next-auth/react';

const GOOGLE_PROVIDER = {
  id: 'google',
  name: 'Google',
  icon: (
    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.54-5.17 3.54-8.97Z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96h-4.01v3.14C3.515 21.3 7.565 24 12.255 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.535 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62h-4.01a11.99 11.99 0 0 0 0 10.76l4.01-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0 7.565 0 3.515 2.7 1.525 6.62l4.01 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  ),
};

export default function SocialSigninButton({ callbackUrl = '/dashboard' }) {
  const { status } = useSession();
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/enabled-providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.providers) {
          setGoogleEnabled(Boolean(data.providers.google));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // When Google sign-in finishes in the opened tab, sync this tab to callbackUrl
  useEffect(() => {
    if (status === 'authenticated') {
      const target = callbackUrl && callbackUrl.startsWith('/') && !callbackUrl.startsWith('//')
        ? callbackUrl
        : '/dashboard';
      window.location.assign(new URL(target, window.location.origin).toString());
    }
  }, [status, callbackUrl]);

  const handleSignIn = async () => {
    if (!googleEnabled || pending) return;
    setPending(true);
    const authTab = window.open('', '_blank');
    try {
      const res = await signIn(GOOGLE_PROVIDER.id, { callbackUrl, redirect: false });
      if (res?.url) {
        if (authTab && !authTab.closed) {
          authTab.location.href = res.url;
        } else {
          window.open(res.url, '_blank');
        }
      } else {
        authTab?.close?.();
      }
    } catch {
      authTab?.close?.();
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="w-full space-y-2">
      <button
        type="button"
        data-provider="google"
        aria-label="Continue with Google"
        disabled={!loaded || !googleEnabled || pending}
        title={
          !loaded
            ? 'Checking availability...'
            : googleEnabled
            ? 'Sign in with Google (opens in new tab)'
            : 'Google OAuth is not configured on this server'
        }
        onClick={handleSignIn}
        className="btn btn-outline w-full h-11 gap-2.5 font-medium justify-center disabled:bg-base-200 disabled:text-base-content/80 disabled:border-base-300"
      >
        {pending ? <span className="loading loading-spinner loading-xs" /> : GOOGLE_PROVIDER.icon}
        <span>Continue with Google</span>
      </button>
      {loaded && !googleEnabled && (
        <p className="text-xs text-center text-base-content/60">
          Google sign-in unlocks once GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are configured.
        </p>
      )}
    </div>
  );
}
