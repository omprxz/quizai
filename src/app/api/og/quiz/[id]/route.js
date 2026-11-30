import mongoose from 'mongoose';
import { ImageResponse } from 'next/og';
import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';

export async function GET(req, context) {
  const { id } = await context.params;
  let title = 'QuizAI Challenge';
  let subtitle = 'Test your knowledge with AI-crafted questions';

  if (mongoose.isValidObjectId(id)) {
    try {
      await connectDb();
      const quiz = await Quiz.findById(id)
        .select('title level language total_questions visibility')
        .lean();
      if (quiz && quiz.visibility === 'public') {
        title = quiz.title || title;
        subtitle = `${quiz.total_questions} Questions • ${quiz.level} • ${quiz.language}`;
      }
    } catch {
      // Fallback to default card
    }
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px',
          background: 'linear-gradient(135deg, #4F46E5 0%, #0D9488 100%)',
          color: '#FFFFFF',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ fontSize: 28, fontWeight: 700, opacity: 0.9 }}>QuizAI</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ fontSize: 54, fontWeight: 800, lineHeight: 1.15 }}>{title.slice(0, 90)}</div>
          <div style={{ fontSize: 26, opacity: 0.9 }}>{subtitle}</div>
        </div>
        <div style={{ fontSize: 22, opacity: 0.85 }}>Take this quiz • Earn XP • Unlock Study Coach</div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
