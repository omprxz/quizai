# QuizAI — Phase 0 Codebase Audit

**Audit Date:** 2026-11-30  
**Branch:** `feat/production-upgrade`  
**Base Commit:** `e906f92` (`main`)  
**Node / npm:** `v26.1.0` / `11.13.0`

---

## 1. Baseline Tooling Output (`npm install`, `npm run lint`, `npm run build`, `npm audit`)

### `npm install`
- Installed / verified 625 packages.
- Reported **35 vulnerabilities**: `1 low`, `10 moderate`, `20 high`, `4 critical`.
- Critical/High advisories include:
  - `next@13.5.6` (Critical — SSRF, RCE on Windows/Image Optimization, middleware authorization bypass, cache poisoning, DoS).
  - `next-auth@4.24.7` (Critical — email misdelivery, homoglyph `@` bypass, OAuth state/nonce/PKCE cookie binding, `getToken()` crash).
  - `mongoose@8.5.1` (Critical — search/NoSQL injection, `$nor` `sanitizeFilter` bypass, prototype pollution).
  - `axios@1.7.2` (High — SSRF, prototype pollution, ReDoS, CRLF injection, DoS).
  - `nodemailer@6.9.14` (High — SMTP command/CRLF injection, `addressparser` DoS, domain allow-list bypass).
  - `form-data`, `jws`, `lodash`, `minimatch`, `glob`, `js-yaml`, `postcss`, `nanoid`, `brace-expansion`, `browserslist`, `cross-spawn`, `flatted`, `picomatch`, `source-map-js`, `underscore`, `eslint-config-next`/`@next/eslint-plugin-next` (version `14.2.5` mismatched with `next@^13.5.6`).

### `npm run lint`
- Exited `0` with **11 ESLint warnings**:
  1. `src/app/(auth)/login/page.js:24` — missing `dispatch` in `useEffect` deps.
  2. `src/app/dashboard/quiz/[quizid]/edit/page.js:406` — missing `params.quizid` in `useEffect` deps.
  3. `src/app/dashboard/quiz/[quizid]/responses/page.js:37` — missing `fetchData` in `useEffect` deps.
  4. `src/app/dashboard/user/[id]/page.js:102` — `@next/next/no-img-element` (`<img>` instead of `<Image />`).
  5. `src/app/social-auth/sign-in/page.js:20` — missing `dispatch` in `useEffect` deps.
  6. `src/app/social-auth/sign-in/page.js:48` — missing `dispatch`, `router` in `useEffect` deps.
  7. `src/components/AuthSync.js:59` — missing `dispatch`, `isDynamicPublicUrl` in `useEffect` deps.
  8. `src/components/Header.js:53` — missing `atPath`, `dispatch` in `useEffect` deps.
  9. `src/components/Header.js:62` — missing `searchOpen` in `useEffect` deps.
  10. `src/components/Header.js:116` — missing `theme` in `useEffect` deps.
  11. `src/components/SearchOverlay.js:67` — missing `performSearch` in `useEffect` deps.

### `npm run build`
- **FAILED** with exit code `1`:
  - **Webpack warning:** `Module not found: Can't resolve 'webworker-threads'` in `natural` (`src/app/api/quiz/response/route.js`).
  - **Fatal build crash during `Collecting page data`:**
    ```
    TypeError: Cannot read properties of undefined (reading 'prototype')
    Error: Failed to collect page data for /api/feedback
    ```
    **Root cause:** `jsonwebtoken@9.0.2` pulls `jwa` → `buffer-equal-constant-time`, which reads `require('buffer').SlowBuffer.prototype.equal`. `SlowBuffer` was removed in modern Node (`v26.1.0`), crashing server bundle evaluation at build time.

---

## 2. Critical & High-Severity Bugs

