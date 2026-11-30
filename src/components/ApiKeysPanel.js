'use client';

import { useState, useEffect, useId } from 'react';
import { KeyRound, Eye, EyeOff, ExternalLink, ShieldCheck, Trash2 } from 'lucide-react';
import showToast from '@/components/showToast';
import { clearUserApiKeys, loadUserApiKeys, saveUserApiKeys } from '@/lib/browserCrypto';

export default function ApiKeysPanel({ compact = false }) {
  const orId = useId();
  const gemId = useId();

  const [openrouterKey, setOpenrouterKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [showOr, setShowOr] = useState(false);
  const [showGem, setShowGem] = useState(false);
  const [hasStoredKeys, setHasStoredKeys] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    loadUserApiKeys().then((keys) => {
      if (!active) return;
      setOpenrouterKey(keys.openrouter);
      setGeminiKey(keys.gemini);
      setHasStoredKeys(Boolean(keys.openrouter || keys.gemini));
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e) => {
    e?.preventDefault?.();
    setSaving(true);
    try {
      await saveUserApiKeys({ openrouter: openrouterKey, gemini: geminiKey });
      const activeNow = Boolean(openrouterKey.trim() || geminiKey.trim());
      setHasStoredKeys(activeNow);
      showToast.success(
        activeNow
          ? 'API keys encrypted and saved in your browser!'
          : 'Cleared custom keys; using server defaults.'
      );
    } catch (err) {
      showToast.error(err?.message || 'Unable to save encrypted keys');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = () => {
    clearUserApiKeys();
    setOpenrouterKey('');
    setGeminiKey('');
    setHasStoredKeys(false);
    showToast.success('Custom browser API keys cleared. Using server environment keys.');
  };

  return (
    <section className={`card bg-base-100 border border-base-300 rounded-2xl ${compact ? 'p-4' : 'p-6'} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-primary/10 text-primary">
            <KeyRound className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-bold text-base">Personal AI API Keys (Optional BYOK)</h2>
            <p className="text-xs text-base-content/70">
              Encrypted with AES-GCM in your browser. If left blank, QuizAI uses server environment keys.
            </p>
          </div>
        </div>

        <span
          className={`badge badge-sm gap-1 ${hasStoredKeys ? 'badge-success' : 'badge-ghost'}`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {hasStoredKeys ? 'Using browser keys (encrypted)' : 'Using server keys'}
        </span>
      </div>

      <div className="space-y-3">
        {/* OpenRouter */}
        <div className="form-control">
          <div className="flex items-center justify-between py-1">
            <label htmlFor={orId} className="label-text text-sm font-medium">
              OpenRouter API Key
            </label>
            <a
              href="https://openrouter.ai/keys"
              target="_blank"
              rel="noopener noreferrer"
              className="link link-primary text-xs inline-flex items-center gap-1"
            >
              Get OpenRouter API Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="relative flex items-center">
            <input
              id={orId}
              type={showOr ? 'text' : 'password'}
              value={openrouterKey}
              onChange={(e) => setOpenrouterKey(e.target.value)}
              placeholder="sk-or-v1-..."
              autoComplete="off"
              className="input input-bordered input-sm w-full pr-10 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => setShowOr((s) => !s)}
              aria-label={showOr ? 'Hide OpenRouter API key' : 'Show OpenRouter API key'}
              className="btn btn-ghost btn-xs btn-circle absolute right-1"
            >
              {showOr ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Gemini */}
        <div className="form-control">
          <div className="flex items-center justify-between py-1">
            <label htmlFor={gemId} className="label-text text-sm font-medium">
              Google Gemini API Key
            </label>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="link link-primary text-xs inline-flex items-center gap-1"
            >
              Get Gemini API Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="relative flex items-center">
            <input
              id={gemId}
              type={showGem ? 'text' : 'password'}
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="AIza..."
              autoComplete="off"
              className="input input-bordered input-sm w-full pr-10 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => setShowGem((s) => !s)}
              aria-label={showGem ? 'Hide Gemini API key' : 'Show Gemini API key'}
              className="btn btn-ghost btn-xs btn-circle absolute right-1"
            >
              {showGem ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="btn btn-primary btn-sm"
        >
          {saving ? 'Encrypting...' : 'Save Keys to Browser'}
        </button>
        {hasStoredKeys && (
          <button
            type="button"
            onClick={handleClear}
            className="btn btn-ghost btn-sm text-error gap-1"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear Keys
          </button>
        )}
      </div>
    </section>
  );
}
