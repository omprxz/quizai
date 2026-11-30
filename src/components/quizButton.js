'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Trash2,
  Edit3,
  Eye,
  Link2,
  BarChart3,
  Globe,
  Lock,
  Radio,
} from 'lucide-react';
import showToast from '@/components/showToast';
import { Modal } from '@/components/ui';

export function CreateQuizButton() {
  return (
    <Link
      href="/dashboard/quiz/create"
      className="card bg-primary text-primary-content rounded-2xl shadow-md hover:shadow-lg transition-shadow p-6 flex flex-row items-center justify-between gap-4 w-full max-w-md"
    >
      <div>
        <h2 className="text-lg font-bold">Create New Quiz</h2>
        <p className="text-sm opacity-90">Generate with AI from prompts, PDFs, or images</p>
      </div>
      <div className="p-3 rounded-xl bg-white/15">
        <Plus className="h-6 w-6" />
      </div>
    </Link>
  );
}

export function QuizButton({
  id,
  title,
  visibility,
  createdAt,
  total_questions,
  response_count = 0,
  fetchQuizList = () => {},
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [currentVisibility, setCurrentVisibility] = useState(visibility);
  const [updatingVis, setUpdatingVis] = useState(false);
  const [hostingRoom, setHostingRoom] = useState(false);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/quiz?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to delete quiz');
        return;
      }
      showToast.success(data.message || 'Quiz deleted');
      setConfirmOpen(false);
      fetchQuizList();
    } catch {
      showToast.error('Network error while deleting quiz');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleVisibility = async () => {
    const nextVis = currentVisibility === 'public' ? 'private' : 'public';
    setUpdatingVis(true);
    try {
      const res = await fetch('/api/quiz/patch/visibility', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, visibility: nextVis }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to update visibility');
        return;
      }
      setCurrentVisibility(nextVis);
      showToast.success(data.message || `Quiz is now ${nextVis}`);
    } catch {
      showToast.error('Network error updating visibility');
    } finally {
      setUpdatingVis(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/dashboard/quiz/${id}/view`);
      showToast.success('Quiz link copied!');
    } catch {
      showToast.error('Unable to copy link');
    }
  };

  const handleHostLive = async () => {
    setHostingRoom(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizId: id, questionDurationSec: 20 }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to create live room');
        return;
      }
      router.push(`/room/${data.room.code}?host=1`);
    } catch {
      showToast.error('Network error creating live room');
    } finally {
      setHostingRoom(false);
    }
  };

  return (
    <>
      <li className="card bg-base-100 border border-base-300 shadow-sm hover:shadow-md transition-shadow rounded-2xl p-5 flex flex-col justify-between gap-4 w-full">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <Link
              href={`/dashboard/quiz/${id}/view`}
              className="font-bold text-base leading-snug hover:text-primary line-clamp-2"
            >
              {title || 'Untitled Quiz'}
            </Link>
            <button
              type="button"
              onClick={handleToggleVisibility}
              disabled={updatingVis}
              aria-label={`Toggle visibility (currently ${currentVisibility})`}
              className={`badge badge-sm gap-1 shrink-0 cursor-pointer ${
                currentVisibility === 'public' ? 'badge-secondary' : 'badge-ghost'
              }`}
            >
              {currentVisibility === 'public' ? (
                <>
                  <Globe className="h-3 w-3" /> Public
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3" /> Private
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-base-content/70">
            <span>{total_questions} questions</span>
            <span>&bull;</span>
            <span>{response_count} attempts</span>
            <span>&bull;</span>
            <span>{createdAt}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-base-200">
          <div className="flex items-center gap-1">
            <Link
              href={`/dashboard/quiz/${id}/view`}
              aria-label={`Take quiz ${title}`}
              className="btn btn-ghost btn-xs gap-1"
            >
              <Eye className="h-3.5 w-3.5" /> Play
            </Link>
            <Link
              href={`/dashboard/quiz/${id}/edit`}
              aria-label={`Edit quiz ${title}`}
              className="btn btn-ghost btn-xs gap-1"
            >
              <Edit3 className="h-3.5 w-3.5" /> Edit
            </Link>
            <Link
              href={`/dashboard/quiz/${id}/responses`}
              aria-label={`Analytics for ${title}`}
              className="btn btn-ghost btn-xs gap-1"
            >
              <BarChart3 className="h-3.5 w-3.5" /> Analytics
            </Link>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleHostLive}
              disabled={hostingRoom}
              aria-label={`Host live room for ${title}`}
              className="btn btn-secondary btn-xs gap-1"
            >
              <Radio className="h-3.5 w-3.5" /> {hostingRoom ? '...' : 'Live'}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              aria-label={`Copy share link for ${title}`}
              className="btn btn-ghost btn-xs btn-square"
            >
              <Link2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              aria-label={`Delete quiz ${title}`}
              className="btn btn-ghost btn-xs btn-square text-error"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </li>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Delete quiz?">
        <p className="text-sm text-base-content/80">
          Are you sure you want to permanently delete <strong>{title}</strong> and all of its
          participant responses? This cannot be undone.
        </p>
        <div className="modal-action">
          <button type="button" onClick={() => setConfirmOpen(false)} className="btn btn-ghost btn-sm">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={isDeleting}
            className="btn btn-error btn-sm"
          >
            {isDeleting ? 'Deleting...' : 'Delete Quiz'}
          </button>
        </div>
      </Modal>
    </>
  );
}
