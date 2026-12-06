import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Select,
} from '@/components/ui';
import { closeCustomerInquiry, fetchCustomerInquiries } from './marketplace.api';

const STATUS_TONE = {
  OPEN: 'warning',
  RESPONDED: 'success',
  CLOSED: 'neutral',
};

export function CustomerInquiriesPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchCustomerInquiries({ status: statusFilter });
      setItems(res.data?.items || []);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load your inquiries.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleClose = async (inquiryId) => {
    setErrorMsg('');
    setBannerMsg('');
    try {
      await closeCustomerInquiry(inquiryId);
      setBannerMsg('Inquiry marked as closed.');
      await loadData();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to close inquiry.');
    }
  };

  if (loading) return <LoadingState count={3} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Traveler Conversations
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            My Service Inquiries
          </h2>
        </div>
        <div className="w-52">
          <Select
            label="Filter Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All inquiries' },
              { value: 'OPEN', label: 'Open' },
              { value: 'RESPONDED', label: 'Responded' },
              { value: 'CLOSED', label: 'Closed' },
            ]}
          />
        </div>
      </div>

      {bannerMsg && (
        <p className="rounded-control bg-semantic-success-bg text-semantic-success px-4 py-3 text-sm font-medium">
          {bannerMsg}
        </p>
      )}
      {errorMsg && (
        <ErrorState
          title="Unable to load inquiries"
          description={errorMsg}
          onRetry={loadData}
        />
      )}

      {items.length === 0 ? (
        <EmptyState
          title="No marketplace inquiries yet"
          description="Ask questions directly from any published marketplace service listing to clarify logistics."
          action={
            <Link to="/customer/marketplace">
              <Button variant="primary">Explore Marketplace</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((inq) => (
            <Card key={inq.id} radius="md" className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-ink-primary">{inq.subject}</h3>
                    <Badge tone={STATUS_TONE[inq.status] || 'neutral'}>{inq.status}</Badge>
                  </div>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Service:{' '}
                    {inq.listing?.slug ? (
                      <Link
                        to={`/customer/marketplace/${inq.listing.slug}`}
                        className="text-action-primary font-medium hover:underline"
                      >
                        {inq.listing.title}
                      </Link>
                    ) : (
                      inq.listing?.title || 'Unavailable'
                    )}{' '}
                    · Sent {new Date(inq.createdAt).toLocaleString()}
                  </p>
                </div>

                {inq.status !== 'CLOSED' && (
                  <Button
                    type="button"
                    variant="secondary"
                    leftIcon={<CheckCircle2 className="h-4 w-4" />}
                    onClick={() => handleClose(inq.id)}
                  >
                    Close Inquiry
                  </Button>
                )}
              </div>

              <p className="rounded-control bg-surface-bg border border-surface-border p-3 text-sm text-ink-primary">
                {inq.message}
              </p>

              {inq.sellerResponse && (
                <div className="rounded-control bg-semantic-success-bg/40 border border-semantic-success/30 p-3 text-sm">
                  <p className="text-xs font-semibold text-semantic-success mb-1">
                    Provider Response
                  </p>
                  <p className="text-ink-primary">{inq.sellerResponse}</p>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