| ID | Location | Finding & Root Cause | Severity |
|----|----------|----------------------|----------|
| BUG-01 | `src/app/api/quiz/route.js:52-197`, `src/app/api/quiz/edit/add/questions/route.js:32-95` | `generateQuiz()` retries call `generateQuiz(...)` **without `return` or `await`**, returning `undefined` to callers (`JSON.parse(undefined)` crashes). No exponential backoff, no jitter, no timeout, unbounded recursion risk. On retry in `edit/add/questions`, calls `generateQuiz(inputDataP)` where `inputDataP` is undefined (`ReferenceError`). Also catch block returns a `NextResponse` from a helper expected to return text. | Critical |
| BUG-02 | `src/app/api/quiz/route.js:395-399` | `formData.getAll("files[]")` returns `[]` (truthy), so `if (files)` is always true. In `generateQuiz()`, `filesP` is dropped on retry/fallback and `Math.random().toString(36).substr(2, 8)` uses deprecated `substr`, plus unvalidated filenames (`path.basename` / MIME not checked). | High |
| BUG-03 | `src/app/api/quiz/route.js:84`, `src/app/api/quiz/edit/add/questions/route.js:43` | AI temperature is randomized (`1.4–1.65` and `1.4–1.8`), far too high for factual accuracy and valid JSON generation. | High |
| BUG-04 | `src/app/api/quiz/route.js:63-80`, `src/app/api/quiz/edit/add/questions/route.js:52-69`, `README.md:536-557` | Gemini `safetySettings` set every harm category to `BLOCK_NONE`; `README.md` also documents invalid category `HARM_CATEGORY_UNSAFE_CONTENT`. | High |
| BUG-05 | `src/components/forms.js:62,70` | Calls non-existent `showshowToast.success(...)` and `showshowToast.error(...)` (`ReferenceError` crash on feedback submission and error). | High |
| BUG-06 | `src/app/dashboard/quiz/create/page.js:57`, `src/app/dashboard/quiz/[quizid]/view/page.js:20-21` | Calls `localStorage.getItem('theme')` directly inside `useState(...)` without a browser guard, throwing `ReferenceError: localStorage is not defined` during SSR/prerender. | Critical |
| BUG-07 | `src/app/dashboard/quiz/[quizid]/view/page.js:95,106-117,161-193` | `const [quizDuration] = useState(quizDetails.duration)` captures `undefined` on initial mount before data loads, breaking timed-quiz duration calculation (`timeTaken = undefined`). `useEffect` depends on `quizDetails` while mutating `quizDetails.duration` every 1s, tearing down and recreating `setInterval` every second. `setIsSubmitted(true)` runs before checking `!loggedIn && username === ''`, permanently disabling all inputs on validation failure. `setTimeout(..., 3000)` has no cleanup. | High |
| BUG-08 | `src/app/dashboard/quiz/response/[id]/page.js:116,171` | If `responseDetails.quiz` is false (quiz deleted, `quizDetails` is undefined), line 116 accesses `responseDetails.quizDetails.title` (`TypeError`) and line 171 accesses `responseDetails.quizDetails.passing_score` (`TypeError`). | High |
| BUG-09 | `src/app/api/quiz/response/route.js:203,228` | `GET /api/quiz/response` selects only `'_id title'` on `Quiz`, omitting `userid`, then checks `responseDetails.quizDetails.userid !== tokenDetails.data._id` (`undefined !== userId`), blocking quiz creators from viewing responses to their own quizzes and crashing if `quizDetails` is null. | High |
| BUG-10 | `src/app/api/user/route.js:57-58` | `curUserDetails` is a Mongoose document, not `{ data: ... }`, so `curUserDetails?.data?.name` and `curUserDetails?.data?.email` are always `undefined`. Also `POST /api/user` returns a new `token` in JSON without updating the HTTP cookie. | High |
| BUG-11 | `src/app/api/send-reset-otp/route.js:8,14,20,57` | Reads misspelled env var `process.env.GAMIL_APP_PASSWORD` and hardcodes sender `'fittrackdesk@gmail.com'`. Generates weak 4-digit OTP via `Math.random()` (`1000–9998`), never invalidates OTP after use, never limits attempts. | High |
| BUG-12 | `src/app/api/password/[action]/route.js:127-155` | `reset` action never deletes or marks the OTP as used (reusable for 30 minutes), returns status `500` for incorrect OTP, crashes if `currPassword` is null in `modify`, and lacks password strength enforcement. | High |
| BUG-13 | `src/app/api/verifytoken/route.js:11` | Reads `reqJson.headers.Authorization.split(' ')` from the JSON body instead of `req.headers.get('authorization')`, crashing when absent. | High |
| BUG-14 | `src/app/api/quiz/edit/add/questions/route.js:172` | `oldQuestions + '(Please must not include...)'` coerces array to `[object Object]` or comma string instead of structured list. | Medium |
| BUG-15 | `src/app/social-auth/sign-in/page.js:21-37` | Calls `router.push(finalRedirect)` and `dispatch(resetAtPath())` synchronously during render. | Medium |
| BUG-16 | `src/app/(auth)/login/page.js:72`, `src/components/SearchOverlay.js:190` | Relative `router.push('social-auth/sign-in?...')` and `<Link href="dashboard/quiz/...">` lack leading `/` — break on non-root paths. | Medium |
| BUG-17 | `src/utils/logout.js:17-34` | Imports `signOut` from `next-auth/react` but never calls it, leaving NextAuth OAuth session cookies active after logout. Uses `GET /api/logout`. | High |
| BUG-18 | `src/components/Header.js:65-70,229` | Fetches `/api/user` unconditionally on every mount even when logged out (producing 400 console/network errors); `e.response.data` crashes on network errors; `userImage \|\| userImage !== '/user.png'` is always true so avatar `<Image>` never renders and `imgRef.current` stays `null`. | Medium |
| BUG-19 | `src/app/page.js:21` | Hero background requests `https://source.unsplash.com/random/1600x900?education`, a deprecated/defunct endpoint returning errors. | Medium |
| BUG-20 | `public/manifest.json:5,22,27` | `"start_url": "/home"` points to a nonexistent route (404), and icons reference missing `/android-chrome-192x192.png` and `/android-chrome-256x256.png` (repo has `logo192.png`/`logo256.png`). | Medium |

