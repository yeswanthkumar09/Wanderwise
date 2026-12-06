import { forwardRef, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/utils/cn';

export const Select = forwardRef(function Select(
  {
    id,
    label,
    helperText,
    error,
    required = false,
    options = [],
    placeholder,
    className = '',
    children,
    ...props
  },
  ref
) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const helperId = `${selectId}-helper`;
  const errorId = `${selectId}-error`;
  const hasError = Boolean(error);

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label
          htmlFor={selectId}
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

      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          required={required}
          aria-invalid={hasError || undefined}
          aria-describedby={hasError ? errorId : helperText ? helperId : undefined}
          className={cn(
            'w-full h-11 rounded-control bg-surface-elevated text-ink-primary text-sm pl-3.5 pr-10 appearance-none',
            'border transition-colors duration-fast',
            'focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-offset-surface-bg',
            hasError
              ? 'border-semantic-error focus:border-semantic-error focus:ring-semantic-error/30'
              : 'border-surface-border focus:border-action-primary focus:ring-action-primary/25',
            'disabled:opacity-60 disabled:cursor-not-allowed'
          )}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
          {children}
        </select>
        <ChevronDown
          className="h-4 w-4 text-ink-secondary absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
      </div>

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
