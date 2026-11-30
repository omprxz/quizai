import { z } from 'zod';
import mongoose from 'mongoose';

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Please enter a valid email address'));

export const objectIdSchema = z
  .string()
  .refine((val) => mongoose.isValidObjectId(val), 'Invalid identifier');

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: emailSchema,
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
});

export const resetRequestSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  email: emailSchema,
  otp: z.string().trim().min(4, 'Verification code is required').max(64),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const modifyPasswordSchema = z.object({
  password: z.string().min(1, 'Current password is required').max(128),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    email: emailSchema.optional(),
    leaderboardOptIn: z.boolean().optional(),
    image: z.string().trim().max(500000).nullable().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.email !== undefined ||
      data.leaderboardOptIn !== undefined ||
      data.image !== undefined,
    { message: 'At least one field must be provided' }
  );

export const quizGenerateInputSchema = z.object({
  title: z.string().trim().max(250).optional().default(''),
  description: z.string().trim().max(5000).optional().default(''),
  total_questions: z.coerce.number().int().min(1).max(30),
  visibility: z.enum(['public', 'private']).default('public'),
  level: z.string().trim().min(1).max(40).default('Medium'),
  type: z
    .array(z.enum(['single_correct', 'multi_correct', 'subjective']))
    .min(1)
    .default(['single_correct']),
  category: z.string().trim().max(80).optional().default(''),
  duration: z.union([z.coerce.number().int().min(30).max(36000), z.null()]).optional().default(null),
  passing_score: z.union([z.coerce.number().min(0).max(100), z.null()]).optional().default(null),
  language: z.string().trim().min(1).max(50).default('English'),
  shuffle_question: z.boolean().default(false),
  shuffle_option: z.boolean().default(false),
  theme: z.string().trim().max(40).default('quizai'),
});

export const quizUpdateSchema = z.object({
  title: z.string().trim().min(1, 'Title cannot be empty').max(250),
  description: z.string().trim().min(1).max(5000),
  visibility: z.enum(['public', 'private']),
  level: z.string().trim().min(1).max(40),
  category: z.string().trim().max(80).optional().default('general_knowledge'),
  duration: z.union([z.coerce.number().int().min(30).max(36000), z.null()]).optional().default(null),
  passing_score: z.union([z.coerce.number().min(0).max(100), z.null()]).optional().default(null),
  language: z.string().trim().min(1).max(50),
  shuffle_question: z.boolean(),
  shuffle_option: z.boolean(),
  theme: z.string().trim().min(1).max(40),
  questions: z
    .array(
      z.object({
        _id: z.string().optional(),
        question_type: z.enum(['single_correct', 'multi_correct', 'subjective']),
        question_text: z.string().trim().min(1).max(2000),
        options: z
          .array(
            z.object({
              _id: z.string().optional(),
              id: z.coerce.number().int().positive(),
              text: z.string().trim().min(1).max(1000),
            })
          )
          .optional()
          .default([]),
        correct_answers: z.array(z.union([z.number(), z.string()])).default([]),
        reason: z.string().max(2000).optional().default(''),
        topic: z.string().max(120).optional().default(''),
        rubric: z.string().max(1000).optional().default(''),
      })
    )
    .min(1)
    .max(50),
});

export const responseSubmitSchema = z.object({
  quizid: objectIdSchema,
  username: z.string().trim().max(100).optional(),
  selectedAnswers: z.record(z.string(), z.array(z.union([z.number(), z.string()]))).default({}),
  timeTaken: z.coerce.number().int().min(0).max(86400).default(0),
  questionTimings: z.record(z.string(), z.coerce.number().min(0).max(3600)).optional().default({}),
});

export const feedbackSchema = z.object({
  name: z.string().trim().max(100).optional(),
  email: emailSchema.optional(),
  category: z.string().trim().min(1, 'Category is required').max(100),
  message: z.string().trim().min(3, 'Message must be at least 3 characters').max(2000),
});
