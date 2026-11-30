'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import QRCode from 'qrcode';
import { Radio, Play, SkipForward, Eye, Users, Trophy, Clock, CheckCircle2 } from 'lucide-react';
import showToast from '@/components/showToast';

export default function LiveRoomPage() {
  const params = useParams();
  const code = String(params?.code || '').toUpperCase();

  const [room, setRoom] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [nickname, setNickname] = useState('');
  const [playerId, setPlayerId] = useState(() =>
    typeof window !== 'undefined' ? sessionStorage.getItem(`quizai_room_${code}_player`) || '' : ''
  );
  const [joining, setJoining] = useState(false);

  const [selectedOptions, setSelectedOptions] = useState([]);
  const [subjectiveText, setSubjectiveText] = useState('');
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [qrUrl, setQrUrl] = useState('');

  const lastQuestionIdxRef = useRef(-1);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const joinUrl = `${window.location.origin}/room/${code}`;
    QRCode.toDataURL(joinUrl, { width: 160, margin: 1 })
      .then(setQrUrl)
      .catch(() => {});
  }, [code]);

  const fetchSnapshot = useCallback(async () => {
    try {
      const qs = playerId ? `?playerId=${encodeURIComponent(playerId)}` : '';
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}${qs}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Room not found');
        return;
      }
      setRoom(data.room);
      setError('');
    } catch {
      // Keep polling gracefully
    } finally {
      setLoading(false);
    }
  }, [code, playerId]);

  useEffect(() => {
    const initTimer = setTimeout(() => {
      void fetchSnapshot();
    }, 0);

    // SSE stream with automatic short-polling fallback
    const qs = playerId ? `?playerId=${encodeURIComponent(playerId)}` : '';
    let es = null;
    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`/api/rooms/${encodeURIComponent(code)}/events${qs}`);
      es.onmessage = (event) => {
        try {
          const snapshot = JSON.parse(event.data);
          setRoom(snapshot);
          setLoading(false);
        } catch {}
      };
    }

    const pollTimer = setInterval(fetchSnapshot, 2500);
    return () => {
      clearTimeout(initTimer);
      es?.close();
      clearInterval(pollTimer);
    };
  }, [code, playerId, fetchSnapshot]);

  useEffect(() => {
    if (!room) return;
    if (room.currentQuestionIndex !== lastQuestionIdxRef.current) {
      lastQuestionIdxRef.current = room.currentQuestionIndex;
      setSelectedOptions([]);
      setSubjectiveText('');
    }
  }, [room]);

  const handleJoin = async (e) => {
    e.preventDefault();
    if (!nickname.trim()) return;
    setJoining(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: nickname.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to join room');
        return;
      }
      setPlayerId(data.playerId);
      sessionStorage.setItem(`quizai_room_${code}_player`, data.playerId);
      showToast.success(`Joined as ${data.nickname}!`);
      fetchSnapshot();
    } catch {
      showToast.error('Network error joining room');
    } finally {
      setJoining(false);
    }
  };

  const handleHostAction = async (action) => {
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Action failed');
        return;
      }
      setRoom(data.room);
    } catch {
      showToast.error('Network error updating room');
    }
  };

  const handleSubmitAnswer = async (overrideSelected = null) => {
    if (!room?.currentQuestion || !playerId || submittingAnswer) return;
    const payloadSelected =
      overrideSelected ||
      (room.currentQuestion.question_type === 'subjective'
        ? [subjectiveText.trim()]
        : selectedOptions);

    if (!payloadSelected.length || !String(payloadSelected[0]).trim()) {
      showToast.error('Select or enter an answer first');
      return;
    }

    setSubmittingAnswer(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId,
          questionIndex: room.currentQuestionIndex,
          selected: payloadSelected,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Could not submit answer');
        return;
      }
      if (data.isCorrect) {
        showToast.success(`Correct! +${data.pointsAwarded} pts`);
      } else {
        showToast('Answer locked in!', { icon: '⏳' });
      }
      fetchSnapshot();
    } catch {
      showToast.error('Network error submitting answer');
    } finally {
      setSubmittingAnswer(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg text-secondary" />
      </div>
    );
  }

  if (error || !room) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center px-4 gap-4 text-center">
        <div className="alert alert-error max-w-md">{error || 'Room unavailable'}</div>
        <Link href="/room" className="btn btn-outline btn-sm">
          Try Another Code
        </Link>
      </main>
    );
  }

  const isHost = room.isHost;
  const needsNickname = !isHost && !room.myPlayer;

  return (
    <main className="min-h-screen bg-base-200 px-4 py-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Bar */}
        <header className="card bg-base-100 border border-base-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="p-2 rounded-xl bg-secondary/15 text-secondary">
              <Radio className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-bold text-lg">{room.quizTitle}</h1>
              <p className="text-xs text-base-content/70">
                Room Code: <strong className="font-mono text-primary">{room.code}</strong> &bull;{' '}
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {room.playerCount} players
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {room.status === 'question' && (
              <span className="badge badge-accent badge-lg font-mono gap-1">
                <Clock className="h-4 w-4" /> {room.remainingSec}s
              </span>
            )}
            <span className="badge badge-outline capitalize">{room.status}</span>
          </div>
        </header>

        {/* Guest Join Screen */}
        {needsNickname && (
          <section className="card bg-base-100 border border-base-300 rounded-2xl p-6 max-w-md mx-auto space-y-4">
            <h2 className="text-xl font-bold text-center">Enter Nickname to Join</h2>
            <form onSubmit={handleJoin} className="space-y-3">
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Your nickname"
                aria-label="Player nickname"
                maxLength={32}
                className="input input-bordered w-full"
                required
              />
              <button type="submit" disabled={joining} className="btn btn-secondary w-full">
                {joining ? 'Joining...' : 'Join Game'}
              </button>
            </form>
          </section>
        )}

        {/* Lobby */}
        {room.status === 'lobby' && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="card bg-base-100 border border-base-300 rounded-2xl p-6 text-center space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-base-content/60">
                Invite Players
              </p>
              <p className="text-4xl font-mono font-extrabold tracking-widest text-primary">
                {room.code}
              </p>
              {qrUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={qrUrl} alt="Room QR code" className="mx-auto rounded-xl border border-base-300" />
              )}
              {isHost && (
                <button
                  type="button"
                  onClick={() => handleHostAction('start')}
                  className="btn btn-primary w-full gap-2"
                >
                  <Play className="h-4 w-4" /> Start Live Quiz
                </button>
              )}
            </div>

            <div className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-3">
              <h2 className="font-bold">Players Joined ({room.playerCount})</h2>
              {room.leaderboard.length === 0 ? (
                <p className="text-sm text-base-content/60">Waiting for players to join...</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {room.leaderboard.map((p) => (
                    <span key={p.playerId} className="badge badge-secondary badge-lg">
                      {p.nickname}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Active Question / Reveal */}
        {(room.status === 'question' || room.status === 'reveal') &&
          room.currentQuestion &&
          !needsNickname && (
            <section className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between text-xs text-base-content/70">
                <span>
                  Question {room.currentQuestionIndex + 1} of {room.totalQuestions}
                </span>
                {room.myPlayer && (
                  <span className="font-semibold text-primary">
                    Your Score: {room.myPlayer.score} pts ({room.myPlayer.streak}🔥)
                  </span>
                )}
              </div>

              <h2 className="text-xl font-bold">{room.currentQuestion.question_text}</h2>

              {room.currentQuestion.question_type === 'subjective' ? (
                <div className="space-y-3">
                  {!isHost && (
                    <>
                      <textarea
                        rows={3}
                        disabled={room.status !== 'question' || room.myPlayer?.answeredCurrent}
                        value={subjectiveText}
                        onChange={(e) => setSubjectiveText(e.target.value)}
                        placeholder="Type your answer..."
                        className="textarea textarea-bordered w-full"
                      />
                      {room.status === 'question' && !room.myPlayer?.answeredCurrent && (
                        <button
                          type="button"
                          onClick={() => handleSubmitAnswer()}
                          disabled={submittingAnswer}
                          className="btn btn-primary btn-sm"
                        >
                          Submit Answer
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(room.currentQuestion.options || []).map((opt) => {
                    const isSelected = selectedOptions.includes(opt.id);
                    const isCorrect = (room.currentQuestion.correct_answers || []).includes(opt.id);
                    const disabled =
                      isHost || room.status !== 'question' || room.myPlayer?.answeredCurrent;

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          if (room.currentQuestion.question_type === 'single_correct') {
                            setSelectedOptions([opt.id]);
                            handleSubmitAnswer([opt.id]);
                          } else {
                            setSelectedOptions((prev) =>
                              prev.includes(opt.id)
                                ? prev.filter((x) => x !== opt.id)
                                : [...prev, opt.id]
                            );
                          }
                        }}
                        className={`btn h-auto py-4 justify-start text-left whitespace-normal ${
                          room.status === 'reveal' && isCorrect
                            ? 'btn-success'
                            : isSelected
                            ? 'btn-primary'
                            : 'btn-outline'
                        }`}
                      >
                        {opt.text}
                      </button>
                    );
                  })}
                </div>
              )}

              {room.currentQuestion.question_type === 'multi_correct' &&
                !isHost &&
                room.status === 'question' &&
                !room.myPlayer?.answeredCurrent && (
                  <button
                    type="button"
                    onClick={() => handleSubmitAnswer()}
                    disabled={submittingAnswer}
                    className="btn btn-primary btn-sm"
                  >
                    Lock In Selection
                  </button>
                )}

              {room.myPlayer?.answeredCurrent && room.status === 'question' && (
                <div className="alert alert-info text-sm py-2">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Answer submitted! Waiting for host to reveal results...</span>
                </div>
              )}

              {isHost && (
                <div className="flex flex-wrap gap-2 pt-3 border-t border-base-200">
                  {room.status === 'question' ? (
                    <button
                      type="button"
                      onClick={() => handleHostAction('reveal')}
                      className="btn btn-accent btn-sm gap-1.5"
                    >
                      <Eye className="h-4 w-4" /> Reveal Answer
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleHostAction('next')}
                      className="btn btn-primary btn-sm gap-1.5"
                    >
                      <SkipForward className="h-4 w-4" />{' '}
                      {room.currentQuestionIndex + 1 >= room.totalQuestions
                        ? 'Finish Game'
                        : 'Next Question'}
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

        {/* Leaderboard (shown on reveal, finished, or to host) */}
        {(room.status === 'reveal' || room.status === 'finished' || isHost) &&
          room.leaderboard.length > 0 && (
            <section className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-3">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <Trophy className="h-5 w-5 text-accent" />{' '}
                {room.status === 'finished' ? 'Final Podium' : 'Live Standings'}
              </h2>
              <div className="space-y-2">
                {room.leaderboard.map((p) => (
                  <div
                    key={p.playerId}
                    className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-base-200 text-sm"
                  >
                    <span className="font-semibold">
                      #{p.rank} {p.nickname}
                    </span>
                    <span className="font-mono font-bold text-primary">{p.score} pts</span>
                  </div>
                ))}
              </div>
            </section>
          )}
      </div>
    </main>
  );
}
