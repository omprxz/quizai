'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Flame, Sparkles, Layers, Trophy, BookOpen } from 'lucide-react';
import { CreateQuizButton, QuizButton } from '@/components/quizButton';
import { EmptyState, SkeletonCard } from '@/components/ui';
import showToast from '@/components/showToast';

export default function DashboardPage() {
  const [quizList, setQuizList] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDashboard = useCallback(async () => {
    try {
      const [quizRes, profRes] = await Promise.all([
        fetch('/api/quiz/all'),
        fetch('/api/gamification/profile'),
      ]);
      const quizData = await quizRes.json();
      if (!quizRes.ok) {
        setError(quizData.message || 'Unable to load quizzes');
      } else {
        setError('');
        setQuizList(quizData.quizzes || []);
      }

      if (profRes.ok) {
        const profData = await profRes.json();
        setProfile(profData.profile || null);
      }
    } catch {
      setError('Network error while loading your dashboard');
      showToast.error('Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetch('/api/quiz/all'), fetch('/api/gamification/profile')])
      .then(async ([qRes, pRes]) => {
        const qData = await qRes.json();
        const pData = pRes.ok ? await pRes.json() : null;
        if (!active) return;
        if (!qRes.ok) {
          setError(qData.message || 'Unable to load quizzes');
        } else {
          setError('');
          setQuizList(qData.quizzes || []);
        }
        if (pData) setProfile(pData.profile || null);
      })
      .catch(() => {
        if (active) setError('Network error while loading your dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Gamification & Actions Banner */}
      <section className="flex flex-col lg:flex-row gap-4 items-stretch justify-between">
        <CreateQuizButton />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
          <div className="card bg-base-100 border border-base-300 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-base-content/70">
              <span>Level</span>
              <Sparkles className="h-4 w-4 text-primary" />
            </div>
            <p className="text-2xl font-extrabold mt-1">{profile?.level ?? 1}</p>
            <p className="text-xs text-base-content/60">{profile?.xp ?? 0} XP total</p>
          </div>

          <div className="card bg-base-100 border border-base-300 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-base-content/70">
              <span>Streak</span>
              <Flame className="h-4 w-4 text-accent" />
            </div>
            <p className="text-2xl font-extrabold mt-1">{profile?.streak ?? 0}d</p>
            <p className="text-xs text-base-content/60">Best: {profile?.longestStreak ?? 0}d</p>
          </div>

          <Link
            href="/dashboard/flashcards"
            className="card bg-base-100 border border-base-300 hover:border-secondary rounded-2xl p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-base-content/70">
              <span>Due Cards</span>
              <Layers className="h-4 w-4 text-secondary" />
            </div>
            <p className="text-2xl font-extrabold mt-1">{profile?.dueFlashcardsCount ?? 0}</p>
            <p className="text-xs text-secondary font-medium">Review due &rarr;</p>
          </Link>

          <Link
            href="/leaderboard"
            className="card bg-base-100 border border-base-300 hover:border-primary rounded-2xl p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-base-content/70">
              <span>Badges</span>
              <Trophy className="h-4 w-4 text-primary" />
            </div>
            <p className="text-2xl font-extrabold mt-1">{profile?.badges?.length ?? 0}</p>
            <p className="text-xs text-primary font-medium">Leaderboard &rarr;</p>
          </Link>
        </div>
      </section>

      {/* Quizzes Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Your Quizzes</h1>
          <div className="flex gap-2">
            <Link href="/dashboard/quiz/myresponses" className="btn btn-ghost btn-sm">
              My Attempts
            </Link>
            <Link href="/room" className="btn btn-outline btn-sm">
              Join Live Room
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : error ? (
          <div className="alert alert-error rounded-2xl" role="alert">
            <span>{error}</span>
          </div>
        ) : quizList.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No quizzes yet"
            description="Create your first AI-powered quiz from any topic, PDF, or study image."
            action={
              <Link href="/dashboard/quiz/create" className="btn btn-primary btn-sm">
                Create your first quiz
              </Link>
            }
          />
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {quizList.map((quiz) => (
              <QuizButton
                key={quiz._id}
                id={quiz._id}
                title={quiz.title}
                visibility={quiz.visibility}
                total_questions={quiz.total_questions}
                response_count={quiz.response_count}
                createdAt={new Date(quiz.createdAt).toLocaleDateString('en-US', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
                fetchQuizList={fetchDashboard}
              />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
