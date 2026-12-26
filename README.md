# EduIntelligence AI — Enterprise AI-Powered LMS & Student Performance Analytics

An enterprise-grade, database-driven Learning Management System (LMS) and performance analytics platform featuring three role-isolated portals (**Admin**, **Instructor**, **Student**), an advanced versioned question bank, document intelligence (PDF/DOCX/PPTX/TXT), RAG AI learning assistant, adaptive practice engine, personalized study planner, explainable at-risk detection, gamification, certificates, and audit logging.

---

## Key Features

### Admin Portal (`/admin/login`)
- Global dashboard with real-time PostgreSQL counts
- User management (CRUD, filters, self-deactivation/demotion guards, bulk CSV import)
- Course management, instructor assignments, student enrollments
- Institutions, Departments, Academic Years & Semesters management
- Platform-wide announcements & immutable Audit Logs
- Reports with interactive preview, CSV export (formula-injection protected), and PDF export

### Instructor Portal (`/instructor/login`)
- Scoped dashboard with course KPIs, weak topics (`<50%`), and student performance
- **Centralized Question Bank** (`/instructor/question-bank`): search, multi-tag AND filtering, duplicate detection with configurable threshold, version history with side-by-side compare & restore, bulk CSV import/export with inline error correction, random selection by difficulty distribution, bulk reuse with immutable published assessment snapshots, clone-as-draft workflow, and Recharts analytics
- **Document Intelligence** (`/instructor/documents`): PDF/DOCX/PPTX/TXT upload with magic-byte verification, SHA-256 checksum, extraction, RAG chunking, auto-summarization, key concepts, and AI MCQ draft generation
- **AI Answer Explanations** (`/instructor/explanations`): draft → approve/reject workflow gated behind assessment result release
- **AI Exam Paper Generator** (`/instructor/exam-generator`): balanced multi-version draft papers (Set A/B/C) from approved questions
- **Course Analytics & Explainable At-Risk Detection** (`/instructor/analytics`)
- **Reports (CSV & PDF)** and Course Announcements

### Student Portal (`/login`)
- Personalized dashboard with released score trends, topic-wise progress, and weak-topic (`<50%`) recommendations
- Course materials & timed examinations (server-synced timer, autosave, atomic idempotent grading, hidden answers/scores until instructor release)
- **Adaptive Practice Engine** (`/student/practice`): dynamic difficulty adjustment (`EASY ↔ MEDIUM ↔ HARD`) strictly isolated from graded exams
- **AI Personalized Study Planner** (`/student/study-planner`): PII-free 7-day study schedule grounded in released scores & materials
- **RAG AI Learning Assistant** (`/student/ai-assistant`): course-scoped chat grounded in uploaded course documents with source page citations
- **Gamification & Certificates** (`/student/achievements`, `/student/leaderboard`): idempotent learning points, daily streaks, badges, privacy-safe leaderboards, and downloadable PDF completion certificates
- **Notifications & Preferences** (`/student/notifications`)

---

## Technology Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Lucide React, Recharts
- **Backend**: Node.js, Express 4, TypeScript, Zod, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `multer`, `pdf-parse`, `mammoth`, `jszip`, `pdfkit`
- **Database**: Neon PostgreSQL (PG 18) + Prisma ORM (`6.x`)
- **AI Providers**: Google Gemini, OpenAI, Groq (configurable via `AI_PROVIDER` + graceful extractive/deterministic fallback when no API key is configured)
- **Testing**: Node.js native test runner (`tsx --test --test-concurrency=1`)
- **Deployment**: Single unified Vercel project (Next.js 15) + Neon PostgreSQL (`production` & `development` branches)

---

## System Architecture

Unified **single-project Next.js 15 full-stack application** — App Router UI (`src/app/`) + REST API (`src/pages/api/[...path].ts` hosting the modular `src/server/` router tree on Node.js runtime) + Neon PostgreSQL via Prisma ORM.

```mermaid
flowchart LR
  U["Browser (Admin / Instructor / Student)"] --> NX["Next.js 15 Full-Stack App (Vercel)"]
  NX --> UI["App Router UI (src/app/)"]
  NX --> API["API Catch-All (src/pages/api/[...path].ts -> src/server/)"]
  API --> DB[("Neon PostgreSQL (Prisma ORM)")]
  API --> FS["Document Storage (/tmp/uploads or S3/Neon Object Storage)"]
  API --> AI["AI Providers (Gemini / OpenAI / Groq)"]
```

---

## Local Setup

