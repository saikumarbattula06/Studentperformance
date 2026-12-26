type Tone = 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'purple';

const toneClasses: Record<Tone, string> = {
  slate: 'bg-surface-subtle text-muted-foreground border border-border/60',
  blue: 'bg-[#EAF5F5] text-[#176B72] border border-[#D4ECEE] dark:bg-[#193C42] dark:text-[#65D4D9] dark:border-[#294A50]',
  green: 'bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900/60',
  amber: 'bg-amber-50 text-amber-800 border border-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900/60',
  red: 'bg-red-50 text-red-700 border border-red-200/70 dark:bg-red-950/60 dark:text-red-300 dark:border-red-900/60',
  purple: 'bg-[#12343B]/10 text-[#12343B] border border-[#12343B]/20 dark:bg-[#43BFC7]/15 dark:text-[#A8E5E8] dark:border-[#43BFC7]/30',
};

export function Badge({
  children,
  tone = 'slate',
}: {
  children: React.ReactNode;
  tone?: Tone;
}) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${toneClasses[tone]}`}>
      {children}
    </span>
  );
}
