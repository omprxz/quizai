'use client';

import { useEffect, useState } from 'react';
import { signIn } from 'next-auth/react';

const PROVIDERS = [
  {
    id: 'github',
    name: 'GitHub',
    icon: (
      <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
      </svg>
    ),
  },
  {
    id: 'facebook',
    name: 'Facebook',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#1877F2"
          d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
        />
      </svg>
    ),
  },
  {
    id: 'twitter',
    name: 'X (Twitter)',
    icon: (
      <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
  {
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
  },
];

export default function SocialSigninButton({ callbackUrl = '/dashboard' }) {
  const [enabled, setEnabled] = useState({
    github: false,
    facebook: false,
    twitter: false,
    google: false,
  });
  const [loaded, setLoaded] = useState(false);
  const [pendingProvider, setPendingProvider] = useState(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/enabled-providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.providers) {
          setEnabled(data.providers);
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

  const handleSignIn = async (providerId) => {
    if (!enabled[providerId] || pendingProvider) return;
    setPendingProvider(providerId);
    try {
      await signIn(providerId, { callbackUrl });
    } catch {
      setPendingProvider(null);
    }
  };

  return (
    <div className="w-full space-y-2">
      <div className="grid grid-cols-2 gap-2.5">
        {PROVIDERS.map((p) => {
          const isConfigured = enabled[p.id];
          const isPending = pendingProvider === p.id;
          return (
            <button
              key={p.id}
              type="button"
              data-provider={p.id}
              aria-label={`Continue with ${p.name}`}
              disabled={!loaded || !isConfigured || Boolean(pendingProvider)}
              title={
                !loaded
                  ? 'Checking availability...'
                  : isConfigured
                  ? `Sign in with ${p.name}`
                  : `${p.name} OAuth is not configured on this server`
              }
              onClick={() => handleSignIn(p.id)}
              className="btn btn-outline btn-sm h-11 gap-2 font-medium justify-center disabled:bg-base-200 disabled:text-base-content/80 disabled:border-base-300"
            >
              {isPending ? <span className="loading loading-spinner loading-xs" /> : p.icon}
              <span>{p.name}</span>
            </button>
          );
        })}
      </div>
      {loaded && !Object.values(enabled).some(Boolean) && (
        <p className="text-xs text-center text-base-content/60">
          Social sign-in buttons unlock once OAuth client keys are configured.
        </p>
      )}
    </div>
  );
}
