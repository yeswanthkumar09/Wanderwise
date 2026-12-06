import { Monitor, Moon, Sun } from 'lucide-react';
import { useThemeStore } from '@/stores/useThemeStore';
import { cn } from '@/utils/cn';

const OPTIONS = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
];

/**
 * Light / Dark / System theme selector persisted via Zustand store.
 */
export function ThemeToggle({ compact = false, className = '' }) {
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className={cn(
        'inline-flex items-center rounded-control border border-surface-border bg-surface-card p-1 gap-0.5',
        className
      )}
    >
      {OPTIONS.map(({ id, label, icon: Icon }) => {
        const active = theme === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setTheme(id)}
            aria-pressed={active}
            title={`${label} theme`}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-xs font-semibold transition-colors duration-fast',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action-primary',
              active
                ? 'bg-action-primary text-ink-inverse shadow-soft'
                : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-soft/70'
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
