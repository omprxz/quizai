'use client';

import { useId, useState } from 'react';
import { Eye, EyeOff, Check, Circle } from 'lucide-react';
import { evaluatePasswordStrength } from '@/lib/password';

export default function PasswordInput({
  label = 'Password',
  name = 'password',
  value,
  onChange,
  placeholder = 'Enter password',
  autoComplete = 'current-password',
  required = true,
  disabled = false,
  showStrengthMeter = false,
  error = '',
}) {
  const inputId = useId();
  const [visible, setVisible] = useState(false);
  const strength = showStrengthMeter ? evaluatePasswordStrength(value) : null;

  return (
    <div className="form-control w-full">
      <label htmlFor={inputId} className="label py-1">
        <span className="label-text font-medium">{label}</span>
      </label>
      <div className="relative flex items-center">
        <input
          id={inputId}
          type={visible ? 'text' : 'password'}
          name={name}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={`input input-bordered w-full pr-11 ${error ? 'input-error' : ''}`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="btn btn-ghost btn-sm btn-circle absolute right-1.5"
          tabIndex={0}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {error && (
        <p id={`${inputId}-error`} className="text-error text-xs mt-1" role="alert">
          {error}
        </p>
      )}

      {showStrengthMeter && value && strength && (
        <div className="mt-2 space-y-1.5" aria-live="polite">
          <div className="flex items-center justify-between text-xs">
            <span className="text-base-content/70">Password strength</span>
            <span
              className={`font-semibold ${
                strength.color === 'green'
                  ? 'text-success'
                  : strength.color === 'yellow'
                  ? 'text-yellow-500'
                  : strength.color === 'orange'
                  ? 'text-orange-500'
                  : 'text-error'
              }`}
            >
              {strength.label}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 h-1.5">
            {[1, 2, 3, 4].map((step) => (
              <div
                key={step}
                className={`rounded-full transition-colors duration-200 ${
                  strength.score >= step ? strength.barClass : 'bg-base-300'
                }`}
              />
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] pt-1">
            {[
              { ok: strength.checks.length, text: '8+ characters' },
              { ok: strength.checks.upper, text: 'Uppercase (A-Z)' },
              { ok: strength.checks.lower, text: 'Lowercase (a-z)' },
              { ok: strength.checks.number, text: 'Number (0-9)' },
              { ok: strength.checks.symbol, text: 'Symbol (!@#$)' },
              { ok: strength.checks.notCommon, text: 'Not common' },
            ].map((item) => (
              <li
                key={item.text}
                className={`flex items-center gap-1 ${
                  item.ok ? 'text-success' : 'text-base-content/60'
                }`}
              >
                {item.ok ? <Check className="h-3 w-3 shrink-0" /> : <Circle className="h-2.5 w-2.5 shrink-0" />}
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
