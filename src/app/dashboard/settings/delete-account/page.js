'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import showToast from '@/components/showToast';
import useLogout from '@/utils/logout';
import { Modal } from '@/components/ui';

export default function DeleteAccountPage() {
  const [loading, setLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { logOut } = useLogout();

  const handleDelete = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/user/delete-account', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Failed to delete account');
        return;
      }
      showToast.success(data.message || 'Account deleted');
      setConfirmOpen(false);
      await logOut();
    } catch {
      showToast.error('Network error while deleting account');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="max-w-md mx-auto px-4 py-12">
      <div className="card bg-base-100 border border-error/40 rounded-2xl p-6 space-y-4 shadow-sm">
        <h1 className="text-xl font-bold text-error">Delete Account</h1>
        <p className="text-sm text-base-content/80">
          Deleting your account permanently removes your profile, created quizzes, quiz attempts, and
          flashcards. This action cannot be undone.
        </p>
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="btn btn-error gap-2 w-full"
        >
          <Trash2 className="h-4 w-4" /> Delete My Account
        </button>
      </div>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Confirm Account Deletion">
        <p className="text-sm text-base-content/80">
          Are you completely sure? All of your QuizAI data will be permanently erased.
        </p>
        <div className="modal-action">
          <button type="button" onClick={() => setConfirmOpen(false)} className="btn btn-ghost btn-sm">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={loading}
            className="btn btn-error btn-sm"
          >
            {loading ? 'Deleting...' : 'Yes, Delete Permanently'}
          </button>
        </div>
      </Modal>
    </main>
  );
}
