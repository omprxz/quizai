import Link from 'next/link';
import {
  Sparkles,
  Brain,
  Radio,
  Layers,
  BarChart3,
  CheckCircle2,
  ArrowRight,
  Trophy,
} from 'lucide-react';
import QuickRoomJoin from '@/components/QuickRoomJoin';

const FEATURES = [
  {
    icon: Sparkles,
    title: 'Multi-Provider AI Quiz Studio',
    desc: 'Turn prompts, PDFs, or lecture screenshots into verified single-choice, multi-select, and rubric-graded questions.',
  },
  {
    icon: Brain,
    title: 'AI Study Coach',
    desc: 'Pinpoints your weak topics after every attempt, explains mistakes clearly, and generates a one-click revision quiz.',
  },
  {
    icon: Radio,
    title: 'Live Quiz Rooms',
    desc: 'Host Kahoot-style live games with room codes and QR invites. Players join with a nickname — no account needed.',
  },
  {
    icon: Layers,
    title: 'Spaced-Repetition Flashcards',
    desc: 'Missed questions automatically turn into SM-2 flashcards with daily due reviews, XP, streaks, and badges.',
  },
  {
    icon: CheckCircle2,
    title: 'AI Subjective Grading',
    desc: 'Written answers receive 0–10 rubric scores, strengths, missing points, and teacher score overrides.',
  },
  {
    icon: BarChart3,
    title: 'Creator Analytics & Export',
    desc: 'Track pass rates, hardest questions, and score distributions. Share via QR/embed or export CSV & PDF.',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-base-200 text-base-content">
      <header className="sticky top-0 z-40 bg-base-100/90 backdrop-blur border-b border-base-300">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center shrink-0" aria-label="QuizAI Home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="QuizAI"
              className="h-9 w-auto object-contain"
            />
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-base-content/80">
            <a href="#features" className="hover:text-primary">Features</a>
            <Link href="/leaderboard" className="hover:text-primary inline-flex items-center gap-1">
              <Trophy className="h-4 w-4" /> Leaderboard
            </Link>
            <Link href="/room" className="hover:text-primary inline-flex items-center gap-1">
              <Radio className="h-4 w-4" /> Live Room
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link href="/login" className="btn btn-ghost btn-sm">Sign in</Link>
            <Link href="/register" className="btn btn-primary btn-sm">Get Started</Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden py-16 md:py-24 px-4">
          <div className="max-w-5xl mx-auto text-center space-y-6">
            <span className="badge badge-primary badge-outline px-4 py-3 font-medium">
              Smart &bull; Playful &bull; Focused
            </span>
            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight leading-tight">
              Generate, Host &amp; Master Quizzes with{' '}
              <span className="text-primary">AI Study Coaching</span>
            </h1>
            <p className="max-w-2xl mx-auto text-base md:text-lg text-base-content/75">
              Build rigorous assessments from notes, PDFs, or images in seconds. Host live multiplayer
              quiz rooms, grade essays with rubrics, and retain knowledge through SM-2 flashcards.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link href="/register" className="btn btn-primary btn-lg gap-2 rounded-xl">
                Start Creating Free <ArrowRight className="h-5 w-5" />
              </Link>
              <Link href="/dashboard" className="btn btn-outline btn-lg rounded-xl">
                Open Dashboard
              </Link>
            </div>

            {/* Quick Live Room Join Bar */}
            <QuickRoomJoin />
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="py-16 px-4 max-w-7xl mx-auto">
          <div className="text-center mb-12 space-y-2">
            <h2 className="text-3xl font-bold">Everything educators and learners need</h2>
            <p className="text-base-content/70">
              Built for fast study sessions, classroom competitions, and deep mastery.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <article
                  key={f.title}
                  className="card bg-base-100 border border-base-300 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-4">
                    <Icon className="h-6 w-6" />
                  </div>
                  <h3 className="text-lg font-bold mb-2">{f.title}</h3>
                  <p className="text-sm text-base-content/75 leading-relaxed">{f.desc}</p>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-base-300 bg-base-100 py-8 px-4 mt-12">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-base-content/70">
          <p>&copy; {new Date().getFullYear()} QuizAI. Built for modern learning.</p>
          <div className="flex items-center gap-4">
            <Link href="/feedback" className="hover:text-primary">Feedback</Link>
            <Link href="/leaderboard" className="hover:text-primary">Leaderboard</Link>
            <Link href="/login" className="hover:text-primary">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