---

## 3. Security Issues

| ID | Location | Finding & Impact | Severity |
|----|----------|------------------|----------|
| SEC-01 | `src/app/api/quiz/route.js:595-654` | **`DELETE /api/quiz?id=...` has NO authentication and NO ownership check.** Any unauthenticated user can delete any quiz in the database. | Critical |
| SEC-02 | `src/app/api/quiz/edit/[id]/route.js:70-154` | **`PUT /api/quiz/edit/[id]` has NO authentication, NO ownership check, NO `Db()` call, and spreads raw `formData` into `$set`.** Any unauthenticated user can edit any quiz or hijack `userid` (mass assignment). | Critical |
| SEC-03 | `src/app/api/quiz/getUpdatedAnswers/route.js:4-29` | **Unauthenticated answer leak.** Anyone can fetch `correct_answers` for any quiz (including private quizzes) without auth or ownership checks. Missing `await Db()`. | Critical |
| SEC-04 | `src/app/api/quiz/response/all/route.js:19-52` | **`?filter=quizid` has NO authentication and NO ownership check.** Anyone can enumerate all responses and participant identities for any quiz. | Critical |
| SEC-05 | `src/app/api/quiz/response/route.js:17-53,212-214` | **IDOR & private quiz bypass.** Anyone can submit responses to private quizzes (`POST`), and any unauthenticated user can view any anonymous response (`GET` when `!responseDetails.userid`). Also if a logged-in user passes `username`, `userid` is omitted. | High |
| SEC-06 | `src/app/api/quiz/route.js:537-543` | **`GET /api/quiz?id=...` without `filter=view` returns `correct_answers` and `reason` to any visitor on public quizzes.** | High |
| SEC-07 | `src/app/api/auth/[...nextauth]/route.js:49-59`, `src/app/api/login/route.js:44-57`, `src/app/api/user/route.js:80-84`, `src/app/api/verifytoken/route.js:32` | **Full Mongoose `User` document (including `password` bcrypt hash) is embedded inside the JWT payload** and exposed to client JS (`session.accessToken` and `localStorage.authToken`). | Critical |
| SEC-08 | `src/app/api/auth/[...nextauth]/route.js:32-47` | **Unverified email account takeover:** OAuth sign-in auto-links accounts by `user.email` without verifying whether the OAuth provider verified the email (`email_verified`). | Critical |
| SEC-09 | `src/middleware.js:5-51` | **Broken auth middleware:** Only checks `Boolean(cookieStore.get('token')?.value)` without verifying JWT signature or expiry. Any forged cookie `token=anything` unlocks `/dashboard/*`. Also `matcher` omits static files (`/manifest.json`, `/logo.png`, etc.), redirecting them to `/login`. | Critical |
| SEC-10 | `src/app/api/auth/[...nextauth]/route.js:54-57`, `src/app/api/login/route.js:54-57` | Auth cookies lack `secure` (in prod), `sameSite: 'lax'`, and `path: '/'`. `localStorage` also stores bearer JWT (XSS exposure). | High |
| SEC-11 | `src/app/api/quiz/search/route.js:25-35` | **ReDoS / NoSQL regex injection:** `searchTerm` is passed raw into MongoDB `$regex` without escaping regex metacharacters; `page` and `limit` are unvalidated/unbounded. | High |
| SEC-12 | `src/app/api/user/any/route.js:7-33`, `src/app/api/user/public/[id]/route.js:21` | **PII leak:** Public/unauthenticated endpoints expose user `email` addresses. `/api/user/any` lacks ObjectId validation and authentication. | High |
| SEC-13 | `src/app/dashboard/quiz/[quizid]/view/page.js:129-136,247`, `src/app/dashboard/quiz/create/page.js:316`, `src/app/dashboard/quiz/[quizid]/edit/page.js:334` | **XSS anti-patterns:** `dangerouslySetInnerHTML` used for result summary; raw server messages interpolated into `jquery-confirm` HTML strings. | Medium |
| SEC-14 | `src/app/api/login/route.js:30-41`, `src/app/api/send-reset-otp/route.js:48-55`, `src/app/api/register/route.js:17-19` | **User enumeration** via distinct messages/statuses (`Email doesn't exists`, `No accounts with this email`, `User already exists`). | Medium |
| SEC-15 | `src/app/api/register/route.js`, `src/app/(auth)/login/page.js`, `src/app/(auth)/register/page.js` | No server-side password complexity/strength policy; email validation uses regex (`\.\w{2,3}` documented in README, manual regex in client) instead of `zod` email + normalization. | High |
| SEC-16 | All API routes & `next.config.mjs` | Missing rate limiting (AI routes, auth routes, OTP routes), missing CSRF origin verification on cookie mutations, missing security headers (CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), no startup env validation, raw `error.message` / Mongoose error objects leaked to clients. | High |
| SEC-17 | `src/utils/eruda.js`, `package.json`, `.env.local` | `eruda.js` embeds third-party `//cdn.jsdelivr.net/npm/eruda`. `.env.local` uses a 10-char `JWT_SECRET` (very weak) and `GEMINI_API_KEY` currently returns `API_KEY_INVALID` (`400`). No secrets found committed in `src/`, though `fittrackdesk@gmail.com` is hardcoded in `send-reset-otp/route.js`. | Medium |

