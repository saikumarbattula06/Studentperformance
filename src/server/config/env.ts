import dotenv from 'dotenv';
import { z } from 'zod';

// Load .env.local first (Next.js convention), then fallback to .env
dotenv.config({ path: '.env.local' });
dotenv.config();

const isBuildPhase = process.env.NEXT_PHASE === 'phase-production-build';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CLIENT_URL: z.string().default('http://localhost:3000'),
  COOKIE_NAME: z.string().default('slpa_token'),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  AI_PROVIDER: z.enum(['gemini', 'openai', 'groq']).default('gemini'),
  AI_API_KEY: z.string().default(''),
  AI_MODEL: z.string().default('gemini-2.0-flash'),
  AI_BASE_URL: z.string().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success && !isBuildPhase) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.success
  ? parsed.data
  : {
      DATABASE_URL: process.env.DATABASE_URL || 'postgresql://placeholder:placeholder@localhost:5432/placeholder',
      JWT_SECRET: process.env.JWT_SECRET || 'build-phase-placeholder-secret-value',
      PORT: 3000,
      NODE_ENV: (process.env.NODE_ENV as 'development' | 'production' | 'test') || 'production',
      CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:3000',
      COOKIE_NAME: process.env.COOKIE_NAME || 'slpa_token',
      COOKIE_SECURE: process.env.COOKIE_SECURE === 'true',
      AI_PROVIDER: (process.env.AI_PROVIDER as 'gemini' | 'openai' | 'groq') || 'gemini',
      AI_API_KEY: process.env.AI_API_KEY || '',
      AI_MODEL: process.env.AI_MODEL || 'gemini-2.0-flash',
      AI_BASE_URL: process.env.AI_BASE_URL || '',
    };
