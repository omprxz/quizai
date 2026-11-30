import Link from 'next/link';
import { User, ClipboardList, MessageSquare, Trash2, Layers } from 'lucide-react';

const ITEMS = [
  { href: '/dashboard/settings/profile', label: 'My Profile & Gamification', icon: User },
  { href: '/dashboard/quiz/myresponses', label: 'My Quiz Attempts', icon: ClipboardList },
  { href: '/dashboard/flashcards', label: 'Spaced-Repetition Flashcards', icon: Layers },
  { href: '/feedback', label: 'Send Feedback', icon: MessageSquare },
  { href: '/dashboard/settings/delete-account', label: 'Delete Account', icon: Trash2, danger: true },
];

export default function SettingsPage() {
  return (
    <main className="max-w-md mx-auto px-4 py-10">
      <div className="card bg-base-100 border border-base-300 rounded-2xl p-6 shadow-sm space-y-4">
        <h1 className="text-2xl font-bold text-center">Settings</h1>
        <div className="space-y-2">
          {ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border border-base-300 hover:bg-base-200 transition-colors text-sm font-medium ${
                  item.danger ? 'text-error border-error/30 hover:bg-error/10' : ''
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </main>
  );
}
