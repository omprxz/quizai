import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';
import mongoose from 'mongoose';

export async function generateMetadata({ params }) {
  const { quizid } = await params;
  if (!mongoose.isValidObjectId(quizid)) {
    return { title: 'Quiz' };
  }

  try {
    await connectDb();
    const quiz = await Quiz.findById(quizid)
      .select('title description visibility level category total_questions')
      .lean();

    if (!quiz || quiz.visibility !== 'public') {
      return {
        title: 'Private Quiz',
        description: 'Sign in to view this quiz on QuizAI.',
      };
    }

    const title = quiz.title || 'Quiz on QuizAI';
    const description = `${quiz.total_questions} questions • ${quiz.level} • ${quiz.description.slice(0, 140)}`;
    const ogUrl = `/api/og/quiz/${quizid}`;

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        type: 'article',
        images: [{ url: ogUrl, width: 1200, height: 630, alt: title }],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [ogUrl],
      },
    };
  } catch {
    return { title: 'Quiz' };
  }
}

export default function QuizViewLayout({ children }) {
  return children;
}
