import { Link } from 'react-router-dom';
import { cn } from '@/utils/cn';

export function BrandMark({ to = '/', collapsed = false, subtitle = null, className = '' }) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex items-center gap-2.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action-primary rounded-control',
        className
      )}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-action-primary text-ink-inverse shadow-soft transition-transform duration-fast group-hover:scale-[1.03]">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M12 2.75L15.1 9.2L21.25 12L15.1 14.8L12 21.25L8.9 14.8L2.75 12L8.9 9.2L12 2.75Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      </span>
      {!collapsed && (
        <span className="flex flex-col leading-none">
          <span className="font-editorial text-xl tracking-tight text-ink-primary">
            Wanderwise
          </span>
          {subtitle && (
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-secondary mt-0.5">
              {subtitle}
            </span>
          )}
        </span>
      )}
    </Link>
  );
}
