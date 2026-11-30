'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Layers, RotateCw, CheckCircle2 } from 'lucide-react';
import { EmptyState, SkeletonCard } from '@/components/ui';
import showToast from '@/components/showToast';

export default function FlashcardsPage() {
  const [cards, setCards] = useState([]);
  const [counts, setCounts] = useState({ due: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [flipped, setFlipped] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/flashcards?due=true')
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok) {
          setCards(data.cards || []);
          setCounts({ due: data.dueCount || 0, total: data.totalCount || 0 });
        }
      })
      .catch(() => {
        if (active) showToast.error('Unable to load flashcards');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentCard = cards[0] || null;

  const handleRate = async (quality) => {
    if (!currentCard || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/flashcards/${encodeURIComponent(currentCard._id)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quality }),
      });
      if (!res.ok) {
        showToast.error('Failed to save review');
        return;
      }
      setFlipped(false);
      setCards((prev) => prev.slice(1));
      setCounts((prev) => ({ ...prev, due: Math.max(0, prev.due - 1) }));
      showToast.success('+5 XP earned!');
    } catch {
      showToast.error('Network error saving review');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-2xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Layers className="h-6 w-6 text-secondary" /> Review Due Flashcards
          </h1>
          <p className="text-sm text-base-content/70">
            SM-2 spaced repetition automatically generated from your missed quiz questions
          </p>
        </div>

        <div className="flex gap-2 text-xs">
          <span className="badge badge-secondary">{counts.due} due today</span>
          <span className="badge badge-outline">{counts.total} total cards</span>
        </div>
      </div>

      {loading ? (
        <SkeletonCard rows={4} />
      ) : !currentCard ? (
        <EmptyState
          icon={CheckCircle2}
          title={counts.total > 0 ? 'All caught up for today!' : 'No flashcards yet'}
          description={
            counts.total > 0
              ? 'Great consistency! Your next scheduled reviews will appear here when due.'
              : 'Whenever you miss or skip a quiz question while signed in, a flashcard is added here automatically.'
          }
          action={
            <Link href="/dashboard" className="btn btn-primary btn-sm">
              Back to Dashboard
            </Link>
          }
        />
      ) : (
        <div className="card bg-base-100 border border-base-300 rounded-2xl p-6 shadow-md space-y-6">
          <div className="flex items-center justify-between text-xs text-base-content/60">
            <span className="badge badge-outline badge-sm">{currentCard.topic || 'General'}</span>
            <span>
              Interval: {currentCard.intervalDays}d &bull; Ease: {currentCard.easeFactor}
            </span>
          </div>

          <div
            onClick={() => setFlipped((f) => !f)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                setFlipped((f) => !f);
              }
            }}
            className="min-h-[200px] rounded-2xl bg-base-200 border border-base-300 p-6 flex flex-col items-center justify-center text-center cursor-pointer select-none space-y-3"
          >
            <span className="text-[11px] uppercase tracking-wider font-semibold text-primary">
              {flipped ? 'Answer & Explanation' : 'Question Prompt'}
            </span>
            <p className="text-lg font-semibold whitespace-pre-line">
              {flipped ? currentCard.back : currentCard.front}
            </p>
            <span className="text-xs text-base-content/60 inline-flex items-center gap-1 pt-2">
              <RotateCw className="h-3.5 w-3.5" /> Click or press Space to flip
            </span>
          </div>

          {flipped ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRate(0)}
                className="btn btn-error btn-sm"
              >
                Again (1d)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRate(3)}
                className="btn btn-warning btn-sm"
              >
                Hard
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRate(4)}
                className="btn btn-primary btn-sm"
              >
                Good
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRate(5)}
                className="btn btn-success btn-sm"
              >
                Easy
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setFlipped(true)}
              className="btn btn-primary w-full"
            >
              Show Answer
            </button>
          )}
        </div>
      )}
    </main>
  );
}
