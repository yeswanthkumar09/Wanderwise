import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandMark';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { cn } from '@/utils/cn';

function NavItem({ item, collapsed, onNavigate }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium transition-colors duration-fast',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action-primary',
          collapsed && 'lg:justify-center lg:px-2',
          isActive
            ? 'bg-action-primary text-ink-inverse shadow-soft'
            : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-soft/75'
        )
      }
    >
      {Icon && <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />}
      <span className={cn('truncate', collapsed && 'lg:sr-only')}>{item.label}</span>
    </NavLink>
  );
}

function SidebarContent({
  roleMeta,
  mainItems,
  secondaryItems = [],
  collapsed = false,
  onToggleCollapse,
  onNavigate,
  isMobile = false,
}) {
  return (
    <div className="flex h-full flex-col bg-surface-sidebar border-r border-surface-border">
      {/* Header */}
      <div
        className={cn(
          'flex items-center justify-between h-16 px-4 border-b border-surface-border shrink-0',
          collapsed && !isMobile && 'lg:justify-center lg:px-2'
        )}
      >
        <BrandMark
          to={roleMeta.homeRoute}
          collapsed={collapsed && !isMobile}
          subtitle={roleMeta.subtitle}
        />

        {isMobile ? (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation drawer"
            className="h-9 w-9 rounded-control flex items-center justify-center text-ink-secondary hover:text-ink-primary hover:bg-surface-soft"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn(
              'hidden lg:flex h-8 w-8 items-center justify-center rounded-control text-ink-secondary hover:text-ink-primary hover:bg-surface-soft transition-colors',
              collapsed && 'lg:hidden'
            )}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Role context banner */}
      {(!collapsed || isMobile) && (
        <div className="px-4 pt-4 pb-2">
          <div className="rounded-control bg-surface-soft/70 border border-surface-border px-3 py-2 flex items-center gap-2">
            <roleMeta.icon className="h-4 w-4 text-action-primary shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold text-ink-primary truncate">
              {roleMeta.badge}
            </span>
          </div>
        </div>
      )}

      {/* Navigation groups */}
      <nav
        aria-label={`${roleMeta.subtitle} navigation`}
        className="flex-1 overflow-y-auto px-3 py-3 space-y-6"
      >
        <div className="space-y-1">
          {mainItems.map((item) => (
            <NavItem
              key={item.id}
              item={item}
              collapsed={collapsed && !isMobile}
              onNavigate={onNavigate}
            />
          ))}
        </div>

        {secondaryItems.length > 0 && (
          <div className="pt-4 border-t border-surface-border space-y-1">
            {(!collapsed || isMobile) && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
                Account &amp; Support
              </p>
            )}
            {secondaryItems.map((item) => (
              <NavItem
                key={item.id}
                item={item}
                collapsed={collapsed && !isMobile}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        )}
      </nav>

      {/* Expand button when collapsed on desktop */}
      {collapsed && !isMobile && (
        <div className="hidden lg:flex p-3 border-t border-surface-border justify-center">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="h-9 w-9 flex items-center justify-center rounded-control text-ink-secondary hover:text-ink-primary hover:bg-surface-soft"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Collapsible desktop sidebar + responsive mobile drawer, strictly scoped to a single role.
 */
export function SidebarNav({ roleMeta, mainItems, secondaryItems = [] }) {
  const sidebarCollapsed = useLayoutStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useLayoutStore((s) => s.toggleSidebarCollapsed);
  const mobileNavOpen = useLayoutStore((s) => s.mobileNavOpen);
  const closeMobileNav = useLayoutStore((s) => s.closeMobileNav);

  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closeMobileNav();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, closeMobileNav]);

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 transition-[width] duration-normal ease-out sticky top-0 h-screen z-sidebar',
          sidebarCollapsed ? 'w-[76px]' : 'w-[268px]'
        )}
      >
        <SidebarContent
          roleMeta={roleMeta}
          mainItems={mainItems}
          secondaryItems={secondaryItems}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapsed}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="fixed inset-0 z-overlay lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={closeMobileNav}
              className="fixed inset-0 bg-brand-charcoal/50 backdrop-blur-[2px]"
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              aria-label="Mobile navigation drawer"
              className="relative z-10 w-[284px] max-w-[85vw] h-full shadow-modal"
            >
              <SidebarContent
                roleMeta={roleMeta}
                mainItems={mainItems}
                secondaryItems={secondaryItems}
                isMobile
                onNavigate={closeMobileNav}
              />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