1. **Install dependencies** (single command!):
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   - Copy [.env.example](.env.example) values into `.env.local` at the project root.
   - Always point `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to a **development** Neon branch during dev/testing.
3. **Generate Prisma client, run migrations (using unpooled URL), and seed demo data**:
   ```bash
   npm run prisma:generate
   npm run prisma:deploy
   npm run prisma:seed
   ```
4. **Start the unified Next.js server** (both UI and `/api/*` on one port!):
   ```bash
   npm run dev   # http://localhost:3000
   ```

---

## Separate Login Portals & Demo Credentials

| Role | Login URL | Default Email | Default Password |
| :--- | :--- | :--- | :--- |
| **Admin** | `/admin/login` | `admin@learnpulse.test` | `Admin@12345` |
| **Instructor 1** | `/instructor/login` | `instructor@learnpulse.test` | `Instructor@12345` |
| **Instructor 2** | `/instructor/login` | `marcus.chen@learnpulse.test` | `Instructor@12345` |
| **Student** | `/login` | `student@learnpulse.test` | `Student@12345` |

> Demo seed credentials are for the **development** branch only. Never run demo seeding on production.

---

## API Documentation

OpenAPI 3.0 specification is served live at:
`GET /api/docs/openapi.json`

Core route modules: `/api/auth`, `/api/admin`, `/api/institutions`, `/api/instructor`, `/api/question-bank`, `/api/documents`, `/api/questions`, `/api/practice`, `/api/study-plans`, `/api/analytics`, `/api/notifications`, `/api/achievements`, `/api/ai-assistant`, `/api/student`.

---

## Testing

```bash
npm run typecheck
npm run build
npm test   # Sequential integration tests against dev DB
```

---

## Deployment Guide

- **Single Vercel Deployment**: Deploy the repo root directly to **Vercel** using [vercel.json](vercel.json). Set `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `JWT_SECRET` (32+ chars), `COOKIE_SECURE=true`, and optional `AI_API_KEY` / `AI_PROVIDER` / `AI_MODEL` in Vercel Environment Variables. No separate Render backend is required!
- **Database**: Maintain separate Neon `production` and `development` branches. Take a manual snapshot before applying migrations (`npm run prisma:deploy` over the direct/unpooled URL).
- **CI**: [.github/workflows/ci.yml](.github/workflows/ci.yml) runs Prisma generation, TypeScript typecheck, and Next.js production build on every push/PR.

---

## AI Usage Declaration & Security Notes

- **Privacy**: Study-plan generation strips all student PII (names, emails, IDs) before contacting external AI providers.
- **Prompt-Injection Defense**: Uploaded documents and student text are wrapped in `<UNTRUSTED_DATA>` delimiters and stripped of control sequences.
- **File Security**: Uploads verify binary magic bytes (PDF `%PDF-`, OOXML ZIP `PK\x03\x04`, non-binary TXT), enforce 15 MB limits, and use UUID storage keys with `X-Content-Type-Options: nosniff`.
- **Academic Integrity**: Server-side timers, atomic idempotent grading, immutable `AssessmentQuestion` snapshots on publish, and strict post-release gating of answers/scores/AI explanations.
- **Session Revocation**: `POST /api/auth/logout-all` and password resets increment `User.tokenVersion` to immediately invalidate previously issued JWT cookies.
- **CSV Safety**: All CSV exports neutralize spreadsheet formula injection (CWE-1236).
- **At-Risk Disclaimer**: Indicators are transparent statistical rules for educator support — never presented as guaranteed predictions.

---

## 15-Minute Demo Script

1. **Admin Portal (`/admin/login`)** (3 min): Review dashboard KPIs, Institutions/Departments, Audit Logs, and export a Course Performance PDF/CSV report.
2. **Instructor Portal (`/instructor/login`)** (6 min):
   - Open **Question Bank**: demonstrate multi-tag filtering, duplicate warning, version history compare/restore, and Recharts analytics.
   - Open **Documents**: upload a lecture PDF/TXT, inspect auto-summary & RAG chunks, generate DRAFT MCQs.
   - Open **AI Explanations**: generate & approve an explanation.
   - Open **Exam Generator**: generate a balanced draft exam paper.
   - Open **Analytics & Risk**: review course comparison chart and explainable at-risk indicators.
3. **Student Portal (`/login`)** (6 min):
   - Review dashboard weak-topic recommendations (`<50%` only; exact `50%` excluded).
   - Start an **Adaptive Practice** session and watch difficulty dynamically adjust.
   - Generate a **7-Day Study Plan** and check off a task to earn points.
   - Ask the **AI Learning Assistant** a course question and show document + page citations.
   - View **Achievements**, **Leaderboard**, **Notifications**, and download a PDF Certificate.

---

## Known Limitations

- Document storage defaults to persistent local disk (`uploads/`); configure an S3/Neon Object Storage adapter for serverless production deployments.
- RAG search uses zero-extension sparse TF cosine + keyword hybrid retrieval inside PostgreSQL JSONB; projects with massive corpora can add `pgvector` or Lakebase Search.
- AI features gracefully degrade to deterministic extractive/rule-based fallbacks when `AI_API_KEY` is omitted so evaluators can test every workflow without supplying personal API keys.
