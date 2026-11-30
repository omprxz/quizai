# Changelog

All notable changes and architectural decisions for the **QuizAI v6.0.0 Production Upgrade** (`feat/production-upgrade`) are documented here.

---

## [6.0.0] — 2026-11-30

### Security & Infrastructure (Phase 0 Audit & Foundations)
- Audited entire codebase and documented baseline findings in `AUDIT.md`.
- Upgraded core dependencies (`next@16.4.6`, `react@19.1.0`, `next-auth@5.0.0-beta.32`, `mongoose@8.24.11`, `zod@4.6.7`, `@google/genai@3.6.1`, `bcryptjs@3.0.3`, `jose@6.2.18`, `nodemailer@10.6.1` via overrides) resolving all 35 baseline `npm audit` vulnerabilities to **0 vulnerabilities**.
- Removed tracked junk and dead files (`tmp/`, `src.zip`, `public/index.html`, `public/404.html`, Firebase Hosting workflows, unused Express middleware, commented Redis stubs, `eruda.js`, jQuery / `jquery-confirm`, `@mui/*`, `styled-components`, `gsap`, `natural`).
- Rewrote `src/lib/db.js` using serverless-safe `globalThis.__mongooseCache`, connection pooling, and clean error propagation. (Decision: disabled global `mongoose.sanitizeFilter` after testing confirmed Mongoose 8.24 rejects legitimate internal `$gt`/`$regex` filters when enabled; all user inputs are validated/escaped via Zod and `escapeRegex()` instead.)
- Added structured JSON logger (`src/lib/logger.js`) with secret redaction & optional `SENTRY_DSN` hook, centralized typed API error helpers (`src/lib/errors.js`), pure-JS Jaro-Winkler similarity (`src/lib/similarity.js`), Upstash REST + in-memory rate limiter (`src/lib/rateLimit.js`), CSRF origin enforcement (`src/lib/csrf.js`), and `next.config.mjs` security headers (CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`).
- Updated Mongoose models (`User`, `Quiz`, `Response`, `Otp`, `Flashcard`, `LiveRoom`, `Feedback`) with `ObjectId` references, composite indexes, TTL expiry indexes, `password: { select: false }`, and `Quiz.description` max length aligned to `5000`.
- Added idempotent migration script `scripts/migrate.mjs` (`npm run migrate` / `--dry-run`) to convert legacy string IDs to `ObjectId`, preserve legacy bcrypt accounts with `emailVerified`, and sync indexes.

### Authentication Upgrade (Phase 1)
- Replaced custom JWT + Auth.js v4 hybrid with **Auth.js v5 (`src/auth.js`, `src/auth.config.js`, `src/middleware.js`)** protecting `/dashboard/*` (excluding public quiz views, response views, and public profiles) with `callbackUrl` preservation and signed HTTP-only rolling sessions.
- Added conditional providers for **Email+Password (Credentials)** and **Google OAuth** (removed GitHub/Facebook/Twitter providers) — Google activates only when `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` are set.
- Implemented verified-email account linking (`src/lib/authLinking.js`) that never auto-links unverified emails (preventing account takeover).
- Added server + client password policy (`src/lib/password.js`, `src/components/PasswordInput.js`) requiring ≥8 chars, uppercase, lowercase, digit, symbol, common-password blocking, live 4-color strength meter, and show/hide toggle.
- Implemented SHA-256 hashed single-use expiring tokens (`src/lib/tokens.js`) for email verification and password reset OTP flows, generic anti-enumeration responses, Zod email validation (supporting modern TLDs like `.store`, `.info`), and fixed `SMTP_PASS` env naming (`GAMIL_APP_PASSWORD` retained only as warning/migration note).

### Multi-Provider AI Layer, Key Rotation & BYOK (Phase 2 + User Request)
- Built unified AI abstraction in `src/lib/ai/`:
  - Provider adapters: `openrouter.js` (`https://openrouter.ai/api/v1/chat/completions`, configurable `OPENROUTER_BASE_URL` for testing) and `gemini.js` (`@google/genai`, moderate `BLOCK_MEDIUM_AND_ABOVE` safety settings).
  - Strict env-driven model chain (`src/lib/ai/config.js`) with first-colon prefix parsing (`openrouter:` / `gemini:` so `:free` model suffixes parse safely), zero hardcoded model IDs in `src/`, and configurable defaults in `.env.example`.
  - Fallback engine (`src/lib/ai/chain.js`) with retry + exponential backoff + jitter + `Retry-After`, immediate fallback on 404/empty/safety/capability mismatch, 1 JSON repair attempt (`jsonrepair`), per-request provider disablement on 401/403, and circuit breaker cooldowns (`src/lib/ai/circuitBreaker.js`).
  - Multimodal file handling (`src/lib/ai/files.js`) supporting images + PDFs (`unpdf` text fallback).
  - Multi-key support (`OPENROUTER_API_KEY`, `GEMINI_API_KEY` accepting single keys, comma-separated lists, or JSON arrays) with cryptographic random rotation per request and intra-provider key failover, enforcing one single-source-of-truth variable per setting across `.env.example` and `.env.local`.
  - **Encrypted Browser BYOK Keys**: Added Web Crypto AES-GCM storage (`src/lib/browserCrypto.js`) + `<ApiKeysPanel />` with direct links to `https://openrouter.ai/keys` and `https://aistudio.google.com/apikey`; requests send `x-user-openrouter-key` / `x-user-gemini-key` headers and transparently fall back to server keys when unset.
- Added CLI diagnostics `scripts/ai-models.mjs` (`npm run ai:models`) and `scripts/ai-ping.mjs` (`npm run ai:ping`).

### UI Redesign & Product Features (Phases 3–5)
- Established semantic design tokens (`DESIGN.md`, `tailwind.config.js`) with custom `quizai` light (`#0F766E` AA-compliant secondary) and `quizai-dark` themes, Inter + Plus Jakarta Sans + Noto Sans Devanagari fonts, responsive navigation shell (`Header.js` + mobile bottom bar + `<SearchOverlay />`), reusable primitives (`src/components/ui/index.js`), custom charts (`src/components/Charts.js`), `not-found.js`, and `error.js`.
- Removed all `jquery-confirm` dialogs and `dangerouslySetInnerHTML` XSS surfaces.
- Built 5 production features:
  1. **AI Study Coach & One-Click Revision Quizzes** (`/api/quiz/response/[id]/coach`, `/api/quiz/revision`)
  2. **Live Multiplayer Quiz Rooms via SSE** (`/room`, `/room/[code]`, `/api/rooms/**`)
  3. **Spaced-Repetition SM-2 Flashcards & Gamification** (`/dashboard/flashcards`, `/leaderboard`, `/api/flashcards/**`, `/api/gamification/profile`, `/api/leaderboard`)
  4. **AI Subjective Rubric Grading & Teacher Overrides** (`/api/quiz/response/[id]/grade`)
  5. **Creator Analytics, QR Share, OG Image Cards & CSV/PDF Export** (`/api/quiz/[id]/analytics`, `/api/quiz/[id]/export`, `/api/og/quiz/[id]`)

### Performance, E2E & Accessibility Hardening (Phase 6–7)
- Fixed Next.js 16 RSC segment-prefetch cross-route redirect 404 (`src/auth.config.js` + `window.location.assign` post-login in `login/page.js`).
- Fixed post-logout cookie resurrection race caused by background RSC prefetches emitting rolling session cookies concurrently with logout (`prefetch={false}` on account dropdown, `signOut({ redirect: false })` → `/api/logout` ordering, and stripping session `Set-Cookie` on `_rsc`/prefetch requests in `src/middleware.js`).
- Converted `/` landing page to a Server Component (`src/components/QuickRoomJoin.js` client island), lazy-loaded `SearchOverlay` via `next/dynamic`, disabled blocking preload on secondary `Noto_Sans_Devanagari`, and aligned Header mobile/account accessible names for WCAG 2.5.3.
- Added comprehensive Vitest suite (`27` unit & integration tests), Playwright + Axe E2E suite (`6` tests across desktop + mobile), CI workflow (`.github/workflows/ci.yml`), `dependabot.yml`, `README.md`, `BUG_REPORT.md`, and `CHANGELOG.md`.
