export function buildQuizGenerationPrompts({
  title,
  description,
  total_questions,
  level,
  type,
  category,
  language,
  hasFiles,
}) {
  const systemPrompt = `You are QuizAI, an expert educational assessment designer.
Generate accurate, well-structured, factually verified quiz questions strictly in JSON matching the requested schema.

Rules:
1. Language: Write ALL question_text, options, reason, topic, and meta fields in ${language}.
2. Difficulty: Match the "${level}" difficulty level accurately.
3. Exact question count: Generate EXACTLY ${total_questions} questions in "quiz.questions".
4. Allowed question_type values: ${type.join(', ')}. Distribute types sensibly while respecting the exact total count.
5. For "single_correct": include 4 distinct options with integer ids (1, 2, 3, 4), plausible distractors, and EXACTLY 1 matching option id in "correct_answers".
6. For "multi_correct": include 4 to 5 options with integer ids (1..N), plausible distractors, and 2 or more matching option ids in "correct_answers".
7. For "subjective": set "options" to [] (empty array), put the concise model answer string as the single element in "correct_answers", and include a brief grading "rubric".
8. Every question MUST include a short, clear "reason" explaining why the answer is correct, and a short 1-3 word "topic" tag (e.g. "Thermodynamics", "SQL Joins") for study analytics.
9. Never create duplicate or near-duplicate questions. Ensure factual accuracy.
10. Output ONLY valid JSON with top-level key "quiz" containing "meta" ({ "title", "category", "description" }) and "questions".`;

  const payload = {
    description,
    total_questions,
    level,
    allowed_types: type,
    language,
    ...(title ? { preferred_title: title } : {}),
    ...(category ? { preferred_category: category } : {}),
    has_attached_files: hasFiles,
  };

  const prompt = `Create a quiz from the following specification${
    hasFiles ? ' and the attached study materials' : ''
  }:\n${JSON.stringify(payload, null, 2)}`;

  return { systemPrompt, prompt };
}

export function buildAddQuestionsPrompts({
  description,
  total_questions,
  level,
  type,
  language,
  oldQuestions = [],
}) {
  const systemPrompt = `You are QuizAI, an expert educational assessment designer.
Generate ${total_questions} NEW quiz questions strictly in JSON matching the quiz schema.
Language: ${language}. Difficulty: ${level}. Allowed types: ${type.join(', ')}.
CRITICAL: Do NOT duplicate or rephrase any of the existing questions listed in "existing_questions".
For single_correct/multi_correct, use 4 options with integer ids 1..4 and valid option ids in correct_answers.
For subjective, use options: [], 1 string model answer in correct_answers, and a concise rubric.
Include a concise "reason" and short "topic" tag for each question.
Output ONLY valid JSON with top-level key "quiz".`;

  const prompt = JSON.stringify(
    {
      topic_description: description,
      total_questions,
      level,
      allowed_types: type,
      language,
      existing_questions: oldQuestions.slice(0, 50),
    },
    null,
    2
  );

  return { systemPrompt, prompt };
}

export function buildStudyCoachPrompts({ quizTitle, language, wrongQuestions }) {
  const systemPrompt = `You are QuizAI Study Coach, a warm, encouraging tutor.
Analyze the student's mistakes, detect weak topics, explain each mistake simply and clearly in ${language}, and provide a memorable study tip.
Output ONLY valid JSON matching the schema: { "summary": string, "weakTopics": string[], "explanations": [{ "questionId": string, "questionText": string, "topic": string, "explanation": string, "tip": string }] }.`;

  const prompt = JSON.stringify(
    {
      quizTitle,
      language,
      incorrect_or_skipped: wrongQuestions,
    },
    null,
    2
  );

  return { systemPrompt, prompt };
}

export function buildSubjectiveGradingPrompts({ questionText, modelAnswer, rubric, studentAnswer, language }) {
  const systemPrompt = `You are an experienced educator grading a student's short-answer/essay response.
Score fairly on a 0 to 10 integer/decimal scale against the model answer and rubric.
Respond in ${language}.
Output ONLY valid JSON: { "score": number (0..10), "strengths": string[], "missingPoints": string[], "improvedAnswer": string, "feedback": string }.`;

  const prompt = JSON.stringify(
    {
      question: questionText,
      reference_answer: modelAnswer,
      rubric: rubric || 'Accuracy, completeness, and clarity of explanation.',
      student_answer: studentAnswer,
    },
    null,
    2
  );

  return { systemPrompt, prompt };
}
