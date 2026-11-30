'use client';

import { useState, useId } from 'react';
import { useSession } from 'next-auth/react';
import showToast from '@/components/showToast';

const FEEDBACK_CATEGORIES = [
  'User Experience',
  'Quiz Accuracy',
  'Result Evaluation',
  'AI Performance',
  'Design',
  'Feature Requests',
  'Others',
];

export function Feedback({ setFbOpen = null }) {
  const { status } = useSession();
  const isLoggedIn = status === 'authenticated';
  const catId = useId();
  const msgId = useId();

  const [feedbackData, setFeedbackData] = useState({
    name: '',
    email: '',
    category: FEEDBACK_CATEGORIES[0],
    message: '',
  });
  const [sending, setSending] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFeedbackData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isLoggedIn && (!feedbackData.name.trim() || !feedbackData.email.trim())) {
      showToast.warning('Please provide your name and email.');
      return;
    }
    if (feedbackData.message.trim().length < 3) {
      showToast.warning('Message must be at least 3 characters.');
      return;
    }

    setSending(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(feedbackData),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to submit feedback');
        return;
      }
      showToast.success(data.message || 'Feedback saved!');
      setFeedbackData({
        name: '',
        email: '',
        category: FEEDBACK_CATEGORIES[0],
        message: '',
      });
      if (setFbOpen) setFbOpen(false);
    } catch {
      showToast.error('Network error submitting feedback');
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="card bg-base-100 border border-base-300 shadow-lg w-full max-w-md mx-auto p-6 space-y-4 rounded-2xl"
    >
      <div className="space-y-1 text-center">
        <h1 className="text-2xl font-bold">Send Feedback</h1>
        <p className="text-sm text-base-content/70">Help us improve QuizAI</p>
      </div>

      {!isLoggedIn && (
        <div className="space-y-3">
          <input
            type="text"
            name="name"
            placeholder="Your name"
            aria-label="Your name"
            value={feedbackData.name}
            onChange={handleChange}
            className="input input-bordered w-full"
            required
          />
          <input
            type="email"
            name="email"
            placeholder="Your email"
            aria-label="Your email"
            value={feedbackData.email}
            onChange={handleChange}
            className="input input-bordered w-full"
            required
          />
        </div>
      )}

      <div className="form-control">
        <label htmlFor={catId} className="label py-1">
          <span className="label-text font-medium">Category</span>
        </label>
        <select
          id={catId}
          name="category"
          value={feedbackData.category}
          onChange={handleChange}
          className="select select-bordered w-full"
        >
          {FEEDBACK_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </div>

      <div className="form-control">
        <label htmlFor={msgId} className="label py-1">
          <span className="label-text font-medium">Message</span>
        </label>
        <textarea
          id={msgId}
          name="message"
          rows={4}
          placeholder="Tell us what worked well or what we can improve..."
          value={feedbackData.message}
          onChange={handleChange}
          className="textarea textarea-bordered w-full"
          required
        />
      </div>

      <div className="flex gap-3 justify-end">
        {setFbOpen && (
          <button type="button" onClick={() => setFbOpen(false)} className="btn btn-ghost">
            Close
          </button>
        )}
        <button type="submit" disabled={sending} className="btn btn-primary">
          {sending ? 'Sending...' : 'Submit Feedback'}
        </button>
      </div>
    </form>
  );
}
