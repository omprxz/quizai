'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  LayoutDashboard,
  Search,
  Layers,
  Trophy,
  Radio,
  Sun,
  Moon,
  LogOut,
  Settings,
  User as UserIcon,
  ClipboardList,
  MessageSquare,
} from 'lucide-react';
import useLogout from '@/utils/logout';

const SearchOverlay = dynamic(() => import('@/components/SearchOverlay'), {
  ssr: false,
});

export default function Header() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const { logOut, loggingOut } = useLogout();

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, setTheme] = useState('quizai');
  const menuRef = useRef(null);

  useEffect(() => {
    const saved = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const initial =
      saved === 'quizai-dark' || saved === 'night'
        ? 'quizai-dark'
        : saved || (prefersDark ? 'quizai-dark' : 'quizai');
    document.documentElement.setAttribute('data-theme', initial);
    const id = setTimeout(() => setTheme(initial), 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const toggleTheme = () => {
    const next = theme === 'quizai-dark' ? 'quizai' : 'quizai-dark';
    setTheme(next);
    localStorage.setItem('theme', next);
    document.documentElement.setAttribute('data-theme', next);
  };

  if (pathname === '/' || pathname.startsWith('/room/') || pathname.startsWith('/webhooks')) {
    return null;
  }

  const isAuthenticated = status === 'authenticated' && Boolean(session?.user);

  return (
    <>
      {searchOpen && (
        <SearchOverlay isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
      )}

      <header className="sticky top-0 z-40 w-full bg-base-100/90 backdrop-blur border-b border-base-300 print:hidden">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <Link
            href={isAuthenticated ? '/dashboard' : '/'}
            className="flex items-center shrink-0"
            aria-label="QuizAI Home"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="QuizAI"
              className="h-9 w-auto object-contain"
            />
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
            {isAuthenticated && (
              <>
                <Link
                  href="/dashboard"
                  className={`btn btn-ghost btn-sm gap-1.5 ${pathname === '/dashboard' ? 'btn-active' : ''}`}
                >
                  <LayoutDashboard className="h-4 w-4" /> Dashboard
                </Link>
                <Link
                  href="/dashboard/flashcards"
                  className={`btn btn-ghost btn-sm gap-1.5 ${pathname.startsWith('/dashboard/flashcards') ? 'btn-active' : ''}`}
                >
                  <Layers className="h-4 w-4" /> Flashcards
                </Link>
              </>
            )}
            <Link
              href="/leaderboard"
              className={`btn btn-ghost btn-sm gap-1.5 ${pathname.startsWith('/leaderboard') ? 'btn-active' : ''}`}
            >
              <Trophy className="h-4 w-4" /> Leaderboard
            </Link>
            <Link
              href="/room"
              className={`btn btn-ghost btn-sm gap-1.5 ${pathname.startsWith('/room') ? 'btn-active' : ''}`}
            >
              <Radio className="h-4 w-4" /> Live Room
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search public quizzes"
              className="btn btn-ghost btn-sm btn-circle"
            >
              <Search className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'quizai-dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="btn btn-ghost btn-sm btn-circle"
            >
              {theme === 'quizai-dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {isAuthenticated ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-label={`${session.user.name || 'User'} — account menu`}
                  aria-expanded={menuOpen}
                  className="btn btn-ghost btn-sm gap-2 px-2"
                >
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-full bg-primary/15 text-primary font-bold flex items-center justify-center text-xs overflow-hidden"
                  >
                    {session.user.image ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={session.user.image}
                        alt={session.user.name || 'User'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      session.user.name?.[0]?.toUpperCase() || 'U'
                    )}
                  </span>
                  <span className="hidden sm:inline max-w-[120px] truncate text-sm font-medium">
                    {session.user.name}
                  </span>
                </button>

                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-52 bg-base-100 border border-base-300 rounded-2xl shadow-lg p-2 space-y-1 z-50">
                    <Link
                      href="/dashboard/settings/profile"
                      prefetch={false}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-base-200 text-sm"
                    >
                      <UserIcon className="h-4 w-4" /> Profile &amp; Gamification
                    </Link>
                    <Link
                      href="/dashboard/quiz/myresponses"
                      prefetch={false}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-base-200 text-sm"
                    >
                      <ClipboardList className="h-4 w-4" /> My Attempts
                    </Link>
                    <Link
                      href="/dashboard/settings"
                      prefetch={false}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-base-200 text-sm"
                    >
                      <Settings className="h-4 w-4" /> Settings
                    </Link>
                    <Link
                      href="/feedback"
                      prefetch={false}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-base-200 text-sm"
                    >
                      <MessageSquare className="h-4 w-4" /> Feedback
                    </Link>
                    <div className="divider my-0.5" />
                    <button
                      type="button"
                      onClick={logOut}
                      disabled={loggingOut}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-error/10 text-error text-sm w-full text-left"
                    >
                      <LogOut className="h-4 w-4" /> {loggingOut ? 'Signing out...' : 'Sign out'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link href="/login" className="btn btn-ghost btn-sm">
                  Sign in
                </Link>
                <Link href="/register" className="btn btn-primary btn-sm">
                  Get started
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile bottom bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-base-100/95 backdrop-blur border-t border-base-300 flex justify-around items-center h-14 print:hidden"
      >
        <Link
          href={isAuthenticated ? '/dashboard' : '/'}
          className="flex flex-col items-center justify-center text-[11px] gap-0.5 px-3 py-1"
          aria-label={isAuthenticated ? 'Home Dashboard' : 'Home'}
        >
          <LayoutDashboard className="h-5 w-5" />
          <span>Home</span>
        </Link>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex flex-col items-center justify-center text-[11px] gap-0.5 px-3 py-1"
          aria-label="Search quizzes"
        >
          <Search className="h-5 w-5" />
          <span>Search</span>
        </button>
        <Link
          href="/room"
          className="flex flex-col items-center justify-center text-[11px] gap-0.5 px-3 py-1"
          aria-label="Live Room"
        >
          <Radio className="h-5 w-5" />
          <span>Live</span>
        </Link>
        {isAuthenticated && (
          <Link
            href="/dashboard/flashcards"
            className="flex flex-col items-center justify-center text-[11px] gap-0.5 px-3 py-1"
            aria-label="Cards Flashcards"
          >
            <Layers className="h-5 w-5" />
            <span>Cards</span>
          </Link>
        )}
      </nav>
    </>
  );
}
