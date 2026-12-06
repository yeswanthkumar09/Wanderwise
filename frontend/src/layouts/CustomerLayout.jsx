import { Outlet } from 'react-router-dom';
import { SidebarNav } from '@/components/navigation/SidebarNav';
import { TopBar } from '@/components/navigation/TopBar';
import {
  CUSTOMER_MAIN_NAV,
  CUSTOMER_SECONDARY_NAV,
  ROLE_WORKSPACE_META,
} from '@/config/navigation';

/**
 * Dedicated Customer / Traveler Layout.
 * Strictly isolated from Seller and Administrator navigation.
 */
export function CustomerLayout({ pageTitle = 'Traveler Workspace', children }) {
  const roleMeta = ROLE_WORKSPACE_META.customer;

  return (
    <div className="min-h-screen flex bg-surface-bg text-ink-primary">
      <SidebarNav
        roleMeta={roleMeta}
        mainItems={CUSTOMER_MAIN_NAV}
        secondaryItems={CUSTOMER_SECONDARY_NAV}
      />
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar roleMeta={roleMeta} pageTitle={pageTitle} />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 mx-auto w-full max-w-wide">
          {children || <Outlet />}
        </main>
      </div>
    </div>
  );
}
