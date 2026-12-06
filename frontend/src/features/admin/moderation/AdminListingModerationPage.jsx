import { useCallback, useEffect, useState } from 'react';
import { Archive, CheckCircle2, Eye, History, RotateCcw, Search, ShieldOff, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Select,
  TravelImage,
} from '@/components/ui';
import { CATEGORY_LABELS, LISTING_CATEGORIES } from '@/features/marketplace/marketplace.api';
import { ConfirmationModal } from '../ConfirmationModal';
import {
  approveAdminListing,
  archiveAdminListing,
  fetchAdminListings,
  reinstateAdminListing,
  rejectAdminListing,
  suspendAdminListing,
} from '../admin.api';

const STATUS_TONE = {
  DRAFT: 'neutral',
  PENDING_REVIEW: 'warning',
  PUBLISHED: 'success',
  REJECTED: 'error',
  SUSPENDED: 'error',
  ARCHIVED: 'neutral',
};

export function AdminListingModerationPage() {
  const [statusFilter, setStatusFilter] = useState('PENDING_REVIEW');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [q, setQ] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  const [historyListing, setHistoryListing] = useState(null);
  const [inspectListing, setInspectListing] = useState(null);
  const [decisionModal, setDecisionModal] = useState({ open: false, type: null, listing: null });
  const [submitting, setSubmitting] = useState(false);

  const loadListings = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminListings({
        page,
        limit: 15,
        status: statusFilter,
        category: categoryFilter,
        q: searchTerm,
      });
      setItems(res.data?.items || []);
      setMeta(res.meta || { page: 1, totalPages: 1 });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load listing moderation queue.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, categoryFilter, searchTerm]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const executeDecision = async (reason) => {
    if (!decisionModal.listing) return;
    setSubmitting(true);
    setErrorMsg('');
    setBannerMsg('');
    try {
      const id = decisionModal.listing.id;
      const title = decisionModal.listing.title;
      if (decisionModal.type === 'approve') {
        await approveAdminListing(id);
        setBannerMsg(`Approved and published "${title}".`);
      } else if (decisionModal.type === 'reject') {
        await rejectAdminListing(id, reason);
        setBannerMsg(`Rejected "${title}".`);
      } else if (decisionModal.type === 'suspend') {
        await suspendAdminListing(id, reason);
        setBannerMsg(`Suspended "${title}".`);
      } else if (decisionModal.type === 'reinstate') {
        await reinstateAdminListing(id);
        setBannerMsg(`Reinstated "${title}".`);
      } else if (decisionModal.type === 'archive') {
        await archiveAdminListing(id);
        setBannerMsg(`Archived "${title}".`);
      }
      setDecisionModal({ open: false, type: null, listing: null });
      await loadListings();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to apply listing moderation action.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
          Admin Governance
        </p>
        <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
          Marketplace Listing Moderation
        </h2>
      </div>

      <Card radius="md" className="grid gap-3 md:grid-cols-12 md:items-end">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(q.trim());
            setPage(1);
          }}
          className="md:col-span-5 flex gap-2"
        >
          <div className="flex-1">
            <Input
              label="Search Listings"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Title, slug, or city..."
              leftAdornment={<Search className="h-4 w-4" />}
            />
          </div>
          <div className="self-end">
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </div>
        </form>

        <div className="md:col-span-4">
          <Select
            label="Moderation Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All listing statuses' },
              { value: 'PENDING_REVIEW', label: 'Pending Review' },
              { value: 'PUBLISHED', label: 'Published' },
              { value: 'REJECTED', label: 'Rejected' },
              { value: 'SUSPENDED', label: 'Suspended' },
              { value: 'DRAFT', label: 'Draft' },
              { value: 'ARCHIVED', label: 'Archived' },
            ]}
          />
        </div>

        <div className="md:col-span-3">
          <Select
            label="Category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All categories' },
              ...LISTING_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
            ]}
          />
        </div>
      </Card>

      {bannerMsg && (
        <p className="rounded-control bg-semantic-success-bg text-semantic-success px-4 py-3 text-sm font-medium">
          {bannerMsg}
        </p>
      )}
      {errorMsg && (
        <ErrorState
          title="Moderation error"
          description={errorMsg}
          onRetry={loadListings}
        />
      )}

      {loading ? (
        <LoadingState count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No listings in this moderation view"
          description="Submitted or published seller service listings matching your filters appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((listing) => (
            <Card key={listing.id} radius="md" className="p-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  {listing.coverImage?.url && (
                    <div className="w-28 shrink-0 hidden sm:block">
                      <TravelImage
                        src={listing.coverImage.url}
                        alt={listing.coverImage.altText || listing.title}
                        aspect="video"
                        className="rounded-control border border-surface-border"
                      />
                    </div>
                  )}
                  <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-ink-primary">{listing.title}</h3>
                    <Badge tone={STATUS_TONE[listing.status] || 'neutral'}>
                      {listing.status}
                    </Badge>
                    <Badge tone="neutral">
                      {CATEGORY_LABELS[listing.category] || listing.category}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    Provider: {listing.seller?.name} ({listing.seller?.email}) · Status:{' '}
                    {listing.seller?.sellerApplicationStatus} · {listing.serviceLocation?.city},{' '}
                    {listing.serviceLocation?.country} · {listing.pricing?.currency}{' '}
                    {listing.pricing?.amount} ({listing.pricing?.pricingType})
                  </p>
                  <p className="text-xs text-ink-secondary">{listing.shortDescription}</p>
                  {listing.moderationReason && (
                    <p className="text-xs text-semantic-error font-medium">
                      Latest moderation note: {listing.moderationReason}
                    </p>
                  )}
                </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {listing.packageDetails && (
                    <Button
                      variant="secondary"
                      leftIcon={<Eye className="h-4 w-4" />}
                      onClick={() => setInspectListing(listing)}
                    >
                      Inspect Package
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    leftIcon={<History className="h-4 w-4" />}
                    onClick={() => setHistoryListing(listing)}
                  >
                    History ({listing.reviewHistory?.length || 0})
                  </Button>
                  {(listing.status === 'PENDING_REVIEW' || listing.status === 'REJECTED') && (
                    <Button
                      variant="primary"
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => setDecisionModal({ open: true, type: 'approve', listing })}
                    >
                      Approve
                    </Button>
                  )}
                  {listing.status === 'PENDING_REVIEW' && (
                    <Button
                      variant="danger"
                      leftIcon={<XCircle className="h-4 w-4" />}
                      onClick={() => setDecisionModal({ open: true, type: 'reject', listing })}
                    >
                      Reject
                    </Button>
                  )}
                  {listing.status === 'PUBLISHED' && (
                    <Button
                      variant="danger"
                      leftIcon={<ShieldOff className="h-4 w-4" />}
                      onClick={() => setDecisionModal({ open: true, type: 'suspend', listing })}
                    >
                      Suspend
                    </Button>
                  )}
                  {listing.status === 'SUSPENDED' && (
                    <Button
                      variant="primary"
                      leftIcon={<RotateCcw className="h-4 w-4" />}
                      onClick={() => setDecisionModal({ open: true, type: 'reinstate', listing })}
                    >
                      Reinstate
                    </Button>
                  )}
                  {listing.status !== 'ARCHIVED' && (
                    <Button
                      variant="secondary"
                      leftIcon={<Archive className="h-4 w-4" />}
                      onClick={() => setDecisionModal({ open: true, type: 'archive', listing })}
                    >
                      Archive
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-sm text-ink-secondary">
                Page {meta.page} of {meta.totalPages}
              </span>
              <Button
                variant="secondary"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(historyListing)}
        onClose={() => setHistoryListing(null)}
        title={`Moderation History: ${historyListing?.title || ''}`}
      >
        {historyListing?.reviewHistory?.length ? (
          <ul className="space-y-2.5 text-xs">
            {historyListing.reviewHistory.map((h, i) => (
              <li
                key={i}
                className="rounded-control border border-surface-border bg-surface-bg p-3 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <Badge tone="neutral">{h.action}</Badge>
                  <span className="text-ink-secondary">{new Date(h.at).toLocaleString()}</span>
                </div>
                <p className="text-ink-secondary">
                  {h.fromStatus} → {h.toStatus}
                </p>
                {h.reason && <p className="text-ink-primary">{h.reason}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-secondary">No review history recorded yet.</p>
        )}
      </Modal>

      <Modal
        open={Boolean(inspectListing)}
        onClose={() => setInspectListing(null)}
        title={`Package Review: ${inspectListing?.title || ''}`}
      >
        {inspectListing?.packageDetails && (
          <div className="space-y-3 text-xs">
            {inspectListing.coverImage?.url && (
              <TravelImage
                src={inspectListing.coverImage.url}
                alt={inspectListing.coverImage.altText || inspectListing.title}
                caption={inspectListing.coverImage.caption}
                aspect="video"
                className="rounded-control border border-surface-border"
              />
            )}
            {inspectListing.gallery?.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {inspectListing.gallery.map((g, i) => (
                  <TravelImage
                    key={`${g.publicId}-${i}`}
                    src={g.url}
                    alt={g.altText || `Gallery ${i + 1}`}
                    aspect="video"
                    className="rounded-control border border-surface-border"
                  />
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Badge tone="sage">{inspectListing.packageDetails.packageType}</Badge>
              <Badge tone="neutral">
                {inspectListing.packageDetails.durationDays}D / {inspectListing.packageDetails.durationNights}N
              </Badge>
            </div>
            {inspectListing.packageDetails.accommodationDetails && (
              <p className="text-ink-primary">
                <strong>Accommodation:</strong> {inspectListing.packageDetails.accommodationDetails}
              </p>
            )}
            {inspectListing.packageDetails.transportationDetails && (
              <p className="text-ink-primary">
                <strong>Transportation:</strong> {inspectListing.packageDetails.transportationDetails}
              </p>
            )}
            {inspectListing.packageDetails.departureSchedules?.length > 0 && (
              <div>
                <p className="font-semibold text-ink-primary mb-1">Departure Schedules:</p>
                <ul className="space-y-1">
                  {inspectListing.packageDetails.departureSchedules.map((s, i) => (
                    <li key={i} className="text-ink-secondary">
                      {String(s.startDate).slice(0, 10)} → {String(s.endDate).slice(0, 10)} (Capacity: {s.capacity})
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {inspectListing.packageDetails.itinerary?.length > 0 && (
              <div>
                <p className="font-semibold text-ink-primary mb-1">Day-Wise Itinerary:</p>
                <ul className="space-y-1.5">
                  {inspectListing.packageDetails.itinerary.map((d, i) => (
                    <li key={i} className="rounded-control border border-surface-border p-2">
                      <span className="font-semibold text-ink-primary">Day {d.dayNumber}: {d.title}</span>
                      {d.activities?.length > 0 && (
                        <p className="text-ink-secondary mt-0.5">{d.activities.join(' • ')}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmationModal
        open={decisionModal.open}
        onClose={() => setDecisionModal({ open: false, type: null, listing: null })}
        onConfirm={executeDecision}
        loading={submitting}
        requireReason={decisionModal.type === 'reject' || decisionModal.type === 'suspend'}
        reasonLabel="Moderation Reason"
        confirmVariant={
          decisionModal.type === 'reject' || decisionModal.type === 'suspend'
            ? 'danger'
            : 'primary'
        }
        confirmLabel={
          decisionModal.type === 'approve'
            ? 'Approve & Publish'
            : decisionModal.type === 'reject'
              ? 'Reject Listing'
              : decisionModal.type === 'suspend'
                ? 'Suspend Listing'
                : decisionModal.type === 'reinstate'
                  ? 'Reinstate Listing'
                  : 'Archive Listing'
        }
        title={`${decisionModal.type?.toUpperCase() || ''}: ${decisionModal.listing?.title || ''}`}
        description="This governance decision updates marketplace visibility and writes an immutable audit log entry."
      />
    </div>
  );
}