---

## 4. Data Model, Database & Status Code Issues

1. **`src/utils/db.js`:** Uses CommonJS `require`/`module.exports`, checks only `mongoose.connections[0].readyState` (not serverless-safe `globalThis` connection/promise caching), has no connection failure handling, and README still references deprecated `useNewUrlParser`/`useUnifiedTopology`.
2. **`src/models/quiz.js`:** `Quiz.userid` is `type: String` instead of `mongoose.Schema.Types.ObjectId` ref `'User'`; `Quiz` has **zero indexes** on `userid`, `visibility`, `createdAt`, or `category`. `description` `maxlength: 1000` conflicts with route validation allowing `5000` chars (`POST /api/quiz` fails Mongoose save when AI/user description exceeds 1000 chars!).
3. **`src/models/response.js`:** `userid` and `quizid` are `String` instead of `ObjectId` refs; no indexes on `quizid`, `userid`, `createdAt`.
4. **`src/models/user.js`:** `password` is `required: true` even for OAuth users (forcing dummy random passwords); no `emailVerified`, `oauthProviders`/accounts, gamification, or normalized email index config.
5. **`src/models/otp.js`:** Stores OTP as plaintext `Number`, no TTL index for automatic expiration, no `purpose` (`verify_email` vs `reset_password`), no `attempts` counter.
6. **Inconsistent/incorrect HTTP status codes everywhere:**
   - Unauthenticated requests return `400` (`api/verifytoken`, `api/user` GET, `api/quiz/edit/[id]` GET, `api/quiz/edit/add/questions`, `api/password/[action]`) or `403` (`api/quiz` POST, `api/quiz/all`, `api/quiz/response/all`, `api/user` POST) instead of `401`.
   - Invalid input / missing fields return `403` (`api/feedback`, `api/quiz` DELETE, `api/quiz/edit/[id]` PUT, `api/quiz/response` POST, `api/quiz/response/all`) or `401` (`api/send-reset-otp`, `api/user` POST) or `404` (`api/quiz` DELETE) instead of `400`/`422`.
   - Failed `DELETE /api/quiz` returns `201` (`No quiz deleted`) instead of `404`.
   - Empty `GET /api/quiz/all` and `GET /api/quiz/response/all` return `404` instead of `200` with `[]`, causing noisy 404 errors in the browser console.

---

## 5. Performance, UX & Accessibility Issues

