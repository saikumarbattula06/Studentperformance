export type Role = 'ADMIN' | 'INSTRUCTOR' | 'STUDENT';
export type MaterialType = 'TEXT' | 'LINK';
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type QuestionSource = 'MANUAL' | 'AI';
export type QuestionStatus = 'DRAFT' | 'APPROVED' | 'REJECTED';
export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt?: string;
}

export function getRoleHome(role: Role): string {
  switch (role) {
    case 'ADMIN':
      return '/admin';
    case 'INSTRUCTOR':
      return '/instructor';
    case 'STUDENT':
      return '/student';
  }
}

export function getRoleLoginPath(role: Role): string {
  switch (role) {
    case 'ADMIN':
      return '/admin/login';
    case 'INSTRUCTOR':
      return '/instructor/login';
    case 'STUDENT':
      return '/login';
  }
}
