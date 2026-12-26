'use client';

import { BarChart3, Layers, Upload } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/instructor/question-bank', label: 'Question Library', icon: Layers, exact: true },
  { href: '/instructor/question-bank/import', label: 'Bulk CSV Import', icon: Upload, exact: false },
  { href: '/instructor/question-bank/analytics', label: 'Analytics', icon: BarChart3, exact: false },
];

export function QuestionBankNav() {
  const pathname = usePathname() ?? '';
  return (
    <div className="flex flex-wrap gap-2 border-b border-border pb-2">
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              active
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-muted-foreground hover:bg-surface-subtle hover:text-foreground'
            }`}
          >
            <Icon className="h-4 w-4" />
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
