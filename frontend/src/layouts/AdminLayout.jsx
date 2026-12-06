import { Outlet } from 'react-router-dom';
import { SidebarNav } from '@/components/navigation/SidebarNav';
import { TopBar } from '@/components/navigation/TopBar';
import { ADMIN_NAV, ROLE_WORKSPACE_META } from '@/config/navigation';

/**
 * Dedicated Platform Administrator Layout.
 * Strictly isolated from Customer and Seller navigation.
 */
export function AdminLayout({ pageTitle = 'Administration Workspace', children }) {
  const roleMeta = ROLE_WORKSPACE_META.admin;

  return (
    <div className="min-h-screen flex bg-surface-bg text-ink-primary">
      <SidebarNav roleMeta={roleMeta} mainItems={ADMIN_NAV} />
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar roleMeta={roleMeta} pageTitle={pageTitle} />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 mx-auto w-full max-w-wide">
          {children || <Outlet />}
        </main>
      </div>
    </div>
  );
}
