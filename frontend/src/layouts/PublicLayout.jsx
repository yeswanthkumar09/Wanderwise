import { Outlet } from 'react-router-dom';
import { PublicHeader } from '@/components/navigation/PublicHeader';
import { PublicFooter } from '@/components/navigation/PublicFooter';

/**
 * Editorial Public Layout for discovery, informational pages, and design-system exploration.
 */
export function PublicLayout({ children }) {
  return (
    <div className="min-h-screen flex flex-col bg-surface-bg text-ink-primary">
      <PublicHeader />
      <main className="flex-1">{children || <Outlet />}</main>
      <PublicFooter />
    </div>
  );
}
