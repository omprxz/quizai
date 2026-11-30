'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import {
  Download,
  FileText,
  QrCode,
  Copy,
  BarChart3,
  Clock,
  Users,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { DonutPassFailChart, ScoreDistributionChart } from '@/components/Charts';
import { Modal, EmptyState } from '@/components/ui';
import showToast from '@/components/showToast';

function formatTime(s) {
  const sec = Math.max(0, Number(s) || 0);
  const m = Math.floor(sec / 60);
  const rem = sec % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

export default function QuizAnalyticsAndResponsesPage() {
  const params = useParams();
  const quizid = params?.quizid;

  const [analytics, setAnalytics] = useState(null);
  const [responses, setResponses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    if (!quizid) return;
    let active = true;
    Promise.all([
      fetch(`/api/quiz/${encodeURIComponent(quizid)}/analytics`).then(async (r) => ({
        ok: r.ok,
        data: await r.json(),
      })),
      fetch(`/api/quiz/response/all?filter=quizid&id=${encodeURIComponent(quizid)}`).then(
        async (r) => ({ ok: r.ok, data: await r.json() })
      ),
    ])
      .then(([anaRes, respRes]) => {
        if (!active) return;
        if (!anaRes.ok) {
          setError(anaRes.data.message || 'Unable to load analytics');
          return;
        }
        setAnalytics(anaRes.data.analytics);
        setResponses(respRes.ok ? respRes.data.data?.responses || [] : []);
      })
      .catch(() => {
        if (active) setError('Network error loading quiz analytics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [quizid]);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/dashboard/quiz/${quizid}/view`
      : '';

  const openShareModal = async () => {
    setShareOpen(true);
    try {
      const dataUrl = await QRCode.toDataURL(shareUrl, { width: 220, margin: 2 });
      setQrDataUrl(dataUrl);
    } catch {
      setQrDataUrl('');
    }
  };

  const handleExportPdf = async () => {
    try {
      const res = await fetch(`/api/quiz/edit/${encodeURIComponent(quizid)}`);
      const data = await res.json();
      if (!res.ok || !data.quiz) {
        showToast.error('Unable to load quiz for PDF export');
        return;
      }

      const doc = new jsPDF();
      let y = 18;
      doc.setFontSize(16);
      doc.text(data.quiz.title || 'Quiz', 14, y);
      y += 8;
      doc.setFontSize(10);
      doc.text(
        `${data.quiz.total_questions} Questions • ${data.quiz.level} • ${data.quiz.language}`,
        14,
        y
      );
      y += 10;

      (data.quiz.questions || []).forEach((q, idx) => {
        if (y > 265) {
          doc.addPage();
          y = 18;
        }
        doc.setFontSize(11);
        const qLines = doc.splitTextToSize(`${idx + 1}. ${q.question_text}`, 180);
        doc.text(qLines, 14, y);
        y += qLines.length * 5.5 + 2;

        if (q.options?.length) {
          doc.setFontSize(10);
          q.options.forEach((o, oIdx) => {
            const optLines = doc.splitTextToSize(`   ${String.fromCharCode(65 + oIdx)}) ${o.text}`, 174);
            doc.text(optLines, 14, y);
            y += optLines.length * 5;
          });
        }
        y += 4;
      });

      doc.save(`${(data.quiz.title || 'quiz').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.pdf`);
      showToast.success('Quiz PDF exported!');
    } catch {
      showToast.error('Failed to generate PDF');
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <span className="loading loading-spinner loading-lg text-primary" />
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <main className="max-w-xl mx-auto px-4 py-12 text-center space-y-4">
        <div className="alert alert-error">{error || 'Analytics unavailable'}</div>
        <Link href="/dashboard" className="btn btn-outline btn-sm">
          Back to Dashboard
        </Link>
      </main>
    );
  }

  const passedCount = responses.filter((r) =>
    r.passing_score !== null ? r.percentage >= r.passing_score : r.percentage >= 50
  ).length;
  const failedCount = responses.length - passedCount;

  return (
    <main className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{analytics.title} — Analytics</h1>
          <p className="text-sm text-base-content/70">
            Performance insights, hardest questions, sharing &amp; exports
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={openShareModal} className="btn btn-outline btn-sm gap-1.5">
            <QrCode className="h-4 w-4" /> Share / QR / Embed
          </button>
          <a
            href={`/api/quiz/${encodeURIComponent(quizid)}/export?format=csv`}
            className="btn btn-outline btn-sm gap-1.5"
          >
            <Download className="h-4 w-4" /> Export CSV
          </a>
          <button type="button" onClick={handleExportPdf} className="btn btn-primary btn-sm gap-1.5">
            <FileText className="h-4 w-4" /> Export PDF
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card bg-base-100 border border-base-300 rounded-2xl p-4">
          <span className="text-xs text-base-content/70 flex items-center gap-1">
            <Users className="h-4 w-4 text-primary" /> Attempts
          </span>
          <p className="text-2xl font-extrabold mt-1">{analytics.totalAttempts}</p>
        </div>
        <div className="card bg-base-100 border border-base-300 rounded-2xl p-4">
          <span className="text-xs text-base-content/70 flex items-center gap-1">
            <BarChart3 className="h-4 w-4 text-secondary" /> Avg Score
          </span>
          <p className="text-2xl font-extrabold mt-1">{analytics.avgScore}%</p>
        </div>
        <div className="card bg-base-100 border border-base-300 rounded-2xl p-4">
          <span className="text-xs text-base-content/70 flex items-center gap-1">
            <CheckCircle2 className="h-4 w-4 text-success" /> Pass Rate
          </span>
          <p className="text-2xl font-extrabold mt-1">{analytics.passRate}%</p>
        </div>
        <div className="card bg-base-100 border border-base-300 rounded-2xl p-4">
          <span className="text-xs text-base-content/70 flex items-center gap-1">
            <Clock className="h-4 w-4 text-accent" /> Avg Time
          </span>
          <p className="text-2xl font-extrabold mt-1">{formatTime(analytics.avgTimeTaken)}</p>
        </div>
      </div>

      {responses.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No attempts yet"
          description="Share the quiz link or launch a Live Quiz Room to collect responses."
          action={
            <button type="button" onClick={openShareModal} className="btn btn-primary btn-sm">
              Share Quiz
            </button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-4">
              <h2 className="font-bold text-lg">Pass / Fail Ratio</h2>
              <DonutPassFailChart passed={passedCount} failed={failedCount} />
            </div>

            <div className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-4">
              <h2 className="font-bold text-lg">Score Distribution</h2>
              <ScoreDistributionChart buckets={analytics.scoreDistribution} />
            </div>
          </div>

          {analytics.hardestQuestions?.length > 0 && (
            <section className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-3">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-warning" /> Hardest Questions
              </h2>
              <div className="space-y-2">
                {analytics.hardestQuestions.map((hq) => (
                  <div
                    key={hq.questionId}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-base-200 text-sm"
                  >
                    <span className="font-medium flex-1 min-w-[200px]">{hq.questionText}</span>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="badge badge-warning badge-sm">{hq.accuracyRate}% accuracy</span>
                      {hq.avgTimeSec !== null && <span>Avg {hq.avgTimeSec}s</span>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="card bg-base-100 border border-base-300 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="table w-full text-sm">
                <thead>
                  <tr>
                    <th>Participant</th>
                    <th>Result</th>
                    <th>Score</th>
                    <th>Time</th>
                    <th>Submitted</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {responses.map((r) => {
                    const passed =
                      r.passing_score !== null ? r.percentage >= r.passing_score : r.percentage >= 50;
                    return (
                      <tr key={r._id}>
                        <td className="font-medium">{r.username || 'Anonymous'}</td>
                        <td>
                          <span className={`badge badge-sm ${passed ? 'badge-success' : 'badge-error'}`}>
                            {passed ? 'Passed' : 'Failed'}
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
                            Inspect &rarr;
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <Modal open={shareOpen} onClose={() => setShareOpen(false)} title="Share & Embed Quiz">
        <div className="space-y-4">
          {qrDataUrl && (
            <div className="flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt="Quiz QR code" className="rounded-xl border border-base-300" />
            </div>
          )}
          <div className="space-y-1">
            <label className="text-xs font-semibold">Direct Link</label>
            <div className="flex gap-2">
              <input type="text" readOnly value={shareUrl} className="input input-bordered input-sm flex-1 text-xs" />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(shareUrl);
                  showToast.success('Copied link!');
                }}
                className="btn btn-primary btn-sm"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold">Embed HTML</label>
            <textarea
              readOnly
              rows={2}
              value={`<iframe src="${shareUrl}" width="100%" height="640" style="border:0;border-radius:12px;"></iframe>`}
              className="textarea textarea-bordered w-full font-mono text-xs"
            />
          </div>
        </div>
      </Modal>
    </main>
  );
}
