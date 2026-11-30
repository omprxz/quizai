'use client';

import { useState, useId } from 'react';
import { useRouter } from 'next/navigation';
import { Radio, ArrowRight } from 'lucide-react';

export default function JoinLiveRoomIndexPage() {
  const router = useRouter();
  const codeId = useId();
  const [code, setCode] = useState('');

  const handleJoin = (e) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length >= 4) {
      router.push(`/room/${cleaned}`);
    }
  };

  return (
    <main className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <div className="card bg-base-100 border border-base-300 rounded-2xl shadow-lg max-w-md w-full p-6 space-y-5">
        <div className="text-center space-y-2">
          <div className="inline-flex p-3 rounded-2xl bg-secondary/15 text-secondary">
            <Radio className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold">Join a Live Quiz Room</h1>
          <p className="text-sm text-base-content/70">
            No account needed — enter the room code shared by your host.
          </p>
        </div>

        <form onSubmit={handleJoin} className="space-y-4">
          <div className="form-control">
            <label htmlFor={codeId} className="label py-1">
              <span className="label-text font-medium">Room Code</span>
            </label>
            <input
              id={codeId}
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. AB34CD"
              maxLength={8}
              className="input input-bordered text-center font-mono text-2xl tracking-[0.25em] uppercase"
              required
            />
          </div>
          <button type="submit" className="btn btn-secondary w-full gap-2">
            Enter Room <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </main>
  );
}
