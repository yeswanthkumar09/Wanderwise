import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Info, Luggage, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Select,
} from '@/components/ui';
import {
  cancelCustomerBookingRequest,
  createTripFromAcceptedBooking,
  fetchCustomerBookingRequests,
} from './marketplace.api';

const STATUS_TONE = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  REJECTED: 'error',
  CANCELLED: 'neutral',
};

export function CustomerBookingRequestsPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');
  const [creatingTripId, setCreatingTripId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchCustomerBookingRequests({ status: statusFilter });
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

  const handleCancel = async (id) => {
    setErrorMsg('');
    setBannerMsg('');
    try {
      await cancelCustomerBookingRequest(id);
      setBannerMsg('Booking request cancelled.');
      await loadData();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to cancel booking request.');
    }
  };

  const handleCreateTrip = async (id) => {
    setCreatingTripId(id);
    setErrorMsg('');
    try {
      const res = await createTripFromAcceptedBooking(id);
      const tripId = res.data?.trip?.id;
      if (tripId) {
        navigate(`/customer/trips/${tripId}`);
      } else {
        setBannerMsg('Personal trip created from accepted package.');
      }
    } catch (error) {
      setErrorMsg(error.message || 'Unable to create trip from booking request.');
    } finally {
      setCreatingTripId('');
    }
  };

  if (loading) return <LoadingState count={3} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Provider Coordination
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            My Booking Requests
          </h2>
        </div>
        <div className="w-56">
          <Select
            label="Filter Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All booking requests' },
              { value: 'PENDING', label: 'Pending' },
              { value: 'ACCEPTED', label: 'Accepted' },
              { value: 'REJECTED', label: 'Rejected' },
              { value: 'CANCELLED', label: 'Cancelled' },
            ]}
          />
        </div>
      </div>

      <Card radius="md" className="p-4 flex items-start gap-2.5 bg-surface-bg">
        <Info className="h-4 w-4 text-action-primary shrink-0 mt-0.5" />
        <p className="text-xs text-ink-secondary">
          Booking requests let you check availability and coordinate with verified providers. An
          <strong> ACCEPTED </strong>
          request indicates provider willingness to accommodate you, and does NOT process online
          payment or create a finalized commercial reservation.
        </p>
      </Card>

      {bannerMsg && (
        <p className="rounded-control bg-semantic-success-bg text-semantic-success px-4 py-3 text-sm font-medium">
          {bannerMsg}
        </p>
      )}
      {errorMsg && (
        <ErrorState
          title="Unable to load booking requests"
          description={errorMsg}
          onRetry={loadData}
        />
      )}

      {items.length === 0 ? (
        <EmptyState
          title="No booking requests submitted yet"
          description="Browse verified services in the marketplace to send a booking request."
          action={
            <Link to="/customer/marketplace">
              <Button variant="primary">Browse Marketplace</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((req) => (
            <Card key={req.id} radius="md" className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-ink-primary">
                      {req.listing?.slug ? (
                        <Link
                          to={`/customer/marketplace/${req.listing.slug}`}
                          className="hover:text-action-primary"
                        >
                          {req.listing.title}
                        </Link>
                      ) : (
                        req.listing?.title || 'Service Listing'
                      )}
                    </h3>
                    <Badge tone={STATUS_TONE[req.status] || 'neutral'}>{req.status}</Badge>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    Requested date: {new Date(req.requestedDate).toLocaleDateString()} · Group size:{' '}
                    {req.requestedGroupSize}
                    {req.departureLabel ? ` · Departure: ${req.departureLabel}` : ''}
                  </p>
                  {req.priceSnapshot && (
                    <p className="text-xs text-ink-secondary">
                      Quoted rate at submission: {req.priceSnapshot.currency}{' '}
                      {req.priceSnapshot.amount} ({req.priceSnapshot.unit} ·{' '}
                      {req.priceSnapshot.pricingType})
                    </p>
                  )}
                </div>

                {req.status === 'PENDING' && (
                  <Button
                    type="button"
                    variant="danger"
                    leftIcon={<XCircle className="h-4 w-4" />}
                    onClick={() => handleCancel(req.id)}
                  >
                    Cancel Request
                  </Button>
                )}
              </div>

              {req.customerMessage && (
                <p className="rounded-control bg-surface-bg border border-surface-border p-3 text-xs text-ink-primary">
                  Your note: {req.customerMessage}
                </p>
              )}

              {req.status === 'ACCEPTED' && (
                <div className="rounded-control bg-semantic-success-bg/40 border border-semantic-success/30 p-3 text-xs space-y-2">
                  <p className="font-semibold text-semantic-success">
                    Accepted by Provider (Non-Binding Coordination — No Payment Processed)
                  </p>
                  {req.sellerResponse && <p className="text-ink-primary">{req.sellerResponse}</p>}
                  <div className="pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      leftIcon={<Luggage className="h-3.5 w-3.5" />}
                      loading={creatingTripId === req.id}
                      onClick={() => handleCreateTrip(req.id)}
                    >
                      Create Personal Trip
                    </Button>
                  </div>
                </div>
              )}

              {req.status === 'REJECTED' && (
                <div className="rounded-control bg-semantic-error-bg/40 border border-semantic-error/30 p-3 text-xs space-y-1">
                  <p className="font-semibold text-semantic-error">Declined by Provider</p>
                  {req.rejectionReason && <p className="text-ink-primary">{req.rejectionReason}</p>}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
