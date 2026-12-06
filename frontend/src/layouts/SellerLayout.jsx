import { Outlet } from 'react-router-dom';
import { SidebarNav } from '@/components/navigation/SidebarNav';
import { TopBar } from '@/components/navigation/TopBar';
import { ROLE_WORKSPACE_META, SELLER_NAV } from '@/config/navigation';

/**
 * Dedicated Seller / Travel Service Provider Layout.
 * Strictly isolated from Customer and Administrator navigation.
 */
export function SellerLayout({ pageTitle = 'Provider Workspace', children }) {
  const roleMeta = ROLE_WORKSPACE_META.seller;

  return (
    <div className="min-h-screen flex bg-surface-bg text-ink-primary">
      <SidebarNav roleMeta={roleMeta} mainItems={SELLER_NAV} />
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar roleMeta={roleMeta} pageTitle={pageTitle} />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 mx-auto w-full max-w-wide">
          {children || <Outlet />}
        </main>
      </div>
    </div>
  );
}
