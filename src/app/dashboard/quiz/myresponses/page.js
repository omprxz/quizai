'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ClipboardList } from 'lucide-react';
import { DonutPassFailChart } from '@/components/Charts';
import { EmptyState, SkeletonCard } from '@/components/ui';

function formatTime(s) {
  const sec = Math.max(0, Number(s) || 0);
  const m = Math.floor(sec / 60);
  const rem = sec % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

export default function MyResponsesPage() {
  const [responses, setResponses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/quiz/response/all?filter=user')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Unable to load responses');
        return data.data?.responses || [];
      })
      .then((list) => {
        if (active) setResponses(list);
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
  }, []);

  const passed = responses.filter((r) =>
    r.passing_score !== null ? r.percentage >= r.passing_score : r.percentage >= 50
  ).length;
  const failed = responses.length - passed;

  return (
    <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <h1 className="text-2xl font-bold">My Quiz Attempts</h1>

      {loading ? (
        <SkeletonCard rows={4} />
      ) : error ? (
        <div className="alert alert-error">{error}</div>
      ) : responses.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No quiz attempts yet"
          description="Take any public or personal quiz to see your score history and Study Coach feedback."
          action={
            <Link href="/dashboard" className="btn btn-primary btn-sm">
              Explore Quizzes
            </Link>
          }
        />
      ) : (
        <>
          <div className="card bg-base-100 border border-base-300 rounded-2xl p-6">
            <DonutPassFailChart passed={passed} failed={failed} />
          </div>

          <div className="card bg-base-100 border border-base-300 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="table w-full text-sm">
                <thead>
                  <tr>
                    <th>Quiz</th>
                    <th>Result</th>
                    <th>Score</th>
                    <th>Time</th>
                    <th>Date</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {responses.map((r) => {
                    const isPass =
                      r.passing_score !== null ? r.percentage >= r.passing_score : r.percentage >= 50;
                    return (
                      <tr key={r._id}>
                        <td className="font-medium">
                          <Link href={`/dashboard/quiz/${r.quizid}/view`} className="hover:text-primary">
                            {r.title || 'Quiz'}
                          </Link>
                        </td>
                        <td>
                          <span className={`badge badge-sm ${isPass ? 'badge-success' : 'badge-error'}`}>
                            {isPass ? 'Passed' : 'Failed'}
                          </span>
                        </td>
                        <td>{(r.percentage ?? 0).toFixed(1)}%</td>
                        <td>{formatTime(r.timeTaken)}</td>
                        <td>{new Date(r.createdAt).toLocaleDateString()}</td>
                        <td>
                          <Link
                            href={`/dashboard/quiz/response/${r._id}`}
                            className="link link-primary text-xs font-semibold"
                          >
                            View &amp; Coach &rarr;
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
