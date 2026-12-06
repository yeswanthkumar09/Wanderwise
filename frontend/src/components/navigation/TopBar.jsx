import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogOut, Menu, Settings, User } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Badge } from '@/components/ui/Badge';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { useAuthStore } from '@/stores/useAuthStore';

/**
 * Role-isolated workspace top bar with mobile drawer trigger, notifications link,
 * theme switcher, and authenticated role profile menu.
 */
export function TopBar({ roleMeta, pageTitle = 'Workspace' }) {
  const navigate = useNavigate();
  const toggleMobileNav = useLayoutStore((s) => s.toggleMobileNav);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const displayName = user?.name || `${roleMeta.subtitle} Account`;
  const initial = displayName.charAt(0).toUpperCase();

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/auth/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-sticky h-16 bg-surface-bg/90 backdrop-blur-md border-b border-surface-border px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={toggleMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden h-10 w-10 rounded-control border border-surface-border bg-surface-card flex items-center justify-center text-ink-primary hover:bg-surface-soft transition-colors"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex items-center gap-2.5">
          <h1 className="font-sans text-base sm:text-lg font-semibold text-ink-primary truncate">
            {pageTitle}
          </h1>
          <Badge tone="sage" className="hidden sm:inline-flex">
            {roleMeta.subtitle}
          </Badge>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div className="hidden md:block">
          <ThemeToggle />
        </div>
        <div className="md:hidden">
          <ThemeToggle compact />
        </div>

        <Link
          to={roleMeta.notificationsRoute}
          aria-label="View notifications"
          className="h-10 w-10 rounded-control border border-surface-border bg-surface-card flex items-center justify-center text-ink-secondary hover:text-ink-primary hover:bg-surface-soft transition-colors"
        >
          <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        </Link>

        {/* Role-scoped profile menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="h-10 rounded-control border border-surface-border bg-surface-card px-2.5 sm:px-3 flex items-center gap-2 text-sm font-medium text-ink-primary hover:bg-surface-soft transition-colors"
          >
            <span className="h-6 w-6 rounded-full bg-action-primary text-ink-inverse text-xs font-bold flex items-center justify-center">
              {initial}
            </span>
            <span className="hidden sm:inline max-w-[140px] truncate">{displayName}</span>
            <ChevronDown className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-56 rounded-card-sm border border-surface-border bg-surface-elevated shadow-modal p-1.5 z-dropdown"
            >
              <div className="px-3 py-2 border-b border-surface-border mb-1">
                <p className="text-xs font-semibold text-ink-primary truncate">{displayName}</p>
                <p className="text-[11px] text-ink-secondary truncate">
                  {user?.email || roleMeta.badge}
                </p>
              </div>
              <Link
                role="menuitem"
                to={roleMeta.profileRoute}
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-sm text-ink-primary hover:bg-surface-soft transition-colors"
              >
                <User className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
                <span>Profile</span>
              </Link>
              <Link
                role="menuitem"
                to={roleMeta.settingsRoute}
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-sm text-ink-primary hover:bg-surface-soft transition-colors"
              >
                <Settings className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
                <span>Settings</span>
              </Link>
              <div className="my-1 border-t border-surface-border" />
              <Link
                role="menuitem"
                to="/"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-sm text-ink-secondary hover:text-ink-primary hover:bg-surface-soft transition-colors"
              >
                <span>Exit to Public Site</span>
              </Link>
              {user && (
                <button
                  role="menuitem"
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-sm text-semantic-error hover:bg-semantic-error-bg/50 transition-colors text-left"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
