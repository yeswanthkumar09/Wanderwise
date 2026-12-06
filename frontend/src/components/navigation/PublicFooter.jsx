import { Link } from 'react-router-dom';
import { BrandMark } from '@/components/ui/BrandMark';

export function PublicFooter() {
  return (
    <footer className="border-t border-surface-border bg-surface-card mt-auto">
      <div className="mx-auto max-w-wide px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <BrandMark to="/" />
            <p className="text-sm text-ink-secondary leading-relaxed max-w-xs">
              Smart travel planning, verified destination guides, collaborative itineraries, route
              intelligence, and transparent expense splitting.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary mb-3">
              Explore
            </h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/discover" className="text-ink-primary hover:text-action-primary">
                  Discover Destinations
                </Link>
              </li>
              <li>
                <Link to="/marketplace" className="text-ink-primary hover:text-action-primary">
                  Services Marketplace
                </Link>
              </li>
              <li>
                <Link to="/about" className="text-ink-primary hover:text-action-primary">
                  About Wanderwise
                </Link>
              </li>
              <li>
                <Link to="/contact" className="text-ink-primary hover:text-action-primary">
                  Contact &amp; Support
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary mb-3">
              Travelers &amp; Partners
            </h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/customer/dashboard" className="text-ink-primary hover:text-action-primary">
                  Traveler Dashboard
                </Link>
              </li>
              <li>
                <Link to="/seller/register" className="text-ink-primary hover:text-action-primary">
                  Become a Partner
                </Link>
              </li>
              <li>
                <Link to="/design-system" className="text-ink-primary hover:text-action-primary">
                  Design System
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary mb-3">
              Account
            </h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/auth/login" className="text-ink-primary hover:text-action-primary">
                  Sign In
                </Link>
              </li>
              <li>
                <Link to="/auth/register" className="text-ink-primary hover:text-action-primary">
                  Create Account
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-surface-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-ink-secondary">
          <p>Wanderwise — Intelligent Travel Planning &amp; Recommendation Platform.</p>
          <p>Transparent estimates · Verified destinations</p>
        </div>
      </div>
    </footer>
  );
}
