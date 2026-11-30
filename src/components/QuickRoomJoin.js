'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function QuickRoomJoin() {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState('');

  const handleJoinRoom = (e) => {
    e.preventDefault();
    const cleaned = roomCode.trim().toUpperCase();
    if (cleaned.length >= 4) {
      router.push(`/room/${cleaned}`);
    }
  };

  return (
    <form
      onSubmit={handleJoinRoom}
      className="mt-8 max-w-md mx-auto flex items-center gap-2 bg-base-100 border border-base-300 rounded-2xl p-2 shadow-sm"
    >
      <input
        type="text"
        value={roomCode}
        onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
        placeholder="Enter Live Room Code (e.g. X7K9Q2)"
        aria-label="Live room code"
        maxLength={8}
        className="input input-ghost input-sm flex-1 font-mono uppercase tracking-wider"
      />
      <button type="submit" className="btn btn-secondary btn-sm rounded-xl">
        Join Room
      </button>
    </form>
  );
}
