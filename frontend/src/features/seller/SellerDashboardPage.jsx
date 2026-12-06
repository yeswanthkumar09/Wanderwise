import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  ClipboardList,
  MessageSquare,
  PlusCircle,
  ShieldCheck,
} from 'lucide-react';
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
import { fetchSellerDashboard } from './seller.api';

const STATUS_BADGE = {
  VERIFIED: { tone: 'success', label: 'Verified Provider' },
  PENDING_VERIFICATION: { tone: 'warning', label: 'Pending Verification' },
  REJECTED: { tone: 'error', label: 'Verification Rejected' },
  UNSUBMITTED: { tone: 'neutral', label: 'Profile Incomplete / Unsubmitted' },
};

export function SellerDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchSellerDashboard();
      setData(res.data || null);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load seller dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) return <LoadingState count={4} />;
  if (errorMsg) {
    return (
      <ErrorState
        title="Seller dashboard unavailable"
        description={errorMsg}
        onRetry={loadDashboard}
      />
    );
  }
  if (!data) {
    return (
      <EmptyState
        title="No seller overview data"
        description="Your provider statistics will appear here once your profile initializes."
      />
    );
  }

  const isVerified = data.verificationStatus === 'VERIFIED';
  const statusMeta = STATUS_BADGE[data.verificationStatus] || STATUS_BADGE.UNSUBMITTED;

  const metricCards = [
    {
      title: 'Published Listings',
      value: data.counts?.publishedListings ?? 0,
      meta: `${data.counts?.pendingReviewListings ?? 0} pending moderation · ${data.counts?.totalListings ?? 0} total`,
      to: '/seller/listings',
      action: 'Manage Listings',
      icon: ClipboardList,
    },
    {
      title: 'Open Inquiries',
      value: data.counts?.openInquiries ?? 0,
      meta: 'Customer questions awaiting reply',
      to: '/seller/inquiries',
      action: 'Respond to Inquiries',
      icon: MessageSquare,
    },
    {
      title: 'Pending Booking Requests',
      value: data.counts?.pendingBookingRequests ?? 0,
      meta: 'Non-binding requests awaiting accept/decline',
      to: '/seller/bookings',
      action: 'Review Requests',
      icon: CalendarCheck,
    },
    {
      title: 'Verification Documents',
      value: data.documentsCount ?? 0,
      meta: data.profileCompleted ? 'Business profile complete' : 'Business profile incomplete',
      to: '/seller/profile',
      action: 'Manage Profile & Docs',
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Provider Workspace
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary">
              Seller Operations Overview
            </h2>
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link to="/seller/profile">
            <Button variant="secondary">Business Profile & Verification</Button>
          </Link>
          {isVerified && (
            <Link to="/seller/listings/new">
              <Button variant="primary" leftIcon={<PlusCircle className="h-4 w-4" />}>
                Create Service Listing
              </Button>
            </Link>
          )}
        </div>
      </div>

      {!isVerified && (
        <Card
          radius="md"
          className="border-semantic-warning/40 bg-semantic-warning-bg/40 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-semantic-warning shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-ink-primary">
                {data.verificationStatus === 'REJECTED'
                  ? 'Verification Requires Updates'
                  : 'Provider Verification Required Before Publishing'}
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                You may update your business profile and upload verification documents now.
                Creating or submitting marketplace listings and responding to travelers unlocks
                automatically once an administrator approves your provider verification.
              </p>
              {data.rejectionReason && (
                <p className="text-xs font-semibold text-semantic-error">
                  Admin feedback: {data.rejectionReason}
                </p>
              )}
            </div>
          </div>
          <Link to="/seller/profile" className="shrink-0">
            <Button variant="primary">Complete Onboarding</Button>
          </Link>
        </Card>
      )}

      {isVerified && (
        <Card
          radius="md"
          className="border-semantic-success/30 bg-semantic-success-bg/30 p-4 flex items-center gap-3"
        >
          <BadgeCheck className="h-5 w-5 text-semantic-success shrink-0" />
          <p className="text-xs sm:text-sm text-ink-primary">
            Your provider account is verified. Published listings require administrator moderation
            review before appearing in public discovery.
          </p>
        </Card>
      )}

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {metricCards.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title} radius="md" className="flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink-secondary">{item.title}</span>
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
          title="Recent Marketplace Activity"
          subtitle="Latest customer inquiries and booking requests tied to your listings"
          action={
            <Link to="/seller/analytics">
              <Button variant="secondary">View Analytics</Button>
            </Link>
          }
        />
        <CardBody>
          {data.recentActivity?.length ? (
            <div className="divide-y divide-surface-border">
              {data.recentActivity.map((entry) => (
                <div
                  key={`${entry.kind}-${entry.id}`}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-ink-primary">{entry.title}</p>
                    <p className="text-xs text-ink-secondary">
                      {entry.kind === 'INQUIRY' ? 'Inquiry' : 'Booking Request'}
                      {entry.listingTitle ? ` · ${entry.listingTitle}` : ''} ·{' '}
                      {new Date(entry.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <Badge tone={entry.status === 'OPEN' || entry.status === 'PENDING' ? 'warning' : 'neutral'}>
                    {entry.status}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-ink-secondary">
              No inquiries or booking requests have been submitted for your services yet.
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
