'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function RedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const target = searchParams?.get('target') || '/dashboard';

  useEffect(() => {
    const safeTarget =
      target && target.startsWith('/') && !target.startsWith('//') ? target : '/dashboard';
    router.replace(safeTarget);
  }, [router, target]);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="text-center space-y-3">
        <span className="loading loading-spinner loading-lg text-primary" />
        <p className="text-sm text-base-content/70">Redirecting to your dashboard...</p>
      </div>
    </div>
  );
}

export default function SocialSignInRedirectPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen">
          <span className="loading loading-spinner loading-lg text-primary" />
        </div>
      }
    >
      <RedirectContent />
    </Suspense>
  );
}
