import { cn } from '@/utils/cn';

const TONE_CLASSES = {
  neutral: 'bg-surface-soft text-ink-primary border-surface-border',
  sage: 'bg-action-secondary/70 text-ink-primary border-transparent',
  accent: 'bg-action-accent/15 text-action-accent border-action-accent/30',
  success: 'bg-semantic-success-bg text-semantic-success border-semantic-success/25',
  warning: 'bg-semantic-warning-bg text-semantic-warning border-semantic-warning/25',
  error: 'bg-semantic-error-bg text-semantic-error border-semantic-error/25',
  info: 'bg-semantic-info-bg text-semantic-info border-semantic-info/25',
};

export function Badge({ children, tone = 'neutral', className = '' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight',
        TONE_CLASSES[tone] ?? TONE_CLASSES.neutral,
        className
      )}
    >
      {children}
    </span>
  );
}
