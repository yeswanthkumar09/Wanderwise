import { forwardRef, useId } from 'react';
import { cn } from '@/utils/cn';

export const Textarea = forwardRef(function Textarea(
  {
    id,
    label,
    helperText,
    error,
    required = false,
    rows = 4,
    className = '',
    ...props
  },
  ref
) {
  const generatedId = useId();
  const textareaId = id || generatedId;
  const helperId = `${textareaId}-helper`;
  const errorId = `${textareaId}-error`;
  const hasError = Boolean(error);

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label
          htmlFor={textareaId}
          className="text-sm font-medium text-ink-primary flex items-center gap-1"
        >
          <span>{label}</span>
          {required && (
            <span className="text-semantic-error" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}

      <textarea
        ref={ref}
        id={textareaId}
        rows={rows}
        required={required}
        aria-invalid={hasError || undefined}
        aria-describedby={hasError ? errorId : helperText ? helperId : undefined}
        className={cn(
          'w-full rounded-control bg-surface-elevated text-ink-primary text-sm p-3.5',
          'border transition-colors duration-fast resize-y',
          'placeholder:text-ink-secondary/75',
          'focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-offset-surface-bg',
          hasError
            ? 'border-semantic-error focus:border-semantic-error focus:ring-semantic-error/30'
            : 'border-surface-border focus:border-action-primary focus:ring-action-primary/25',
          'disabled:opacity-60 disabled:cursor-not-allowed'
        )}
        {...props}
      />

      {hasError ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-semantic-error">
          {error}
        </p>
      ) : (
        helperText && (
          <p id={helperId} className="text-xs text-ink-secondary">
            {helperText}
          </p>
        )
      )}
    </div>
  );
});
