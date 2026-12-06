import { useLocation } from 'react-router-dom';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EditorialNotice,
  EmptyState,
} from '@/components/ui';

/**
 * Honest foundation shell page rendered inside CustomerLayout, SellerLayout, or AdminLayout.
 * Displays exact route metadata and layout responsiveness without fabricating data or fake functionality.
 */
export function WorkspaceShellPage({ roleLabel, routeTitle, blueprintDoc = 'PAGE_AND_NAVIGATION_BLUEPRINT.md' }) {
  const location = useLocation();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            {roleLabel} · Layout Shell Preview
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            {routeTitle}
          </h2>
        </div>
        <Badge tone="info">Blueprint Route: {location.pathname}</Badge>
      </div>

      <EditorialNotice
        title="Role-Isolated Navigation & Layout Verified"
        description={`This view renders inside the dedicated ${roleLabel} shell. Sidebar navigation, top bar profile menu, and mobile drawer remain strictly isolated from other platform roles.`}
        badgeLabel="Phase 0 Shell"
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card radius="md">
          <CardHeader
            title="Blueprint Contract"
            subtitle={`Specification recorded in ${blueprintDoc}`}
          />
          <CardBody className="space-y-2 text-ink-secondary">
            <p>
              <strong className="text-ink-primary">Intended Role:</strong> {roleLabel}
            </p>
            <p>
              <strong className="text-ink-primary">Active Route:</strong>{' '}
              <code className="text-xs bg-surface-soft px-1.5 py-0.5 rounded">
                {location.pathname}
              </code>
            </p>
            <p>
              <strong className="text-ink-primary">Implementation Status:</strong> Layout
              shell &amp; navigation ready; domain features scheduled per roadmap.
            </p>
          </CardBody>
        </Card>

        <EmptyState
          title="Module Not Yet Wired"
          description="No synthetic metrics or mock API responses are shown during the foundation phase. Domain data will populate here as each vertical slice is built."
        />
      </div>
    </div>
  );
}
