'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { Trophy, Flame, Award, Crown, Medal, Search, Sparkles } from 'lucide-react';
import { EmptyState, SkeletonCard } from '@/components/ui';
import showToast from '@/components/showToast';

function UserAvatar({ name, image, size = 'h-12 w-12', textSize = 'text-base' }) {
  const initial = (name || 'U').trim().charAt(0).toUpperCase();
  if (image) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={image}
        alt={name || 'Learner'}
        className={`${size} rounded-full object-cover border-2 border-base-100 shadow-xs`}
      />
    );
  }
  return (
    <div
      className={`${size} rounded-full bg-primary/15 text-primary font-bold flex items-center justify-center border-2 border-base-100 shadow-xs ${textSize}`}
    >
      {initial}
    </div>
  );
}

export default function LeaderboardPage() {
  const { data: session } = useSession();
  const [leaders, setLeaders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/leaderboard?limit=50')
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok) setLeaders(data.leaders || []);
      })
      .catch(() => {
        if (active) showToast.error('Failed to load leaderboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentUserId = session?.user?.id || '';

  const filteredLeaders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leaders;
    return leaders.filter((l) => (l.name || '').toLowerCase().includes(q));
  }, [leaders, search]);

  const podiumOrder = useMemo(() => {
    if (search.trim()) return [];
    const topThree = leaders.slice(0, 3);
    if (topThree.length === 3) return [topThree[1], topThree[0], topThree[2]];
    return topThree;
  }, [leaders, search]);

  const tableRows = !search.trim() && leaders.length >= 3 ? leaders.slice(3) : filteredLeaders;

  return (
    <main className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      {/* Hero Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-linear-to-r from-primary/10 via-secondary/10 to-base-100 border border-base-300 rounded-3xl p-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 badge badge-primary badge-outline badge-sm font-semibold">
            <Sparkles className="h-3 w-3" /> Season Rankings
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold flex items-center gap-2.5">
            <Trophy className="h-7 w-7 text-warning" /> Global Leaderboard
          </h1>
          <p className="text-sm text-base-content/70">
            Top opt-in learners ranked by XP earned and daily study streaks.
          </p>
        </div>

        <Link href="/dashboard/settings/profile" className="btn btn-primary btn-sm self-start sm:self-center">
          Manage Opt-In
        </Link>
      </div>

      {loading ? (
        <SkeletonCard rows={6} />
      ) : leaders.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="No opt-in learners yet"
          description="Enable leaderboard visibility in Profile Settings to appear here and compete with peers."
          action={
            <Link href="/dashboard/settings/profile" className="btn btn-primary btn-sm">
              Go to Profile Settings
            </Link>
          }
        />
      ) : (
        <>
          {/* Top 3 Podium Showcase */}
          {podiumOrder.length > 0 && (
            <section aria-label="Top 3 Learners" className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              {podiumOrder.map((leader) => {
                const isFirst = leader.rank === 1;
                const isSecond = leader.rank === 2;
                const isMe = currentUserId && leader.id === currentUserId;

                const ringStyle = isFirst
                  ? 'border-warning/60 bg-linear-to-b from-warning/15 to-base-100 md:-mt-4 shadow-md'
                  : isSecond
                    ? 'border-base-300 bg-linear-to-b from-base-200/80 to-base-100 shadow-sm'
                    : 'border-amber-700/30 bg-linear-to-b from-amber-500/10 to-base-100 shadow-sm';

                return (
                  <article
                    key={leader.id}
                    className={`rounded-2xl border p-5 text-center space-y-3 transition-transform ${ringStyle} ${
                      isFirst ? 'md:order-2' : isSecond ? 'md:order-1' : 'md:order-3'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1.5 font-bold text-sm">
                      {isFirst ? (
                        <Crown className="h-5 w-5 text-warning" />
                      ) : (
                        <Medal
                          className={`h-5 w-5 ${isSecond ? 'text-slate-400' : 'text-amber-600'}`}
                        />
                      )}
                      <span>#{leader.rank}</span>
                      {isMe && <span className="badge badge-primary badge-xs">You</span>}
                    </div>

                    <div className="flex justify-center">
                      <UserAvatar
                        name={leader.name}
                        image={leader.image}
                        size={isFirst ? 'h-20 w-20' : 'h-16 w-16'}
                        textSize={isFirst ? 'text-2xl' : 'text-xl'}
                      />
                    </div>

                    <div>
                      <h2 className="font-bold text-base truncate">{leader.name}</h2>
                      <p className="text-xs text-base-content/65">Level {leader.level}</p>
                    </div>

                    <div className="bg-base-200/70 rounded-xl p-2.5 grid grid-cols-3 gap-1 text-xs">
                      <div>
                        <p className="text-base-content/60 text-[11px]">XP</p>
                        <p className="font-bold text-primary">{leader.xp}</p>
                      </div>
                      <div>
                        <p className="text-base-content/60 text-[11px]">Streak</p>
                        <p className="font-bold inline-flex items-center gap-0.5">
                          <Flame className="h-3.5 w-3.5 text-error" /> {leader.streak}d
                        </p>
                      </div>
                      <div>
                        <p className="text-base-content/60 text-[11px]">Badges</p>
                        <p className="font-bold inline-flex items-center gap-0.5">
                          <Award className="h-3.5 w-3.5 text-secondary" /> {leader.badgeCount}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {/* Search + Ranked Table */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-bold text-lg">All Rankings</h2>
              <label className="input input-bordered input-sm flex items-center gap-2 w-full sm:w-64">
                <Search className="h-4 w-4 text-base-content/50" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search learner..."
                  className="grow"
                />
              </label>
            </div>

            {tableRows.length === 0 ? (
              <div className="bg-base-100 border border-base-300 rounded-2xl p-6 text-center text-sm text-base-content/70">
                No learners match &ldquo;{search}&rdquo;.
              </div>
            ) : (
              <div className="overflow-x-auto bg-base-100 border border-base-300 rounded-2xl shadow-sm">
                <table className="table">
                  <thead>
                    <tr className="bg-base-200/60">
                      <th className="w-16">Rank</th>
                      <th>Learner</th>
                      <th>Level</th>
                      <th>XP</th>
                      <th>Streak</th>
                      <th>Badges</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.map((l) => {
                      const isMe = currentUserId && l.id === currentUserId;
                      return (
                        <tr
                          key={l.id}
                          className={`hover ${isMe ? 'bg-primary/10 font-semibold' : ''}`}
                        >
                          <td className="font-bold text-base-content/80">#{l.rank}</td>
                          <td>
                            <div className="flex items-center gap-3">
                              <UserAvatar
                                name={l.name}
                                image={l.image}
                                size="h-9 w-9"
                                textSize="text-sm"
                              />
                              <div className="flex items-center gap-2">
                                <span>{l.name}</span>
                                {isMe && <span className="badge badge-primary badge-xs">You</span>}
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className="badge badge-ghost badge-sm">Lv {l.level}</span>
                          </td>
                          <td className="font-semibold text-primary">{l.xp} XP</td>
                          <td>
                            <span className="inline-flex items-center gap-1 text-sm">
                              <Flame className="h-4 w-4 text-error" /> {l.streak}d
                            </span>
                          </td>
                          <td>
                            <span className="inline-flex items-center gap-1 text-sm">
                              <Award className="h-4 w-4 text-secondary" /> {l.badgeCount}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
