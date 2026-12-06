import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Archive, ArrowLeft, CheckCircle2, Edit3, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  LoadingState,
  TravelImage,
} from '@/components/ui';
import { ConfirmationModal } from '../ConfirmationModal';

const DestinationMap = lazy(() =>
  import('@/features/destinations/DestinationMap').then((mod) => ({ default: mod.DestinationMap }))
);
import {
  archiveAdminDestination,
  fetchAdminDestinationById,
  publishAdminDestination,
  rejectAdminDestination,
} from '../admin.api';

export function AdminDestinationReviewPage() {
  const { id } = useParams();
  const [destination, setDestination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');
  const [modalType, setModalType] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadRecord = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminDestinationById(id);
      setDestination(res.data?.destination || null);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load destination for review.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadRecord();
  }, [loadRecord]);

  const handleConfirm = async (reason) => {
    if (!destination) return;
    setActionLoading(true);
    setErrorMsg('');
    setBannerMsg('');
    try {
      if (modalType === 'publish') {
        const res = await publishAdminDestination(destination.id);
        setDestination(res.data?.destination);
        setBannerMsg('Destination published and now visible in public discovery.');
      } else if (modalType === 'reject') {
        const res = await rejectAdminDestination(destination.id, reason);
        setDestination(res.data?.destination);
        setBannerMsg('Destination rejected with feedback.');
      } else if (modalType === 'archive') {
        const res = await archiveAdminDestination(destination.id);
        setDestination(res.data?.destination);
        setBannerMsg('Destination archived and removed from public discovery.');
      }
      setModalType(null);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to update destination status.');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) return <LoadingState count={2} />;
  if (errorMsg && !destination) {
    return (
      <ErrorState
        title="Destination review unavailable"
        description={errorMsg}
        onRetry={loadRecord}
      />
    );
  }
  if (!destination) return null;

  return (
    <div className="space-y-6 max-w-content">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/admin/destinations"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-action-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Destination Management</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/admin/destinations/${destination.id}/edit`}>
            <Button variant="secondary" leftIcon={<Edit3 className="h-4 w-4" />}>
              Edit
            </Button>
          </Link>
          {['DRAFT', 'PENDING_REVIEW', 'REJECTED'].includes(destination.status) && (
            <Button
              variant="primary"
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
              onClick={() => setModalType('publish')}
            >
              Publish
            </Button>
          )}
          {destination.status === 'PENDING_REVIEW' && (
            <Button
              variant="danger"
              leftIcon={<XCircle className="h-4 w-4" />}
              onClick={() => setModalType('reject')}
            >
              Reject
            </Button>
          )}
          {destination.status !== 'ARCHIVED' && (
            <Button
              variant="ghost"
              leftIcon={<Archive className="h-4 w-4" />}
              onClick={() => setModalType('archive')}
            >
              Archive
            </Button>
          )}
        </div>
      </div>

      {bannerMsg && (
        <p className="rounded-control bg-semantic-success-bg text-semantic-success px-4 py-3 text-sm font-medium">
          {bannerMsg}
        </p>
      )}
      {errorMsg && <ErrorState title="Action error" description={errorMsg} />}

      <Card radius="md">
        <CardHeader
          title={destination.name}
          subtitle={`${[destination.cityLocality, destination.stateProvince, destination.country]
            .filter(Boolean)
            .join(', ')} · slug: ${destination.slug}`}
          action={<Badge tone="sage">{destination.status}</Badge>}
        />
        <CardBody className="space-y-4">
          {destination.coverImage?.url ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-ink-primary">Cover Photograph</span>
                {destination.coverImage.verificationStatus && (
                  <Badge
                    tone={
                      destination.coverImage.verificationStatus === 'VERIFIED'
                        ? 'sage'
                        : destination.coverImage.verificationStatus === 'REJECTED'
                          ? 'error'
                          : 'warning'
                    }
                  >
                    {destination.coverImage.verificationStatus}
                  </Badge>
                )}
                {destination.coverImage.sourceType && (
                  <Badge tone="neutral">{destination.coverImage.sourceType}</Badge>
                )}
              </div>
              <TravelImage
                src={destination.coverImage.url}
                alt={destination.coverImage.altText || destination.name}
                caption={destination.coverImage.caption}
                attribution={destination.coverImage.attribution}
                license={destination.coverImage.license}
                sourceType={destination.coverImage.sourceType}
                showCaptionBar
                showSourceBadge
                aspect="video"
                className="rounded-card-sm border border-surface-border"
              />
            </div>
          ) : (
            <p className="rounded-control border border-surface-border bg-surface-soft px-3 py-2 text-xs text-ink-secondary">
              No primary cover photograph attached yet.
            </p>
          )}
          {destination.gallery?.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-primary">
                Destination Gallery ({destination.gallery.length})
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {destination.gallery.map((g, idx) => (
                  <TravelImage
                    key={`${g.publicId}-${idx}`}
                    src={g.url}
                    alt={g.altText || `${destination.name} gallery ${idx + 1}`}
                    caption={g.caption}
                    attribution={g.attribution}
                    license={g.license}
                    sourceType={g.sourceType}
                    showCaptionBar
                    aspect="video"
                    className="rounded-control border border-surface-border"
                  />
                ))}
              </div>
            </div>
          )}
          <p className="text-sm font-medium text-ink-primary">
            {destination.shortDescription}
          </p>
          <p className="text-sm text-ink-secondary whitespace-pre-line leading-relaxed">
            {destination.detailedDescription}
          </p>

          <div className="grid gap-3 sm:grid-cols-2 pt-3 border-t border-surface-border text-xs text-ink-secondary">
            <p>
              <strong className="text-ink-primary">Provenance Classification:</strong>{' '}
              {destination.provenance?.classification || 'ADMIN_ENTERED'}
            </p>
            <p>
              <strong className="text-ink-primary">Source:</strong>{' '}
              {destination.provenance?.sourceName || 'Not specified'}
            </p>
            {destination.rejectionReason && (
              <p className="sm:col-span-2 text-semantic-error">
                <strong>Rejection Reason:</strong> {destination.rejectionReason}
              </p>
            )}
          </div>
        </CardBody>
      </Card>

      <Suspense fallback={<LoadingState count={2} />}>
        <DestinationMap destinations={[destination]} heightClass="h-72" zoom={10} />
      </Suspense>

      <ConfirmationModal
        open={Boolean(modalType)}
        onClose={() => setModalType(null)}
        onConfirm={handleConfirm}
        loading={actionLoading}
        requireReason={modalType === 'reject'}
        reasonLabel="Rejection Reason"
        confirmVariant={modalType === 'reject' ? 'danger' : 'primary'}
        confirmLabel={
          modalType === 'publish'
            ? 'Publish Destination'
            : modalType === 'reject'
              ? 'Reject Submission'
              : 'Archive Destination'
        }
        title={`Confirm ${modalType || ''} action`}
        description={`Update status for "${destination.name}".`}
      />
    </div>
  );
}
