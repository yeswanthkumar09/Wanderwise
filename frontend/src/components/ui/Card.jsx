import { motion } from 'framer-motion';
import { cn } from '@/utils/cn';

const RADIUS_CLASSES = {
  sm: 'rounded-card-sm',
  md: 'rounded-card-md',
  lg: 'rounded-card-lg',
};

const PADDING_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

/**
 * Editorial Card foundation with 14-22px radius, subtle borders, soft shadow, and optional hover motion.
 */
export function Card({
  children,
  radius = 'md',
  padding = 'md',
  elevated = false,
  interactive = false,
  className = '',
  ...props
}) {
  const Component = interactive ? motion.div : 'div';
  const motionProps = interactive
    ? {
        whileHover: { y: -2 },
        transition: { duration: 0.18, ease: 'easeOut' },
      }
    : {};

  return (
    <Component
      className={cn(
        'border border-surface-border shadow-card transition-colors duration-fast',
        elevated ? 'bg-surface-elevated' : 'bg-surface-card',
        RADIUS_CLASSES[radius] ?? RADIUS_CLASSES.md,
        PADDING_CLASSES[padding] ?? PADDING_CLASSES.md,
        interactive && 'hover:border-action-primary/40 cursor-pointer',
        className
      )}
      {...motionProps}
      {...props}
    >
      {children}
    </Component>
  );
}

export function CardHeader({ title, subtitle, action = null, className = '' }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 mb-4', className)}>
      <div className="min-w-0">
        {title && (
          <h3 className="text-base sm:text-[17px] font-semibold text-ink-primary leading-snug">
            {title}
          </h3>
        )}
        {subtitle && (
          <p className="text-xs sm:text-sm text-ink-secondary mt-1">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ children, className = '' }) {
  return <div className={cn('text-sm text-ink-primary', className)}>{children}</div>;
}

export function CardFooter({ children, className = '' }) {
  return (
    <div
      className={cn(
        'mt-5 pt-4 border-t border-surface-border flex items-center justify-between gap-3',
        className
      )}
    >
      {children}
    </div>
  );
}
