import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Info, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  Select,
  Textarea,
} from '@/components/ui';
import {
  fetchSellerBookingRequests,
  fetchSellerVerificationStatus,
  respondToSellerBookingRequest,
} from './seller.api';

const STATUS_TONE = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  REJECTED: 'error',
  CANCELLED: 'neutral',
};

export function SellerBookingRequestsPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState([]);
  const [verified, setVerified] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  const [modalState, setModalState] = useState({ open: false, decision: null, request: null });
  const [responseMessage, setResponseMessage] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const statusRes = await fetchSellerVerificationStatus();
      if (statusRes.data?.verificationStatus !== 'VERIFIED') {
        setVerified(false);
        setItems([]);
        setLoading(false);
        return;
      }
      setVerified(true);
      const res = await fetchSellerBookingRequests({ status: statusFilter });
      setItems(res.data?.items || []);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load booking requests.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmitDecision = async (e) => {
    e.preventDefault();
    if (!modalState.request) return;
    setSubmitting(true);
    setErrorMsg('');
    setBannerMsg('');
    try {
      await respondToSellerBookingRequest(modalState.request.id, {
        decision: modalState.decision,
        responseMessage: responseMessage.trim(),
        rejectionReason: rejectionReason.trim(),
      });
      setBannerMsg(
        modalState.decision === 'ACCEPT'
          ? 'Booking request marked ACCEPTED and traveler notified.'
          : 'Booking request marked REJECTED and traveler notified.'
      );
      setModalState({ open: false, decision: null, request: null });
      setResponseMessage('');
      setRejectionReason('');
      await loadData();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to respond to booking request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState count={3} />;

  if (!verified) {
    return (
      <EmptyState
        title="Provider Verification Required"
        description="Complete verification onboarding to manage traveler booking requests."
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
            Customer Requests
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            Booking Requests
          </h2>
        </div>
        <div className="w-56">
          <Select
            label="Filter Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All statuses' },
              { value: 'PENDING', label: 'Pending' },
              { value: 'ACCEPTED', label: 'Accepted' },
              { value: 'REJECTED', label: 'Rejected' },
              { value: 'CANCELLED', label: 'Cancelled by Traveler' },
            ]}
          />
        </div>
      </div>

      <Card radius="md" className="p-4 flex items-start gap-2.5 bg-surface-bg">
        <Info className="h-4 w-4 text-action-primary shrink-0 mt-0.5" />
        <p className="text-xs text-ink-secondary">
          Important: Accepting a booking request communicates provider willingness and availability to
          the traveler. Wanderwise Phase 3 does not process online payments or finalize commercial
          reservations.
        </p>
      </Card>

      {bannerMsg && (
        <p className="rounded-control bg-semantic-success-bg text-semantic-success px-4 py-3 text-sm font-medium">
          {bannerMsg}
        </p>
      )}
      {errorMsg && (
        <ErrorState
          title="Booking request action error"
          description={errorMsg}
          onRetry={loadData}
        />
      )}

      {items.length === 0 ? (
        <EmptyState
          title="No booking requests found"
          description="Traveler booking requests submitted on your published listings will appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((req) => (
            <Card key={req.id} radius="md" className="p-5 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-ink-primary">
                      {req.listing?.title || 'Service Listing'}
                    </h3>
                    <Badge tone={STATUS_TONE[req.status] || 'neutral'}>{req.status}</Badge>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    Traveler: {req.customer?.name} ({req.customer?.email}) · Requested date:{' '}
                    {new Date(req.requestedDate).toLocaleDateString()} · Group size:{' '}
                    {req.requestedGroupSize}
                  </p>
                  {req.priceSnapshot && (
                    <p className="text-xs text-ink-secondary">
                      Price snapshot at request time: {req.priceSnapshot.currency}{' '}
                      {req.priceSnapshot.amount} ({req.priceSnapshot.unit} ·{' '}
                      {req.priceSnapshot.pricingType})
                    </p>
                  )}
                </div>

                {req.status === 'PENDING' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="primary"
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => {
                        setResponseMessage('');
                        setRejectionReason('');
                        setModalState({ open: true, decision: 'ACCEPT', request: req });
                      }}
                    >
                      Accept Request
                    </Button>
                    <Button
                      variant="danger"
                      leftIcon={<XCircle className="h-4 w-4" />}
                      onClick={() => {
                        setResponseMessage('');
                        setRejectionReason('');
                        setModalState({ open: true, decision: 'REJECT', request: req });
                      }}
                    >
                      Decline Request
                    </Button>
                  </div>
                )}
              </div>

              {req.customerMessage && (
                <p className="rounded-control bg-surface-bg border border-surface-border p-3 text-xs text-ink-primary">
                  Traveler note: {req.customerMessage}
                </p>
              )}
              {req.sellerResponse && (
                <p className="text-xs text-semantic-success font-medium">
                  Your response: {req.sellerResponse}
                </p>
              )}
              {req.rejectionReason && (
                <p className="text-xs text-semantic-error font-medium">
                  Decline reason: {req.rejectionReason}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalState.open}
        onClose={() => setModalState({ open: false, decision: null, request: null })}
        title={
          modalState.decision === 'ACCEPT'
            ? 'Accept Booking Request'
            : 'Decline Booking Request'
        }
        description={
          modalState.decision === 'ACCEPT'
            ? 'Confirm you can accommodate the traveler on the requested date. This is a non-binding coordination response (no payment or final reservation).'
            : 'Provide a clear reason so the traveler knows why the request could not be accommodated.'
        }
      >
        <form onSubmit={handleSubmitDecision} className="space-y-4">
          {modalState.decision === 'REJECT' && (
            <Textarea
              label="Rejection Reason"
              required
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Explain why this date or group size cannot be fulfilled (min 5 characters)."
            />
          )}
          <Textarea
            label="Message to Traveler (optional)"
            rows={3}
            value={responseMessage}
            onChange={(e) => setResponseMessage(e.target.value)}
            placeholder="Share next coordination steps or timing details."
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalState({ open: false, decision: null, request: null })}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              loading={submitting}
              variant={modalState.decision === 'REJECT' ? 'danger' : 'primary'}
            >
              {modalState.decision === 'ACCEPT' ? 'Confirm Acceptance' : 'Confirm Decline'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
