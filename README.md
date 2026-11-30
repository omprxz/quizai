# QuizAI

**QuizAI** is a full-stack AI quiz studio, live multiplayer game platform, and adaptive study coach built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS + daisyUI**, **MongoDB / Mongoose**, **Auth.js v5**, and a unified **Multi-Provider AI Fallback Engine (OpenRouter + Google Gemini)**.

- Live deployment: https://quizai-eta.vercel.app
- Repository: https://github.com/omprxz/quizai

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser / PWA Client"] -->|Auth.js v5 + Middleware| NextApp["Next.js 16 App Router"]
  User -->|AES-GCM Encrypted Browser BYOK Headers| ApiRoutes["API Route Handlers + Zod"]
  NextApp --> ApiRoutes
  ApiRoutes -->|Mongoose Cached Pool| Mongo["MongoDB"]
  ApiRoutes -->|Rate Limiting| Redis["Upstash Redis / In-Memory Fallback"]
  ApiRoutes -->|Auth & OTP Emails| Smtp["Nodemailer SMTP"]
  ApiRoutes -->|Unified AI Layer| AiChain["src/lib/ai/chain.js"]
  AiChain -->|Priority 1..N + Key Rotation + Circuit Breaker| OpenRouter["OpenRouter API"]
  AiChain -->|Fallback / Multimodal| Gemini["Google @google/genai SDK"]
```

---

## Core & New Features

1. **Multi-Provider AI Quiz Studio & BYOK Keys**
   - Generate quizzes from text prompts, uploaded PDFs (`unpdf` fallback + native multimodal), or images/screenshots.
   - Add targeted questions to existing quizzes via AI (`POST /api/quiz/edit/add/questions`).
   - Ordered priority fallback chain (`AI_MODELS`) across **OpenRouter** (`:free` + paid models) and **Google Gemini** (`@google/genai`), with automatic retries, exponential backoff + jitter, circuit breaker cooldowns, capability tracking, and **random multi-key rotation** (`OPENROUTER_API_KEYS`, `GEMINI_API_KEYS`).
   - **Browser BYOK (Bring Your Own Key)**: Users can save their own OpenRouter (`https://openrouter.ai/keys`) and Google Gemini (`https://aistudio.google.com/apikey`) keys encrypted in-browser via Web Crypto AES-GCM (`src/lib/browserCrypto.js`). When configured, requests use the user's key; otherwise, the server falls back to rotated environment keys.

2. **AI Study Coach & One-Click Revision Quizzes**
   - Post-attempt coaching (`POST /api/quiz/response/[id]/coach`) identifies weak topics, generates clear step-by-step explanations for missed questions, and recommends focused study tips.
   - One-click **Practice Weak Topics** (`POST /api/quiz/revision`) creates a targeted practice quiz from a learner's weak areas.

3. **Live Multiplayer Quiz Rooms (Kahoot-style)**
   - Teachers/hosts launch a live room directly from any quiz (`POST /api/rooms`) with a 6-character join code and QR code.
   - Real-time updates via Server-Sent Events (`GET /api/rooms/[code]/events`) — players join via `/room` or `/room/[code]` with just a nickname, answer under timed rounds, and compete on live speed + accuracy leaderboards.

4. **Spaced-Repetition Flashcards (SM-2) + Gamification**
   - Wrong quiz answers automatically generate or update **SM-2 flashcards** (`Flashcard` model, `/dashboard/flashcards`).
   - Daily review ratings (`Again`, `Hard`, `Good`, `Easy`) award **XP**, advance **levels**, maintain **daily streaks**, unlock **badges**, and populate `/leaderboard`.

5. **AI Subjective Grading with Teacher Overrides**
   - Essay/short-answer responses can be scored on a `0–10` rubric (`POST /api/quiz/response/[id]/grade`) returning structured strengths, missing key points, and rubric feedback, alongside a manual teacher score/note override (`PATCH`).

