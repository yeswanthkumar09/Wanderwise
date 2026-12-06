import { cn } from '@/utils/cn';

export function Skeleton({ className = '', rounded = 'rounded-control' }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse bg-surface-soft/90', rounded, className)}
    />
  );
}

export function CardSkeleton() {
  return (
    <div
      aria-label="Loading content"
      className="rounded-card-md border border-surface-border bg-surface-card p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-5 w-2/5" />
        <Skeleton className="h-5 w-16" rounded="rounded-full" />
      </div>
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
      <div className="pt-2 flex items-center gap-3">
        <Skeleton className="h-10 w-28" />
        <Skeleton className="h-10 w-24" />
      </div>
    </div>
  );
}
