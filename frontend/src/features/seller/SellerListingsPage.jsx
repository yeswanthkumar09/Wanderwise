import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Edit, PlusCircle, Search, Send, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Select,
} from '@/components/ui';
import { ConfirmationModal } from '@/features/admin/ConfirmationModal';
import { CATEGORY_LABELS, PRICING_UNIT_LABELS } from '@/features/marketplace/marketplace.api';
import {
  deleteSellerListing,
  fetchSellerListings,
  fetchSellerVerificationStatus,
  submitSellerListing,
  updateSellerListing,
} from './seller.api';

const STATUS_TONE = {
  DRAFT: 'neutral',
  PENDING_REVIEW: 'warning',
  PUBLISHED: 'success',
  REJECTED: 'error',
  SUSPENDED: 'error',
  ARCHIVED: 'neutral',
};

export function SellerListingsPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [q, setQ] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1 });
  const [verified, setVerified] = useState(true);
  const [verificationStatus, setVerificationStatus] = useState('VERIFIED');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');
  const [confirmState, setConfirmState] = useState({ open: false, type: null, listing: null });
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const statusRes = await fetchSellerVerificationStatus();
      const vStatus = statusRes.data?.verificationStatus || 'UNSUBMITTED';
      setVerificationStatus(vStatus);
      if (vStatus !== 'VERIFIED') {
        setVerified(false);
        setItems([]);
        setLoading(false);
        return;
      }
      setVerified(true);
      const res = await fetchSellerListings({
        page,
        limit: 12,
        status: statusFilter,
        q: searchTerm,
      });
      setItems(res.data?.items || []);
      setMeta(res.meta || { page: 1, totalPages: 1 });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load your service listings.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, searchTerm]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmitForReview = async (listing) => {
    setErrorMsg('');
    setBannerMsg('');
    try {
      await submitSellerListing(listing.id);
      setBannerMsg(`Submitted "${listing.title}" for administrator moderation review.`);
      await loadData();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to submit listing for review.');
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmState.listing) return;
    setSubmitting(true);
    setErrorMsg('');
    setBannerMsg('');
    try {
      if (confirmState.type === 'delete') {
        await deleteSellerListing(confirmState.listing.id);
        setBannerMsg(`Deleted "${confirmState.listing.title}".`);
      } else if (confirmState.type === 'archive') {
        await updateSellerListing(confirmState.listing.id, { archive: true });
        setBannerMsg(`Archived "${confirmState.listing.title}".`);
      }
      setConfirmState({ open: false, type: null, listing: null });
      await loadData();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to update listing.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState count={3} />;

  if (!verified) {
    return (
      <EmptyState
        title="Provider Verification Required"
        description={`Your current status is ${verificationStatus}. Complete your business profile and verification documents so an administrator can approve listing creation.`}
        action={
          <Link to="/seller/profile">
            <Button variant="primary">Go to Profile & Verification</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Service Inventory
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            My Marketplace Listings
          </h2>
        </div>
        <Link to="/seller/listings/new">
          <Button variant="primary" leftIcon={<PlusCircle className="h-4 w-4" />}>
            Create Service Listing
          </Button>
        </Link>
      </div>

      <Card radius="md" className="grid gap-3 md:grid-cols-12 md:items-end">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(q.trim());
            setPage(1);
          }}
          className="md:col-span-7 flex gap-2"
        >
          <div className="flex-1">
            <Input
              label="Search Listings"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Title or city..."
              leftAdornment={<Search className="h-4 w-4" />}
            />
          </div>
          <div className="self-end">
            <Button type="submit" variant="secondary">
              Filter
            </Button>
          </div>
        </form>
        <div className="md:col-span-5">
          <Select
            label="Moderation Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All statuses' },
              { value: 'DRAFT', label: 'Draft' },
              { value: 'PENDING_REVIEW', label: 'Pending Review' },
              { value: 'PUBLISHED', label: 'Published' },
              { value: 'REJECTED', label: 'Rejected' },
              { value: 'SUSPENDED', label: 'Suspended' },
              { value: 'ARCHIVED', label: 'Archived' },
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
          title="Listing action failed"
          description={errorMsg}
          onRetry={loadData}
        />
      )}

      {items.length === 0 ? (
        <EmptyState
          title="No service listings match this view"
          description="Create your first travel service listing and submit it for administrator moderation."
          action={
            <Link to="/seller/listings/new">
              <Button variant="primary">Create Listing</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((listing) => (
            <Card key={listing.id} radius="md" className="p-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  {listing.coverImage?.url && (
                    <img
                      src={listing.coverImage.url}
                      alt={listing.coverImage.altText || listing.title}
                      className="h-20 w-28 rounded-control object-cover border border-surface-border shrink-0 hidden sm:block"
                    />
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
                      {listing.serviceLocation?.city}, {listing.serviceLocation?.country} ·{' '}
                      {listing.pricing?.currency} {listing.pricing?.amount}{' '}
                      {PRICING_UNIT_LABELS[listing.pricing?.unit] || ''} (
                      {listing.pricing?.pricingType}) · {listing.viewCount || 0} views
                    </p>
                    {listing.moderationReason && (
                      <p className="text-xs text-semantic-error font-medium">
                        Moderation feedback: {listing.moderationReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(listing.status === 'DRAFT' || listing.status === 'REJECTED') && (
                    <Button
                      variant="primary"
                      leftIcon={<Send className="h-4 w-4" />}
                      onClick={() => handleSubmitForReview(listing)}
                    >
                      Submit for Review
                    </Button>
                  )}
                  <Link to={`/seller/listings/${listing.id}/edit`}>
                    <Button variant="secondary" leftIcon={<Edit className="h-4 w-4" />}>
                      Edit
                    </Button>
                  </Link>
                  {listing.status !== 'ARCHIVED' && (
                    <Button
                      variant="secondary"
                      leftIcon={<Archive className="h-4 w-4" />}
                      onClick={() => setConfirmState({ open: true, type: 'archive', listing })}
                    >
                      Archive
                    </Button>
                  )}
                  {(listing.status === 'DRAFT' || listing.status === 'REJECTED') && (
                    <Button
                      variant="danger"
                      leftIcon={<Trash2 className="h-4 w-4" />}
                      onClick={() => setConfirmState({ open: true, type: 'delete', listing })}
                    >
                      Delete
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

      <ConfirmationModal
        open={confirmState.open}
        onClose={() => setConfirmState({ open: false, type: null, listing: null })}
        onConfirm={executeConfirmAction}
        loading={submitting}
        confirmVariant={confirmState.type === 'delete' ? 'danger' : 'primary'}
        confirmLabel={confirmState.type === 'delete' ? 'Delete Listing' : 'Archive Listing'}
        title={
          confirmState.type === 'delete'
            ? `Delete "${confirmState.listing?.title || ''}"?`
            : `Archive "${confirmState.listing?.title || ''}"?`
        }
        description={
          confirmState.type === 'delete'
            ? 'This permanently removes the draft/rejected listing.'
            : 'Archiving removes the listing from public discovery while keeping historical inquiry and request references intact.'
        }
      />
    </div>
  );
}
