import { forwardRef, useId } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/utils/cn';

/**
 * Accessible Input field with 12px radius, label, helper text, and validation states.
 */
export const Input = forwardRef(function Input(
  {
    id,
    label,
    helperText,
    error,
    success,
    required = false,
    leftAdornment = null,
    rightAdornment = null,
    className = '',
    inputClassName = '',
    ...props
  },
  ref
) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;

  const hasError = Boolean(error);
  const hasSuccess = !hasError && Boolean(success);

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label
          htmlFor={inputId}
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

      <div className="relative flex items-center">
        {leftAdornment && (
          <span className="absolute left-3.5 text-ink-secondary pointer-events-none flex items-center">
            {leftAdornment}
          </span>
        )}

        <input
          ref={ref}
          id={inputId}
          required={required}
          aria-invalid={hasError || undefined}
          aria-describedby={
            hasError ? errorId : helperText ? helperId : undefined
          }
          className={cn(
            'w-full h-11 rounded-control bg-surface-elevated text-ink-primary text-sm',
            'border transition-colors duration-fast',
            'placeholder:text-ink-secondary/75',
            'focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-offset-surface-bg',
            leftAdornment ? 'pl-10' : 'px-3.5',
            rightAdornment || hasError || hasSuccess ? 'pr-10' : 'pr-3.5',
            hasError
              ? 'border-semantic-error focus:border-semantic-error focus:ring-semantic-error/30'
              : hasSuccess
                ? 'border-semantic-success focus:border-semantic-success focus:ring-semantic-success/30'
                : 'border-surface-border focus:border-action-primary focus:ring-action-primary/25',
            'disabled:opacity-60 disabled:cursor-not-allowed',
            inputClassName
          )}
          {...props}
        />

        {(rightAdornment || hasError || hasSuccess) && (
          <span className="absolute right-3.5 flex items-center">
            {hasError ? (
              <AlertCircle className="h-4 w-4 text-semantic-error" aria-hidden="true" />
            ) : hasSuccess ? (
              <CheckCircle2 className="h-4 w-4 text-semantic-success" aria-hidden="true" />
            ) : (
              rightAdornment
            )}
          </span>
        )}
      </div>

      {hasError ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-semantic-error">
          {error}
        </p>
      ) : hasSuccess ? (
        <p className="text-xs font-medium text-semantic-success">{success}</p>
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
