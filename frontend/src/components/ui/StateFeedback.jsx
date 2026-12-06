import { AlertTriangle, Compass, Inbox } from 'lucide-react';
import { Card } from './Card';
import { Button } from './Button';
import { CardSkeleton } from './Skeleton';
import { cn } from '@/utils/cn';

export function LoadingState({ count = 2, className = '' }) {
  return (
    <div className={cn('grid gap-4 md:grid-cols-2', className)} role="status" aria-live="polite">
      <span className="sr-only">Loading...</span>
      {Array.from({ length: count }).map((_, index) => (
        <CardSkeleton key={index} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon = null,
  title = 'Nothing here yet',
  description = 'Items will appear once created or loaded.',
  action = null,
  className = '',
}) {
  return (
    <Card className={cn('text-center py-10 px-6', className)}>
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface-soft text-action-primary">
        {icon || <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      <h3 className="font-editorial text-xl text-ink-primary">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-ink-secondary">{description}</p>
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </Card>
  );
}

export function ErrorState({
  title = 'Unable to load this view',
  description = 'Something interrupted the request. Please verify connectivity and try again.',
  onRetry = null,
  retryLabel = 'Try again',
  className = '',
}) {
  return (
    <Card className={cn('border-semantic-error/35 bg-semantic-error-bg/40 p-6', className)}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-semantic-error-bg text-semantic-error">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-semibold text-ink-primary">{title}</h3>
          <p className="text-sm text-ink-secondary mt-1">{description}</p>
        </div>
        {onRetry && (
          <Button variant="secondary" onClick={onRetry} className="shrink-0">
            {retryLabel}
          </Button>
        )}
      </div>
    </Card>
  );
}

export function EditorialNotice({ title, description, badgeLabel = 'Foundation Scope' }) {
  return (
    <Card elevated className="border-dashed border-action-primary/35">
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-action-secondary/70 text-action-primary">
          <Compass className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-ink-primary">{title}</h4>
            <span className="rounded-full bg-surface-soft px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
              {badgeLabel}
            </span>
          </div>
          <p className="text-sm text-ink-secondary mt-1 leading-relaxed">{description}</p>
        </div>
      </div>
    </Card>
  );
}