### Performance
- **Heavy bundle bloat:** `jquery` (`3.7.1`) + `jquery-confirm` (`3.3.4`), `react-confirm-alert`, `@mui/material` + `@mui/x-charts` + `@emotion/react` + `@emotion/styled`, `styled-components`, `gsap`, `@react-spring/shared`, `natural` (triggers `webworker-threads` webpack warning).
- **N+1 queries:** `src/app/api/quiz/all/route.js` runs `Response.countDocuments` per quiz; `src/app/api/quiz/response/all/route.js` runs `User.findById` / `Quiz.findById` inside `.map()`.
- **Duplicate API requests:** `src/app/dashboard/page.js` calls `/api/quiz/all` twice on load.
- **Unpaginated queries:** `/api/quiz/all`, `/api/quiz/response/all`, and `/api/user/public/[id]` return unbounded result sets without `.lean()` or pagination.
- **Client-side interval thrashing:** `view/page.js` recreates countdown `setInterval` every second.

### UX & Accessibility (a11y)
- **Duplicate DOM IDs:** `src/components/quizButton.js` renders `<dialog id="deleting">` inside every quiz card.
- **Invalid DOM nesting / JSX:**
  - `src/app/dashboard/quiz/response/[id]/page.js:224,234` nests `<p>` inside `<p>` (React hydration warning).
  - `src/app/dashboard/quiz/create/page.js:639` uses `class=` instead of `className=`.
  - Duplicate `"night"` entry in `themes` array in `create/page.js` and `edit/page.js`.
  - Uncontrolled→controlled input warnings (`checked={selectedAnswers[q._id]?.includes(id)}` without `?? false`; `value={question.correct_answers[0] ?? ''}`).
- **Accessibility:**
  - Icon-only buttons in `Header.js`, `quizButton.js`, `socialSignin.js`, `edit/page.js`, and `profile/page.js` lack `aria-label`s.
  - Clickable non-button elements (`<FaRegCircleQuestion onClick>`, `<AiOutlineMinusCircle onClick>`, `<a onClick>` without `href` or `role="tab"` in `user/[id]/page.js`, `<label onClick>` toggling settings).
  - Missing `<meta>` / OpenGraph per public quiz, missing custom `not-found.js` / `error.js`, low-contrast `text-gray-400` on `bg-black/60` or `text-base-1000` (invalid daisyUI token!).
- **Broken table empty state:** `myresponses/page.js` and `responses/page.js` show `"Loading..."` when `responses.length === 0` after load completes.
- **Next.js 14+/15+ readiness:** `cookies()`, `headers()`, and dynamic `params` in Next.js 15+ are asynchronous; `viewport` in `metadata` export is deprecated. `next@13.5.6` has mismatched `eslint-config-next@14.2.5`.

---

## 6. Dead Code & Repository Hygiene

- **Large binary / junk files tracked in Git:**
  - `src.zip` (102 KB zip of `src/`).
  - `tmp/behance-64b53cba52f5f-0atmdc7d.jpg` and `tmp/behance-64b53cba52f5f-p4b1w63p.jpg` (~3.2 MB).
- **Firebase Hosting leftover files** (project deploys on Vercel):
  - `.github/workflows/firebase-hosting-merge.yml`
  - `.github/workflows/firebase-hosting-pull-request.yml`
  - `public/index.html` and `public/404.html`
- **Dead / commented-out code:**
  - `src/middleware/verifyJwt.js` (unused Express middleware).
  - `src/utils/redisClient.js` (entirely commented out).
  - `src/app/api/redis/route.js` (entirely commented out).
  - `src/utils/eruda.js` (unused remote debug script).
  - Commented-out `extractJson` and Gemini key rotation blocks in `api/quiz/route.js` and `api/quiz/edit/add/questions/route.js`.
  - Unused imports across files (`set` in `api/quiz/route.js`, `axios` in `edit/add/questions/route.js`, `useSession` in `logout.js`, `useRouter`/`usePathname`/`addPath` in several pages, `useState` in `feedback/page.js`, `dynamic` in `create/page.js` and `edit/page.js`, etc.).
- **Documentation issues:**
  - `README.md` reference links (lines 775–779) end with stray trailing backslashes (`https://nextjs.org/docs\`).
  - `README.md` contains outdated/contradictory code snippets (e.g., `HARM_CATEGORY_UNSAFE_CONTENT`, `useNewUrlParser`, `GAMIL_APP_PASSWORD`, `jquery-confirm`).
  - Missing `.env.example`, `CHANGELOG.md`, `DESIGN.md`, `BUG_REPORT.md`, and migration scripts.
