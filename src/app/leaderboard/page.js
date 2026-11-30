'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Trophy, Flame, Sparkles } from 'lucide-react';
import { EmptyState, SkeletonCard } from '@/components/ui';

export default function LeaderboardPage() {
  const [leaders, setLeaders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/leaderboard')
      .then((res) => res.json())
      .then((data) => {
        if (active) setLeaders(data.leaders || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Trophy className="h-6 w-6 text-accent" /> QuizAI Leaderboard
          </h1>
          <p className="text-sm text-base-content/70">
            Learners who opted in via Profile Settings
          </p>
        </div>
        <Link href="/dashboard/settings/profile" className="btn btn-outline btn-sm">
          Opt In / Settings
        </Link>
      </div>

      {loading ? (
        <SkeletonCard rows={5} />
      ) : leaders.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="Leaderboard is warming up"
          description="Opt in from your Profile Settings and complete quizzes to claim the #1 spot!"
          action={
            <Link href="/dashboard/settings/profile" className="btn btn-primary btn-sm">
              Opt In Now
            </Link>
          }
        />
      ) : (
        <div className="card bg-base-100 border border-base-300 rounded-2xl overflow-hidden">
          <table className="table w-full text-sm">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Learner</th>
                <th>Level</th>
                <th>XP</th>
                <th>Streak</th>
              </tr>
            </thead>
            <tbody>
              {leaders.map((u) => (
                <tr key={u.id}>
                  <td className="font-bold">#{u.rank}</td>
                  <td>
                    <Link href={`/dashboard/user/${u.id}`} className="font-medium hover:text-primary">
                      {u.name}
                    </Link>
                  </td>
                  <td>
                    <span className="badge badge-primary badge-sm gap-1">
                      <Sparkles className="h-3 w-3" /> {u.level}
                    </span>
                  </td>
                  <td className="font-semibold">{u.xp}</td>
                  <td>
                    <span className="inline-flex items-center gap-1 text-accent font-medium">
                      <Flame className="h-4 w-4" /> {u.streak}d
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
