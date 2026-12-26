import type { Difficulty, QuestionSource, QuestionStatus } from '@/lib/types';

export type TagColor = 'indigo' | 'blue' | 'emerald' | 'amber' | 'purple' | 'rose' | 'slate';

export interface QbTag {
  id: string;
  name: string;
  color: TagColor | string;
  courseId?: string;
  course?: { id: string; code: string; title: string };
  _count?: { assignments: number };
}

export interface QbCourseContext {
  id: string;
  code: string;
  title: string;
  isActive: boolean;
  topics: Array<{ id: string; title: string }>;
  questionTags: QbTag[];
  assessments: Array<{ id: string; title: string; _count: { questions: number } }>;
}

export interface QbQuestion {
  id: string;
  topicId: string;
  questionType: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: Difficulty;
  source: QuestionSource;
  status: QuestionStatus;
  currentVersion: number;
  usageCount: number;
  isLocked: boolean;
  createdAt: string;
  updatedAt: string;
  course: { id: string; code: string; title: string };
  topic: { id: string; title: string };
  tags: QbTag[];
  _count?: { versions?: number; usages?: number; assessmentQuestions?: number };
}

export interface QbVersion {
  id: string;
  versionNumber: number;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: Difficulty;
  changeNote: string;
  createdAt: string;
  changedBy: { id: string; name: string; email: string };
}

export interface QbDuplicateMatch {
  id: string;
  prompt: string;
  topicId: string;
  topicTitle: string;
  courseId: string;
  courseCode: string;
  status: QuestionStatus;
  difficulty: Difficulty;
  similarity: number;
  matchType: 'EXACT' | 'SIMILAR';
}

export interface QbQuestionDetail extends QbQuestion {
  createdBy: { id: string; name: string; email: string };
  versions: QbVersion[];
  usages: Array<{
    id: string;
    usedAt: string;
    assessment: { id: string; title: string; isPublished: boolean; resultsReleased: boolean };
    course: { id: string; code: string; title: string };
  }>;
  similarQuestions: QbDuplicateMatch[];
}
