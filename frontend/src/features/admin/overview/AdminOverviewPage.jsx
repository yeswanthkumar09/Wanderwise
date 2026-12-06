import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, MapPin, ShieldAlert, Store, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui';
import { fetchAdminOverview } from '../admin.api';

export function AdminOverviewPage() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminOverview();
      setOverview(res.data || null);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load administration overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (loading) return <LoadingState count={4} />;
  if (errorMsg) {
    return (
      <ErrorState
        title="Overview unavailable"
        description={errorMsg}
        onRetry={loadOverview}
      />
    );
  }
  if (!overview) {
    return (
      <EmptyState
        title="No governance data available"
        description="Counts will appear here once platform records exist."
      />
    );
  }

  const cards = [
    {
      title: 'Published Destinations',
      value: overview.destinations.published,
      meta: `${overview.destinations.pendingReview} pending review · ${overview.destinations.draft} draft`,
      to: '/admin/destinations',
      action: 'Manage Destinations',
      icon: MapPin,
    },
    {
      title: 'Pending Seller Verifications',
      value: overview.sellers.pendingVerification,
      meta: 'Providers awaiting administrator decision',
      to: '/admin/verifications',
      action: 'Review Seller Queue',
      icon: BadgeCheck,
    },
    {
      title: 'Marketplace Listings',
      value: overview.listings?.published ?? 0,
      meta: `${overview.listings?.pendingReview ?? 0} pending moderation · ${overview.listings?.total ?? 0} total`,
      to: '/admin/moderation',
      action: 'Moderate Listings',
      icon: Store,
    },
    {
      title: 'Registered Accounts',
      value: overview.users.total,
      meta: `${overview.users.suspended} currently suspended`,
      to: '/admin/users',
      action: 'Manage Users',
      icon: Users,
    },
    {
      title: 'Audit Trail Events',
      value: overview.auditLogsCount,
      meta: 'Immutable governance & security records',
      to: '/admin/audit-logs',
      action: 'Inspect Audit Logs',
      icon: ShieldAlert,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Live Database Governance Metrics
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            Platform Stewardship Overview
          </h2>
        </div>
        <Link to="/admin/destinations/new">
          <Button variant="primary">Create Destination</Button>
        </Link>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title} radius="md" className="flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink-secondary">
                    {item.title}
                  </span>
                  <Icon className="h-4 w-4 text-action-primary" aria-hidden="true" />
                </div>
                <p className="font-editorial text-4xl text-ink-primary">{item.value}</p>
                <p className="text-xs text-ink-secondary">{item.meta}</p>
              </div>
              <Link
                to={item.to}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-action-primary hover:underline"
              >
                <span>{item.action}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Card>
          );
        })}
      </div>

      <Card radius="md">
        <CardHeader
          title="Recent Audit Activity"
          subtitle="Latest recorded administrative mutations"
          action={
            <Link to="/admin/audit-logs">
              <Button variant="secondary">View All</Button>
            </Link>
          }
        />
        <CardBody>
          {overview.recentAuditLogs?.length ? (
            <div className="divide-y divide-surface-border">
              {overview.recentAuditLogs.map((log) => (
                <div
                  key={log.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="sage">{log.action}</Badge>
                    <span className="font-medium text-ink-primary">
                      {log.entityType} ({log.entityId})
                    </span>
                    <span className="text-xs text-ink-secondary">
                      by {log.actor?.email || log.actorRole}
                    </span>
                  </div>
                  <span className="text-xs text-ink-secondary">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No audit events yet"
              description="Governance actions such as destination publishing, seller approvals, and user status updates appear here automatically."
            />
          )}
        </CardBody>
      </Card>
    </div>
  );
}
