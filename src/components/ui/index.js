'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function Card({ children, className = '' }) {
  return (
    <div className={`card bg-base-100 border border-base-300 shadow-sm rounded-2xl ${className}`}>
      {children}
    </div>
  );
}

export function Badge({ children, variant = 'ghost', className = '' }) {
  const variantClass = {
    primary: 'badge-primary',
    secondary: 'badge-secondary',
    accent: 'badge-accent',
    success: 'badge-success',
    warning: 'badge-warning',
    error: 'badge-error',
    outline: 'badge-outline',
    ghost: 'badge-ghost',
  }[variant] || 'badge-ghost';

  return <span className={`badge badge-sm font-medium ${variantClass} ${className}`}>{children}</span>;
}

export function SkeletonCard({ rows = 3 }) {
  return (
    <div className="card bg-base-100 border border-base-300 rounded-2xl p-5 space-y-3" aria-busy="true">
      <div className="skeleton h-5 w-2/3" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton h-4 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="card bg-base-100 border border-dashed border-base-300 rounded-2xl p-8 text-center max-w-md mx-auto">
      <div className="flex flex-col items-center gap-3">
        {Icon && (
          <div className="p-3.5 rounded-2xl bg-primary/10 text-primary">
            <Icon className="h-8 w-8" />
          </div>
        )}
        <h2 className="text-lg font-bold">{title}</h2>
        {description && <p className="text-sm text-base-content/70">{description}</p>}
        {action && <div className="pt-2">{action}</div>}
      </div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, maxWidth = 'max-w-lg' }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      className="modal modal-open"
      aria-modal="true"
    >
      <div className={`modal-box ${maxWidth} rounded-2xl border border-base-300 bg-base-100`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-lg">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="btn btn-ghost btn-sm btn-circle"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
      <div className="modal-backdrop bg-black/50" onClick={onClose} />
    </dialog>
  );
}

export function ScoreRing({ percentage = 0, size = 128, strokeWidth = 10, passed = true }) {
  const clamped = Math.max(0, Math.min(100, Number(percentage) || 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Score ${clamped.toFixed(1)}%`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-base-300"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={`transition-all duration-500 ${passed ? 'text-success' : 'text-error'}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-extrabold">{clamped.toFixed(0)}%</span>
        <span className="text-[11px] font-medium text-base-content/60">
          {passed ? 'Passed' : 'Keep going'}
        </span>
      </div>
    </div>
  );
}
