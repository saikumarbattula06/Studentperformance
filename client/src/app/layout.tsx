import type { Metadata } from 'next';
import { AuthProvider } from '@/components/AuthProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'EduIntelligence AI — Learning Management & Performance Analytics',
  description:
    'Enterprise AI-powered LMS with adaptive practice, RAG learning assistant, document intelligence, advanced question bank, and analytics.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
