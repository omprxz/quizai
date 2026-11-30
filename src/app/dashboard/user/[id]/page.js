'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Trophy, Flame, Sparkles } from 'lucide-react';
import { DonutPassFailChart } from '@/components/Charts';
import { SkeletonCard } from '@/components/ui';

function formatTime(s) {
  const sec = Math.max(0, Number(s) || 0);
  const m = Math.floor(sec / 60);
  const rem = sec % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

export default function PublicUserProfilePage() {
  const params = useParams();
  const id = params?.id;

  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('quizzes');

  useEffect(() => {
    if (!id) return;
    let active = true;
    fetch(`/api/user/public/${encodeURIComponent(id)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Unable to load profile');
        return data.data;
      })
      .then((d) => {
        if (active) setUserData(d);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-8">
        <SkeletonCard rows={5} />
      </main>
    );
  }

  if (error || !userData) {
    return (
      <main className="max-w-md mx-auto px-4 py-12 text-center">
        <div className="alert alert-error">{error || 'Profile not found'}</div>
      </main>
    );
  }

  const { user, quizzes, responses, stats } = userData;

  return (
    <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <section className="card bg-base-100 border border-base-300 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="w-20 h-20 rounded-full bg-primary/15 text-primary font-extrabold text-3xl flex items-center justify-center shrink-0">
            {user.name?.[0]?.toUpperCase() || 'U'}
          </div>

          <div className="flex-1 text-center sm:text-left space-y-2">
            <h1 className="text-2xl font-bold">{user.name}</h1>
            <p className="text-xs text-base-content/70">
              Joined {new Date(user.createdAt).toLocaleDateString()}
            </p>
            <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
              <span className="badge badge-primary gap-1">
                <Sparkles className="h-3 w-3" /> Level {user.level ?? 1} ({user.xp ?? 0} XP)
              </span>
              <span className="badge badge-accent gap-1">
                <Flame className="h-3 w-3" /> {user.streak ?? 0}d streak
              </span>
              <span className="badge badge-secondary gap-1">
                <Trophy className="h-3 w-3" /> {(user.badges || []).length} badges
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="text-xl font-bold">{stats.totalQuizzes}</p>
              <p className="text-xs text-base-content/70">Quizzes</p>
            </div>
            <div>
              <p className="text-xl font-bold">{stats.totalResponses}</p>
              <p className="text-xs text-base-content/70">Attempts</p>
            </div>
            <div>
              <p className="text-xl font-bold">{stats.avgScore.toFixed(0)}%</p>
              <p className="text-xs text-base-content/70">Avg Score</p>
            </div>
          </div>
        </div>
      </section>

      <div role="tablist" className="tabs tabs-boxed justify-center max-w-md mx-auto">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'quizzes'}
          onClick={() => setActiveTab('quizzes')}
          className={`tab ${activeTab === 'quizzes' ? 'tab-active' : ''}`}
        >
          Public Quizzes
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'responses'}
          onClick={() => setActiveTab('responses')}
          className={`tab ${activeTab === 'responses' ? 'tab-active' : ''}`}
        >
          Attempts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'stats'}
          onClick={() => setActiveTab('stats')}
          className={`tab ${activeTab === 'stats' ? 'tab-active' : ''}`}
        >
          Statistics
        </button>
      </div>

      <section className="card bg-base-100 border border-base-300 rounded-2xl p-6">
        {activeTab === 'quizzes' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {quizzes.length === 0 ? (
              <p className="text-sm text-base-content/70">No public quizzes created yet.</p>
            ) : (
              quizzes.map((q) => (
                <div key={q._id} className="border border-base-300 rounded-xl p-4 space-y-2">
                  <h2 className="font-bold">{q.title}</h2>
                  <p className="text-xs text-base-content/75 line-clamp-2">{q.description}</p>
                  <div className="flex items-center justify-between pt-2">
                    <span className="badge badge-outline badge-xs">{q.total_questions} Qs</span>
                    <Link href={`/dashboard/quiz/${q._id}/view`} className="btn btn-primary btn-xs">
                      Take Quiz
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'responses' && (
          <div className="overflow-x-auto">
            {responses.length === 0 ? (
              <p className="text-sm text-base-content/70">No public quiz attempts yet.</p>
            ) : (
              <table className="table w-full text-sm">
                <thead>
                  <tr>
                    <th>Quiz</th>
                    <th>Score</th>
                    <th>Time</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {responses.map((r) => (
                    <tr key={r._id}>
                      <td>
                        <Link href={`/dashboard/quiz/${r.quizid}/view`} className="link link-hover">
                          {r.title}
                        </Link>
                      </td>
                      <td>{(r.percentage ?? 0).toFixed(1)}%</td>
                      <td>{formatTime(r.timeTaken)}</td>
                      <td>{new Date(r.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === 'stats' && (
          <DonutPassFailChart passed={stats.passedResponses} failed={stats.failedResponses} />
        )}
      </section>
    </main>
  );
}