6. **Creator Analytics, QR Share, & CSV / PDF Export**
   - Per-quiz creator analytics (`/dashboard/quiz/[quizid]/responses`, `GET /api/quiz/[id]/analytics`) showing pass rate, score distribution histograms, average completion time, and hardest questions.
   - Export results as **CSV** (`GET /api/quiz/[id]/export?format=csv`) or printable **PDF**, plus shareable QR codes and dynamic OpenGraph preview cards (`/api/og/quiz/[id]`).

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | Next.js `^16.4.6` (App Router, Turbopack), React `^19.1.0` |
| Styling | Tailwind CSS `^3.4.x` + daisyUI `^4.12.x` (`quizai` / `quizai-dark` + quiz themes) |
| Database | MongoDB + Mongoose `^8.24.11` (serverless global cache + ObjectId refs + indexes) |
| Authentication | Auth.js v5 (`next-auth@5.0.0-beta.32`) with Edge middleware & verified-email linking |
| Validation & Security | Zod `^4.6.7`, `bcryptjs`, `jose`, CSP/HSTS headers, CSRF origin check, Upstash/in-memory rate limit |
| AI Providers | OpenRouter REST (`/api/v1/chat/completions`) + Google `@google/genai` `^3.6.1` |
| Testing | Vitest `^4.1.2` + `mongodb-memory-server`, Playwright `^1.65.1` + `@axe-core/playwright` |

---

## Local Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` and fill in your secrets:
```bash
cp .env.example .env.local
```

Key environment groups:
- **App URLs**: `NEXT_PUBLIC_APP_URL`, `NEXTAUTH_URL` (`http://localhost:3000` locally, `https://quizai-eta.vercel.app` in production)
- **Database**: `MONGODB_URI`
- **Auth Secret**: `AUTH_SECRET` (generate with `openssl rand -base64 32`; `NEXTAUTH_SECRET` supported as alias)
- **Email Verification**: `REQUIRE_EMAIL_VERIFICATION=true` + `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- **AI Configuration**:
  - `AI_DEFAULT_PROVIDER=openrouter` (`openrouter` or `gemini`)
  - `AI_MODELS`: comma-separated or JSON array ordered priority chain, e.g.
    `openrouter:nvidia/nemotron-3.5-super-vl:free,openrouter:google/gemma-4-31b-it:free,openrouter:google/gemini-4-hydrogen,gemini:gemini-2.5-flash`
  - `OPENROUTER_API_KEYS` / `OPENROUTER_API_KEY`: comma-separated or JSON array of OpenRouter keys (randomly rotated per request with automatic failover)
  - `GEMINI_API_KEYS` / `GEMINI_API_KEY`: comma-separated or JSON array of Gemini keys (randomly rotated per request)
  - Tuning knobs: `AI_TEMPERATURE=0.4`, `AI_MAX_OUTPUT_TOKENS=8192`, `AI_REQUEST_TIMEOUT_MS=45000`, `AI_MAX_RETRIES_PER_MODEL=2`, `AI_COOLDOWN_SECONDS=120`

### 3. Migrate Existing Data (if upgrading from QuizAI < v6.0)
Back up your database first, preview changes with `--dry-run`, then run live:
```bash
npm run migrate -- --dry-run
npm run migrate
```
What `scripts/migrate.mjs` does:
- Normalizes user emails and marks legacy pre-upgrade credential accounts `emailVerified` so existing users can still sign in seamlessly.
- Backfills `xp`, `level`, `streak`, and `badges` defaults.
- Converts legacy string `Quiz.userid`, `Response.userid`, and `Response.quizid` fields to MongoDB `ObjectId` references.
- Syncs all schema and TTL indexes (`User`, `Quiz`, `Response`, `Otp`, `Flashcard`, `LiveRoom`, `Feedback`).

### 4. Start development server
```bash
npm run dev
```

---

## OAuth Provider Setup Guide

Each OAuth provider activates automatically **only when both its `CLIENT_ID` and `CLIENT_SECRET` are set**. Missing provider credentials will never crash the app. Account auto-linking happens **only when the provider confirms a verified email**.

| Provider | Developer Portal | Localhost Callback URL | Production Vercel Callback URL |
|----------|------------------|------------------------|--------------------------------|
| **GitHub** | GitHub Settings → Developer settings → OAuth Apps | `http://localhost:3000/api/auth/callback/github` | `https://quizai-eta.vercel.app/api/auth/callback/github` |
| **Facebook** | Meta for Developers → App → Facebook Login → Settings | `http://localhost:3000/api/auth/callback/facebook` | `https://quizai-eta.vercel.app/api/auth/callback/facebook` |
| **Twitter / X** | X Developer Portal → App → User authentication settings (OAuth 2.0) | `http://localhost:3000/api/auth/callback/twitter` | `https://quizai-eta.vercel.app/api/auth/callback/twitter` |
| **Google** *(optional)* | Google Cloud Console → APIs & Services → Credentials | `http://localhost:3000/api/auth/callback/google` | `https://quizai-eta.vercel.app/api/auth/callback/google` |

