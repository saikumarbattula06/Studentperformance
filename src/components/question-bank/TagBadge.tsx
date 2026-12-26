'use client';

const TAG_COLOR_MAP: Record<string, string> = {
  indigo: 'bg-brand-100 text-primary border-brand-200',
  blue: 'bg-blue-100 text-blue-700 border-blue-200',
  emerald: 'bg-emerald-100 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
  amber: 'bg-amber-100 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60',
  purple: 'bg-purple-100 text-purple-700 border-purple-200',
  rose: 'bg-rose-100 text-rose-700 border-rose-200',
  slate: 'bg-surface-subtle text-muted-foreground border-border',
};

export function TagBadge({
  name,
  color = 'indigo',
  onRemove,
}: {
  name: string;
  color?: string;
  onRemove?: () => void;
}) {
  const cls = TAG_COLOR_MAP[color] || TAG_COLOR_MAP.indigo;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      <span>#{name}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="ml-0.5 rounded-full hover:opacity-70"
          aria-label={`Remove tag ${name}`}
        >
          ×
        </button>
      )}
    </span>
  );
}
