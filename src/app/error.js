'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function GlobalError({ error, reset }) {
  useEffect(() => {
    console.error('Unhandled page error:', error);
  }, [error]);

  return (
    <main className="min-h-[80vh] flex items-center justify-center px-4">
      <div className="card bg-base-100 border border-base-300 shadow-lg max-w-md w-full text-center">
        <div className="card-body items-center gap-4">
          <div className="p-4 rounded-2xl bg-error/10 text-error">
            <AlertTriangle className="h-10 w-10" />
          </div>
          <h1 className="text-2xl font-bold">Something went wrong</h1>
          <p className="text-sm text-base-content/70">
            An unexpected error occurred while loading this view. Please try again.
          </p>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => reset()} className="btn btn-primary btn-sm gap-1.5">
              <RefreshCw className="h-4 w-4" /> Try again
            </button>
            <Link href="/dashboard" className="btn btn-ghost btn-sm">
              Dashboard
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