Notes per provider:
- **GitHub**: QuizAI fetches `/user/emails` to require a verified email before auto-linking an existing account.
- **Facebook**: Enable Email permission in App Review / Login settings and add both localhost + Vercel domains to Valid OAuth Redirect URIs.
- **Twitter / X**: Select **Confidential client (Web App)** OAuth 2.0. Note that X OAuth 2.0 often omits verified email addresses; when `email` is unavailable or unverified, QuizAI creates an isolated OAuth identity rather than linking by email.

Env vars:
```env
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
FACEBOOK_CLIENT_ID=
FACEBOOK_CLIENT_SECRET=
TWITTER_CLIENT_ID=
TWITTER_CLIENT_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
```

---

## Scripts Reference

| Script | Purpose |
|--------|---------|
| `npm run dev` | Run Next.js dev server with Turbopack |
| `npm run build` | Build production bundle (`44` routes) |
| `npm run start` | Serve production build |
| `npm run lint` | Run ESLint (`eslint-config-next`) |
| `npm test` | Run Vitest unit & integration suite (`mongodb-memory-server`) |
| `npm run test:e2e` | Run Playwright E2E + Axe WCAG AA suite (`desktop-chrome` + `mobile-chrome`) |
| `npm run ai:models` | Print resolved AI fallback chain and available provider key counts |
| `npm run ai:ping` | Ping configured AI chain live in priority order |
| `npm run migrate` | Run database schema/ObjectId/index migration (`--dry-run` supported) |

---

## Testing & Quality Gates

- **Unit & Integration (`vitest`)**:
  - `tests/unit/ai-config-and-parsing.test.js` — first-colon provider parsing (`openrouter:...:free`), multi-key parsing, env validation.
  - `tests/unit/ai-chain.test.js` — ordered fallback, retry/backoff, immediate skip on 404/safety/schema failure, 401 provider disablement, circuit breaker cooldown.
  - `tests/unit/auth-linking.test.js` — verified-email account linking, unverified isolation, legacy bcrypt preservation.
  - `tests/unit/validation.test.js` — TLD email validation (`.store`, `.info`), password complexity + strength meter, ReDoS escaping.
  - `tests/integration/api-routes.test.js` — real API handlers against `mongodb-memory-server`: register → email verify → password reset OTP → search ReDoS check → submit → AI subjective grade + teacher override → coach → revision → flashcards → analytics → CSV export.
- **End-to-End & Accessibility (`playwright` + `@axe-core/playwright`)**:
  - Full lifecycle test across `desktop-chrome` and `mobile-chrome`: register → SMTP verify → login → reload persistence → AI quiz creation → quiz taking → AI Study Coach → SM-2 flashcards → analytics & CSV export → Live Room (host + 2 concurrent players) → browser BYOK key save/clear → logout & middleware protection, asserting **zero console errors/warnings and zero 4xx/5xx network responses**.
  - Automated WCAG 2.0 AA Axe scans across public and auth pages.

---

## Deploying to Vercel

1. Push branch `feat/production-upgrade` (or merge to `main`) and import in Vercel.
2. Set all required environment variables from `.env.example` in **Vercel Project Settings → Environment Variables** (`AUTH_SECRET`, `MONGODB_URI`, `NEXT_PUBLIC_APP_URL=https://quizai-eta.vercel.app`, `NEXTAUTH_URL=https://quizai-eta.vercel.app`, AI keys/models, SMTP, OAuth credentials, and optional Upstash Redis / Sentry DSN).
3. Run `npm run migrate` once against your production MongoDB URI before serving traffic on v6.0.0.
4. `vercel.json` configures `bom1` region, `60s` timeout / `1024MB` memory for AI quiz routes, and `30s` / `512MB` for live room SSE routes.

---

## Documentation Links

- [Audit Report](AUDIT.md)
- [Design System](DESIGN.md)
- [Bug Report](BUG_REPORT.md)
- [Changelog](CHANGELOG.md)
- [Next.js Documentation](https://nextjs.org/docs)
- [Auth.js v5 Documentation](https://authjs.dev)
- [OpenRouter API Docs](https://openrouter.ai/docs)
- [Google GenAI SDK Docs](https://ai.google.dev/gemini-api/docs)
