import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/utils/cn';

const VARIANT_CLASSES = {
  primary:
    'bg-action-primary text-ink-inverse hover:bg-action-primary-hover shadow-soft border border-transparent',
  secondary:
    'bg-surface-elevated text-ink-primary border border-surface-border hover:bg-surface-soft',
  soft:
    'bg-action-secondary/65 text-ink-primary hover:bg-action-secondary border border-transparent',
  danger:
    'bg-semantic-error text-white hover:opacity-90 border border-transparent shadow-soft',
  ghost:
    'bg-transparent text-ink-secondary hover:text-ink-primary hover:bg-surface-soft/70 border border-transparent',
};

const SIZE_CLASSES = {
  md: 'h-11 px-5 text-sm',
  lg: 'h-12 px-6 text-[15px]',
};

/**
 * Shared Button primitive with 12px radius, 44-48px height, and clear semantic variants.
 */
export const Button = forwardRef(function Button(
  {
    children,
    variant = 'primary',
    size = 'md',
    type = 'button',
    loading = false,
    disabled = false,
    leftIcon = null,
    rightIcon = null,
    fullWidth = false,
    className = '',
    ...props
  },
  ref
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-control font-semibold',
        'transition-colors duration-fast ease-out',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-bg',
        'disabled:opacity-55 disabled:pointer-events-none select-none whitespace-nowrap',
        VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] ?? SIZE_CLASSES.md,
        fullWidth && 'w-full',
        className
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>
      )}
      <span>{children}</span>
      {!loading && rightIcon && (
        <span className="shrink-0 flex items-center">{rightIcon}</span>
      )}
    </button>
  );
});
