import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { PUBLIC_NAV_ITEMS } from '@/config/navigation';
import { getRoleHomeRoute, useAuthStore } from '@/stores/useAuthStore';
import { cn } from '@/utils/cn';

export function PublicHeader() {
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const isAuthenticated = status === 'authenticated' && Boolean(user);

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    navigate('/auth/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-sticky bg-surface-bg/90 backdrop-blur-md border-b border-surface-border">
      <div className="mx-auto max-w-wide px-4 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
        <BrandMark to="/" />

        {/* Desktop editorial navigation */}
        <nav aria-label="Public primary navigation" className="hidden lg:flex items-center gap-1">
          {PUBLIC_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'px-3.5 py-2 rounded-control text-sm font-medium transition-colors duration-fast',
                  isActive
                    ? 'bg-action-secondary/75 text-ink-primary font-semibold'
                    : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-soft/60'
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden lg:flex items-center gap-3">
          <ThemeToggle />
          {isAuthenticated ? (
            <>
              <Link to={getRoleHomeRoute(user.role)}>
                <Button variant="soft">Open Workspace</Button>
              </Link>
              <Button variant="secondary" onClick={handleLogout}>
                Sign Out
              </Button>
            </>
          ) : (
            <>
              <Link to="/auth/login">
                <Button variant="secondary">Sign In</Button>
              </Link>
              <Link to="/auth/register">
                <Button variant="primary">Get Started</Button>
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu controls */}
        <div className="flex lg:hidden items-center gap-2">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            className="h-10 w-10 rounded-control border border-surface-border bg-surface-card flex items-center justify-center text-ink-primary"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Responsive mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-surface-border bg-surface-card px-4 py-4 space-y-2">
          <nav aria-label="Mobile public navigation" className="flex flex-col gap-1">
            {PUBLIC_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'px-3.5 py-2.5 rounded-control text-sm font-medium',
                    isActive
                      ? 'bg-action-primary text-ink-inverse'
                      : 'text-ink-primary hover:bg-surface-soft'
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="pt-3 border-t border-surface-border grid grid-cols-2 gap-2.5">
            {isAuthenticated ? (
              <>
                <Link
                  to={getRoleHomeRoute(user.role)}
                  onClick={() => setMobileOpen(false)}
                >
                  <Button variant="soft" fullWidth>
                    Workspace
                  </Button>
                </Link>
                <Button variant="secondary" fullWidth onClick={handleLogout}>
                  Sign Out
                </Button>
              </>
            ) : (
              <>
                <Link to="/auth/login" onClick={() => setMobileOpen(false)}>
                  <Button variant="secondary" fullWidth>
                    Sign In
                  </Button>
                </Link>
                <Link to="/auth/register" onClick={() => setMobileOpen(false)}>
                  <Button variant="primary" fullWidth>
                    Get Started
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
