import { Outlet } from 'react-router-dom';
import { BrandMark } from '@/components/ui/BrandMark';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

/**
 * Focused Authentication Layout for login, registration, password recovery, and verification.
 */
export function AuthenticationLayout({ children }) {
  return (
    <div className="min-h-screen bg-surface-bg text-ink-primary flex flex-col">
      <header className="h-16 px-4 sm:px-8 flex items-center justify-between border-b border-surface-border bg-surface-card/70">
        <BrandMark to="/" />
        <ThemeToggle compact />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-narrow">{children || <Outlet />}</div>
      </main>

      <footer className="py-4 px-4 text-center text-xs text-ink-secondary border-t border-surface-border">
        Wanderwise Authentication Shell — Role-based access enforced server-side
      </footer>
    </div>
  );
}
