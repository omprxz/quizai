'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { Search, X, ArrowRight, Clock } from 'lucide-react';

function SearchOverlayDialog({ onClose }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const searchInputRef = useRef(null);

  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  const performSearch = useCallback(async (term, nextPage = 1, append = false) => {
    try {
      setLoading(true);
      setError('');
      const res = await fetch(
        `/api/quiz/search?term=${encodeURIComponent(term)}&page=${nextPage}&limit=12`
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.message || 'Search failed');
        return;
      }
      setResults((prev) => (append ? [...prev, ...data.quizzes] : data.quizzes));
      setHasMore(Boolean(data.hasMore));
      setTotal(data.total || 0);
      setPage(nextPage);
    } catch {
      setError('Network error while searching');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleInputChange = (e) => {
    const val = e.target.value;
    setSearchTerm(val);
    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setHasMore(false);
      setTotal(0);
      setError(trimmed.length > 0 ? 'Enter at least 2 characters' : '');
    }
  };

  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (trimmed.length < 2) return;

    const timer = setTimeout(() => {
      performSearch(trimmed, 1, false);
    }, 350);

    return () => clearTimeout(timer);
  }, [searchTerm, performSearch]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center p-4 pt-12"
      role="dialog"
      aria-modal="true"
      aria-label="Search public quizzes"
    >
      <div className="bg-base-100 border border-base-300 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 p-4 border-b border-base-300">
          <Search className="h-5 w-5 text-base-content/50 shrink-0" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchTerm}
            onChange={handleInputChange}
            placeholder="Search public quizzes by title, category, or language..."
            aria-label="Search public quizzes"
            className="input input-ghost w-full focus:outline-none"
          />
          {loading && <span className="loading loading-spinner loading-sm text-primary" />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="btn btn-ghost btn-sm btn-circle"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          {error && <p className="text-sm text-error">{error}</p>}

          {!error && searchTerm.trim().length >= 2 && !loading && results.length === 0 && (
            <div className="text-center py-10 text-base-content/70">
              <p className="font-semibold">No public quizzes matched &ldquo;{searchTerm}&rdquo;</p>
              <p className="text-sm mt-1">Try another topic or keyword.</p>
            </div>
          )}

          {results.length > 0 && (
            <p className="text-xs text-base-content/60">
              Showing {results.length} of {total} quiz{total === 1 ? '' : 'zes'}
            </p>
          )}

          {results.map((quiz) => (
            <div
              key={quiz._id}
              className="card bg-base-200 border border-base-300 rounded-xl p-4 flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold text-base">{quiz.title}</h3>
                <span className="badge badge-primary badge-sm shrink-0">{quiz.level}</span>
              </div>
              <p className="text-xs text-base-content/75 line-clamp-2">{quiz.description}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-1.5 text-xs text-base-content/70">
                  <span className="badge badge-outline badge-xs">{quiz.total_questions} Qs</span>
                  {quiz.category && <span className="badge badge-outline badge-xs">{quiz.category}</span>}
                  <span className="badge badge-outline badge-xs">{quiz.language}</span>
                  {quiz.duration && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {Math.round(quiz.duration / 60)}m
                    </span>
                  )}
                </div>
                <Link
                  href={`/dashboard/quiz/${quiz._id}/view`}
                  onClick={onClose}
                  className="btn btn-primary btn-xs gap-1"
                >
                  Take Quiz <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => performSearch(searchTerm.trim(), page + 1, true)}
                disabled={loading}
                className="btn btn-outline btn-sm"
              >
                {loading ? 'Loading...' : 'Load more'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SearchOverlay({ isOpen, onClose }) {
  if (!isOpen) return null;
  return <SearchOverlayDialog onClose={onClose} />;
}
