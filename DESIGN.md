# QuizAI Design System (`DESIGN.md`)

## 1. Brand & Vibe
**Personality:** *Smart, playful, focused.*  
QuizAI feels like a modern study companion and game studio combined — approachable and motivating for students, yet crisp, structured, and trustworthy for teachers.

## 2. Color System (WCAG AA Compliant)

### Light Theme (`quizai`)
| Token | Hex | Usage |
|-------|-----|-------|
| `--primary` | `#4F46E5` (Indigo 600) | Primary CTAs, active tabs, progress rings |
| `--primary-content` | `#FFFFFF` | Text on primary |
| `--secondary` | `#0F766E` (Teal 700) | Study coach, live room accents, streaks (5.47:1 contrast) |
| `--accent` | `#F59E0B` (Amber 500) | XP badges, highlights, timers |
| `--neutral` | `#1E293B` (Slate 800) | Secondary buttons, dark surfaces |
| `--base-100` | `#FFFFFF` | Card and sheet backgrounds |
| `--base-200` | `#F8FAFC` | Page canvas background |
| `--base-300` | `#E2E8F0` | Hairline borders and dividers |
| `--base-content` | `#0F172A` | Primary body copy (16:1 contrast on `#FFFFFF`) |
| `--success` | `#15803D` | Correct answers, pass states |
| `--warning` | `#B45309` | Skipped questions, caution alerts |
| `--error` | `#B91C1C` | Wrong answers, destructive actions |

### Dark Theme (`quizai-dark`)
| Token | Hex | Usage |
|-------|-----|-------|
| `--primary` | `#818CF8` (Indigo 400) | Primary CTAs and highlights |
| `--primary-content` | `#0F172A` | Text on primary |
| `--secondary` | `#2DD4BF` (Teal 400) | Coach & live room accents |
| `--accent` | `#FBBF24` (Amber 400) | XP & streaks |
| `--base-100` | `#111827` | Elevated card surface |
| `--base-200` | `#0B0F19` | App canvas |
| `--base-300` | `#1F2937` | Borders and dividers |
| `--base-content` | `#F8FAFC` | Body copy |

Also preserved for per-quiz theming: `autumn`, `night`, `light`, `dark`, `coffee`, `corporate`, `retro`, `black`, `valentine`.

## 3. Typography
- **Display / Headings:** `Plus Jakarta Sans` (`--font-display`), tight tracking (`-0.02em`), weights `600`–`800`.
- **Body / UI:** `Inter` (`--font-sans`), readable `1.5` line height.
- **Devanagari / Hindi Support:** `Noto Sans Devanagari` (`--font-devanagari`) loaded via `next/font/google` and included in the font fallback stack so multilingual quizzes render crisply without system fallback shifts.

## 4. Spacing, Radius & Elevation
- **Spacing scale:** 4px base (`4, 8, 12, 16, 24, 32, 48, 64`).
- **Border radius:** Cards `1rem` (`rounded-2xl`), inputs/buttons `0.75rem` (`rounded-xl`), pills `9999px` (`rounded-full`).
- **Elevation:** Subtle `1px solid base-300` borders paired with soft shadows (`shadow-sm`, `shadow-md`) instead of heavy drop shadows or unreadable glass overlays.

## 5. Iconography & Motion
- **Icons:** `lucide-react` exclusively (consistent 1.75px stroke, `16px` inline / `20px` buttons / `24px` headers), plus official brand SVGs for OAuth buttons.
- **Motion:** Subtle transitions (`150ms–250ms cubic-bezier(0.16, 1, 0.3, 1)`). Respects `@media (prefers-reduced-motion: reduce)` by disabling transitions and animations automatically.

## 6. Shared Component Primitives (`src/components/ui/index.js`)
`Card`, `Modal`, `Badge`, `SkeletonCard`, `EmptyState`, `ScoreRing`, `ConfirmDialog`.
