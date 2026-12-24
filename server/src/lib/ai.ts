import { Difficulty } from '@prisma/client';
import { z } from 'zod';
import { env } from '../config/env';
import { AppError } from './errors';

export const generatedQuestionSchema = z.object({
  prompt: z.string().trim().min(5, 'Question prompt is too short').max(1000),
  options: z
    .array(z.string().trim().min(1, 'Option cannot be empty').max(400))
    .length(4, 'Each question must have exactly 4 options')
    .refine(
      (opts) => new Set(opts.map((o) => o.toLowerCase())).size === 4,
      'All 4 options must be distinct'
    ),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().max(1000).optional().default(''),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
});

export const generatedQuestionsPayloadSchema = z.object({
  questions: z.array(generatedQuestionSchema).min(1, 'AI returned no questions').max(10, 'Maximum 10 questions allowed'),
});

export type ValidatedAiQuestion = z.infer<typeof generatedQuestionSchema>;

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function validateAiQuestionsJson(rawText: string, fallbackDifficulty: Difficulty): ValidatedAiQuestion[] {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(extractJsonText(rawText));
  } catch {
    throw new AppError(502, 'AI returned invalid JSON. Please try generating again.', 'AI_INVALID_JSON');
  }

  // Allow either { questions: [...] } or a bare array [...]
  const normalized = Array.isArray(parsedJson) ? { questions: parsedJson } : parsedJson;
  const validated = generatedQuestionsPayloadSchema.safeParse(normalized);
  if (!validated.success) {
    const issue = validated.error.issues[0];
    throw new AppError(
      502,
      `AI response failed validation: ${issue?.message || 'expected 4 options and 1 correctIndex (0-3)'}`,
      'AI_VALIDATION_FAILED'
    );
  }

  return validated.data.questions.map((q) => ({
    ...q,
    difficulty: q.difficulty ?? fallbackDifficulty,
  }));
}

export interface GenerateMcqInput {
  courseTitle: string;
  topicTitle: string;
  topicDescription: string;
  difficulty: Difficulty;
  count: number;
  materialText?: string;
}

function buildPrompt(input: GenerateMcqInput): string {
  const sourceSection = input.materialText?.trim()
    ? `Reference study material:\n"""\n${input.materialText.trim().slice(0, 6000)}\n"""\nBase the questions strictly on this material when possible.`
    : `Use standard academic knowledge for the topic "${input.topicTitle}" in course "${input.courseTitle}".`;

  return `Generate exactly ${input.count} multiple-choice questions (MCQs) for university students.

Course: ${input.courseTitle}
Topic: ${input.topicTitle}
Topic description: ${input.topicDescription || 'N/A'}
Difficulty: ${input.difficulty}

${sourceSection}

Return ONLY valid JSON with this exact schema (no markdown, no commentary):
{
  "questions": [
    {
      "prompt": "Clear question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Short explanation of why the answer is correct.",
      "difficulty": "${input.difficulty}"
    }
  ]
}

Rules:
- Every question MUST have exactly 4 distinct non-empty options.
- correctIndex MUST be an integer 0, 1, 2, or 3 corresponding to the single correct option.
- Avoid "All of the above" or "None of the above".`;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AppError(504, 'AI provider timed out. Please try again with fewer questions.', 'AI_TIMEOUT');
    }
    throw new AppError(502, 'Could not reach the AI provider. Check your network and API configuration.', 'AI_NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
  }
}

export async function generateMcqsWithAi(input: GenerateMcqInput): Promise<ValidatedAiQuestion[]> {
  if (!env.AI_API_KEY) {
    throw new AppError(
      503,
      'AI generation is not configured. Set AI_API_KEY in server/.env (free tier Gemini or Groq key).',
      'AI_NOT_CONFIGURED'
    );
  }

  const prompt = buildPrompt(input);
  let rawText = '';

  if (env.AI_PROVIDER === 'gemini') {
    const model = encodeURIComponent(env.AI_MODEL || 'gemini-2.0-flash');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.AI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (res.status === 429) {
      throw new AppError(429, 'AI free-tier rate limit reached. Please wait a minute and try again.', 'AI_RATE_LIMIT');
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('Gemini API error:', res.status, errText.slice(0, 300));
      throw new AppError(502, `AI provider returned an error (${res.status}). Check AI_API_KEY and AI_MODEL.`, 'AI_PROVIDER_ERROR');
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } else {
    const defaultBaseUrl =
      env.AI_PROVIDER === 'groq' ? 'https://api.groq.com/openai/v1' : 'https://api.openai.com/v1';
    const defaultModel =
      env.AI_PROVIDER === 'groq' ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini';
    const baseUrl = (env.AI_BASE_URL || defaultBaseUrl).replace(/\/+$/, '');
    const res = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL || defaultModel,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.4,
        response_format: { type: 'json_object' },
      }),
    });

    if (res.status === 429) {
      throw new AppError(429, 'AI free-tier rate limit reached. Please wait a minute and try again.', 'AI_RATE_LIMIT');
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('OpenAI-compatible AI error:', res.status, errText.slice(0, 300));
      throw new AppError(502, `AI provider returned an error (${res.status}). Check AI_API_KEY, AI_BASE_URL, and AI_MODEL.`, 'AI_PROVIDER_ERROR');
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    rawText = data.choices?.[0]?.message?.content || '';
  }

  if (!rawText) {
    throw new AppError(502, 'AI returned an empty response. Please try again.', 'AI_EMPTY_RESPONSE');
  }

  return validateAiQuestionsJson(rawText, input.difficulty).slice(0, Math.min(input.count, 10));
}
