'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Layers,
  RotateCw,
  CheckCircle2,
  History,
  BookOpen,
  Search,
  Sparkles,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Award,
  ArrowLeft,
} from 'lucide-react';
import { EmptyState, SkeletonCard } from '@/components/ui';
import showToast from '@/components/showToast';

export default function FlashcardsPage() {
  const [dueCards, setDueCards] = useState([]);
  const [decks, setDecks] = useState([]);
  const [counts, setCounts] = useState({ due: 0, total: 0 });
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState('review'); // 'review' | 'history'
  const [selectedDeckId, setSelectedDeckId] = useState(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDeckId, setExpandedDeckId] = useState(null);

  useEffect(() => {
    let active = true;
    fetch('/api/flashcards?due=true&includeHistory=true')
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok) {
          setDueCards(data.cards || []);
          setDecks(data.decks || []);
          setCounts({ due: data.dueCount || 0, total: data.totalCount || 0 });
        } else {
          showToast.error(data.error || 'Unable to load flashcards');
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

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === selectedDeckId) || null,
    [decks, selectedDeckId]
  );

  const studyCards = activeDeck ? activeDeck.cards : dueCards;
  const safeIndex = activeDeck ? Math.min(cardIndex, Math.max(0, studyCards.length - 1)) : 0;
  const currentCard = studyCards[safeIndex] || null;

  const masteredTotal = useMemo(
    () => decks.reduce((sum, d) => sum + (d.masteredCards || 0), 0),
    [decks]
  );

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.topic.toLowerCase().includes(q) ||
        d.cards.some(
          (c) => c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q)
        )
    );
  }, [decks, searchQuery]);

  const handleRate = useCallback(
    async (quality) => {
      if (!currentCard || submitting) return;
      setSubmitting(true);
      try {
        const res = await fetch(
          `/api/flashcards/${encodeURIComponent(currentCard._id)}/review`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ quality }),
          }
        );
        if (!res.ok) {
          showToast.error('Failed to save review');
          return;
        }
        setFlipped(false);

        if (activeDeck) {
          // Advance within historical set
          if (safeIndex + 1 < studyCards.length) {
            setCardIndex((i) => i + 1);
          } else {
            showToast.success('Completed full set review!');
            setCardIndex(0);
          }
        } else {
          setDueCards((prev) => prev.slice(1));
          setCounts((prev) => ({ ...prev, due: Math.max(0, prev.due - 1) }));
        }
        showToast.success('+5 XP earned!');
      } catch {
        showToast.error('Network error saving review');
      } finally {
        setSubmitting(false);
      }
    },
    [currentCard, submitting, activeDeck, safeIndex, studyCards.length]
  );

  // Keyboard shortcuts for review mode: Space = flip, 1-4 = rate
  useEffect(() => {
    if (activeTab !== 'review' || !currentCard) return;
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped) {
        if (e.key === '1') handleRate(0);
        else if (e.key === '2') handleRate(3);
        else if (e.key === '3') handleRate(4);
        else if (e.key === '4') handleRate(5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, currentCard, flipped, handleRate]);

  const openDeckInStudyMode = (deckId) => {
    setSelectedDeckId(deckId);
    setCardIndex(0);
    setFlipped(false);
    setActiveTab('review');
  };

  const exitDeckStudyMode = () => {
    setSelectedDeckId(null);
    setCardIndex(0);
    setFlipped(false);
  };

  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      {/* Header & KPI Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-secondary/15 text-secondary">
              <Layers className="h-6 w-6" />
            </span>
            Smart Flashcards
          </h1>
          <p className="text-sm text-base-content/70 mt-1">
            Spaced-repetition decks automatically built from your quizzes &amp; missed questions.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="join bg-base-200 p-1 rounded-xl border border-base-300 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('review')}
            className={`btn btn-sm join-item gap-1.5 border-0 ${
              activeTab === 'review' ? 'btn-primary shadow-xs' : 'btn-ghost'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Study
            {counts.due > 0 && (
              <span className="badge badge-xs badge-secondary">{counts.due}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`btn btn-sm join-item gap-1.5 border-0 ${
              activeTab === 'history' ? 'btn-primary shadow-xs' : 'btn-ghost'
            }`}
          >
            <History className="h-4 w-4" />
            History &amp; Sets
            <span className="badge badge-xs badge-ghost">{decks.length}</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-base-100 border border-base-300 rounded-2xl p-4 shadow-xs">
          <p className="text-xs text-base-content/60 font-medium">Due Today</p>
          <p className="text-2xl font-bold text-secondary mt-0.5">{counts.due}</p>
        </div>
        <div className="bg-base-100 border border-base-300 rounded-2xl p-4 shadow-xs">
          <p className="text-xs text-base-content/60 font-medium">Total Cards</p>
          <p className="text-2xl font-bold mt-0.5">{counts.total}</p>
        </div>
        <div className="bg-base-100 border border-base-300 rounded-2xl p-4 shadow-xs">
          <p className="text-xs text-base-content/60 font-medium">Study Sets</p>
          <p className="text-2xl font-bold text-primary mt-0.5">{decks.length}</p>
        </div>
        <div className="bg-base-100 border border-base-300 rounded-2xl p-4 shadow-xs">
          <p className="text-xs text-base-content/60 font-medium">Mastered (3+)</p>
          <p className="text-2xl font-bold text-success mt-0.5">{masteredTotal}</p>
        </div>
      </div>

      {loading ? (
        <SkeletonCard rows={5} />
      ) : activeTab === 'review' ? (
        <section className="space-y-4">
          {activeDeck && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-primary/10 border border-primary/25 rounded-xl px-4 py-2.5 text-sm">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>
                  Studying set: <strong>{activeDeck.title}</strong> ({safeIndex + 1} /{' '}
                  {studyCards.length})
                </span>
              </div>
              <button
                type="button"
                onClick={exitDeckStudyMode}
                className="btn btn-ghost btn-xs gap-1"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Due Queue
              </button>
            </div>
          )}

          {!currentCard ? (
            <EmptyState
              icon={CheckCircle2}
              title={counts.total > 0 ? 'All caught up for today!' : 'No flashcards yet'}
              description={
                counts.total > 0
                  ? 'Great consistency! You can revisit any past set anytime from the History & Sets tab.'
                  : 'Whenever you miss or skip a quiz question while signed in, a flashcard is added here automatically.'
              }
              action={
                <div className="flex flex-wrap gap-2 justify-center">
                  {decks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('history')}
                      className="btn btn-primary btn-sm gap-1.5"
                    >
                      <History className="h-4 w-4" /> Browse History &amp; Sets
                    </button>
                  )}
                  <Link href="/dashboard" className="btn btn-outline btn-sm">
                    Back to Dashboard
                  </Link>
                </div>
              }
            />
          ) : (
            <div className="card bg-base-100 border border-base-300 rounded-2xl p-5 sm:p-7 shadow-md space-y-5">
              {/* Top Card Meta */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-base-content/65">
                <div className="flex items-center gap-2">
                  <span className="badge badge-primary badge-outline badge-sm">
                    {currentCard.topic || 'General'}
                  </span>
                  <span>
                    Reps: {currentCard.repetitions || 0} &bull; Interval:{' '}
                    {currentCard.intervalDays || 0}d
                  </span>
                </div>
                <span>Ease: {(currentCard.easeFactor || 2.5).toFixed(2)}</span>
              </div>

              {/* Flip Card Surface */}
              <div
                onClick={() => setFlipped((f) => !f)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setFlipped((f) => !f);
                  }
                }}
                className={`min-h-[240px] rounded-2xl border-2 p-6 sm:p-8 flex flex-col items-center justify-center text-center cursor-pointer select-none transition-all space-y-4 ${
                  flipped
                    ? 'bg-primary/5 border-primary/40 shadow-inner'
                    : 'bg-linear-to-br from-base-200 to-base-100 border-base-300 hover:border-primary/40'
                }`}
              >
                <span
                  className={`badge badge-sm uppercase tracking-wider font-semibold ${
                    flipped ? 'badge-primary' : 'badge-ghost'
                  }`}
                >
                  {flipped ? 'Answer & Explanation' : 'Question Prompt'}
                </span>

                <p className="text-lg sm:text-xl font-semibold whitespace-pre-line leading-relaxed max-w-2xl">
                  {flipped ? currentCard.back : currentCard.front}
                </p>

                <span className="text-xs text-base-content/55 inline-flex items-center gap-1.5 pt-2">
                  <RotateCw className="h-3.5 w-3.5" /> Click card or press Space to flip
                </span>
              </div>

              {/* Navigation & Rating Controls */}
              {flipped ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRate(0)}
                      className="btn btn-error btn-outline btn-sm h-auto py-2.5 flex-col gap-0.5"
                    >
                      <span className="font-bold">1 &bull; Again</span>
                      <span className="text-[11px] opacity-75">Reset (1d)</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRate(3)}
                      className="btn btn-warning btn-outline btn-sm h-auto py-2.5 flex-col gap-0.5"
                    >
                      <span className="font-bold">2 &bull; Hard</span>
                      <span className="text-[11px] opacity-75">Short interval</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRate(4)}
                      className="btn btn-primary btn-sm h-auto py-2.5 flex-col gap-0.5"
                    >
                      <span className="font-bold">3 &bull; Good</span>
                      <span className="text-[11px] opacity-85">Normal SM-2</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRate(5)}
                      className="btn btn-success btn-sm h-auto py-2.5 flex-col gap-0.5"
                    >
                      <span className="font-bold">4 &bull; Easy</span>
                      <span className="text-[11px] opacity-85">Boost interval</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setFlipped(true)}
                  className="btn btn-primary w-full"
                >
                  Reveal Answer
                </button>
              )}

              {activeDeck && studyCards.length > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-base-300">
                  <button
                    type="button"
                    disabled={safeIndex === 0}
                    onClick={() => {
                      setFlipped(false);
                      setCardIndex((i) => Math.max(0, i - 1));
                    }}
                    className="btn btn-ghost btn-xs gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" /> Previous
                  </button>
                  <span className="text-xs text-base-content/60">
                    Card {safeIndex + 1} of {studyCards.length}
                  </span>
                  <button
                    type="button"
                    disabled={safeIndex + 1 >= studyCards.length}
                    onClick={() => {
                      setFlipped(false);
                      setCardIndex((i) => Math.min(studyCards.length - 1, i + 1));
                    }}
                    className="btn btn-ghost btn-xs gap-1"
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      ) : (
        /* History & Sets Tab */
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="input input-bordered flex items-center gap-2 w-full sm:max-w-sm">
              <Search className="h-4 w-4 text-base-content/50" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search sets, topics, or cards..."
                className="grow text-sm"
              />
            </label>
            <span className="text-xs text-base-content/65">
              Showing {filteredDecks.length} of {decks.length} flashcard sets
            </span>
          </div>

          {filteredDecks.length === 0 ? (
            <EmptyState
              icon={History}
              title="No matching flashcard sets"
              description={
                decks.length === 0
                  ? 'Take a quiz and any missed questions will be saved as flashcard sets here.'
                  : 'Try adjusting your search query.'
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredDecks.map((deck) => {
                const isExpanded = expandedDeckId === deck.id;
                const progressPct = deck.totalCards
                  ? Math.round((deck.masteredCards / deck.totalCards) * 100)
                  : 0;

                return (
                  <article
                    key={deck.id}
                    className="card bg-base-100 border border-base-300 rounded-2xl p-5 shadow-xs space-y-4 flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="badge badge-primary badge-outline badge-xs mb-1.5">
                            {deck.topic}
                          </span>
                          <h2 className="font-bold text-base leading-snug">{deck.title}</h2>
                        </div>
                        {deck.dueCards > 0 && (
                          <span className="badge badge-secondary badge-sm shrink-0">
                            {deck.dueCards} due
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-base-content/70">
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3.5 w-3.5" /> {deck.totalCards} cards
                        </span>
                        <span className="inline-flex items-center gap-1 text-success">
                          <Award className="h-3.5 w-3.5" /> {deck.masteredCards} mastered
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />{' '}
                          {new Date(deck.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-base-content/60">
                          <span>Mastery</span>
                          <span>{progressPct}%</span>
                        </div>
                        <progress
                          className="progress progress-success w-full h-1.5"
                          value={progressPct}
                          max={100}
                        />
                      </div>

                      {isExpanded && (
                        <div className="border-t border-base-300 pt-3 space-y-2 max-h-60 overflow-y-auto pr-1">
                          {deck.cards.map((c, idx) => (
                            <div
                              key={c._id}
                              className="bg-base-200/70 rounded-xl p-2.5 text-xs space-y-1"
                            >
                              <p className="font-semibold">
                                {idx + 1}. {c.front}
                              </p>
                              <p className="text-base-content/75">{c.back}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-base-300">
                      <button
                        type="button"
                        onClick={() => setExpandedDeckId(isExpanded ? null : deck.id)}
                        className="btn btn-ghost btn-xs"
                      >
                        {isExpanded ? 'Hide Cards' : 'Preview Cards'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openDeckInStudyMode(deck.id)}
                        className="btn btn-primary btn-sm gap-1.5"
                      >
                        <BookOpen className="h-3.5 w-3.5" /> Study Set
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
