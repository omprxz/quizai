import Link from 'next/link';
import { FileQuestion } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="min-h-[80vh] flex items-center justify-center px-4">
      <div className="card bg-base-100 border border-base-300 shadow-lg max-w-md w-full text-center">
        <div className="card-body items-center gap-4">
          <div className="p-4 rounded-2xl bg-primary/10 text-primary">
            <FileQuestion className="h-10 w-10" />
          </div>
          <h1 className="text-3xl font-bold">Page not found</h1>
          <p className="text-sm text-base-content/70">
            The quiz or page you are looking for may have moved, expired, or been made private.
          </p>
          <div className="flex gap-3 pt-2">
            <Link href="/" className="btn btn-outline btn-sm">
              Home
            </Link>
            <Link href="/dashboard" className="btn btn-primary btn-sm">
              Go to Dashboard
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
