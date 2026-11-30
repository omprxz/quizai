import { Inter, Plus_Jakarta_Sans, Noto_Sans_Devanagari } from 'next/font/google';
import '@/styles/globals.css';
import { Toaster } from 'react-hot-toast';
import Authprovider from '@/components/Authprovider/Authprovider';
import Header from '@/components/Header';
import ScrollToTop from '@/components/ScrollToTop';
import { Analytics } from '@vercel/analytics/react';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: ['400', '500', '700'],
  variable: '--font-devanagari',
  display: 'swap',
  preload: false,
});

const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

export const metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: 'QuizAI — Smart AI Quiz Generator & Study Coach',
    template: '%s | QuizAI',
  },
  description:
    'Generate AI quizzes from prompts, PDFs, and images, host live quiz rooms, master weak topics with an AI Study Coach, and retain knowledge with SM-2 flashcards.',
  keywords: ['AI Quiz Generator', 'Quiz Maker', 'Live Quiz Room', 'Study Coach', 'Flashcards'],
  manifest: '/manifest.json',
  openGraph: {
    title: 'QuizAI — Smart AI Quiz Generator & Study Coach',
    description:
      'Generate AI quizzes from prompts, PDFs, and images, host live quiz rooms, and master weak topics.',
    type: 'website',
    images: ['/logo256.png'],
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#4F46E5',
};

export default function RootLayout({ children }) {
  const enableVercelAnalytics = process.env.VERCEL === '1';

  return (
    <html
      lang="en"
      data-theme="quizai"
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${plusJakarta.variable} ${notoDevanagari.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-base-200 text-base-content antialiased">
        <Authprovider>
          <ScrollToTop />
          {enableVercelAnalytics && <Analytics />}
          <Toaster position="top-center" />
          <Header />
          <div className="pb-24 md:pb-12">{children}</div>
        </Authprovider>
      </body>
    </html>
  );
}
