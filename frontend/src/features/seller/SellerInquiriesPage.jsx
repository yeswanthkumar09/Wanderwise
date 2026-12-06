import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Select,
  Textarea,
} from '@/components/ui';
import {
  fetchSellerInquiries,
  fetchSellerVerificationStatus,
  respondToSellerInquiry,
} from './seller.api';

const STATUS_TONE = {
  OPEN: 'warning',
  RESPONDED: 'success',
  CLOSED: 'neutral',
};

export function SellerInquiriesPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState([]);
  const [verified, setVerified] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [sendingId, setSendingId] = useState('');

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
      const res = await fetchSellerInquiries({ status: statusFilter });
      setItems(res.data?.items || []);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load customer inquiries.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReply = async (inquiryId) => {
    const text = (replyDrafts[inquiryId] || '').trim();
    if (text.length < 5) {
      setErrorMsg('Please write at least 5 characters in your response.');
      return;
    }
    setSendingId(inquiryId);
    setErrorMsg('');
    setBannerMsg('');
    try {
      await respondToSellerInquiry(inquiryId, text);
      setBannerMsg('Inquiry response sent and traveler notified.');
      setReplyDrafts((prev) => ({ ...prev, [inquiryId]: '' }));
      await loadData();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to send response.');
    } finally {
      setSendingId('');
    }
  };

  if (loading) return <LoadingState count={3} />;

  if (!verified) {
    return (
      <EmptyState
        title="Provider Verification Required"
        description="Complete verification onboarding to respond to customer inquiries."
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
            Traveler Questions
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            Customer Inquiries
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
          title="Inquiry update error"
          description={errorMsg}
          onRetry={loadData}
        />
      )}

      {items.length === 0 ? (
        <EmptyState
          title="No customer inquiries yet"
          description="Questions asked by travelers on your published service listings will appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((inq) => (
            <Card key={inq.id} radius="md" className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-ink-primary">{inq.subject}</h3>
                    <Badge tone={STATUS_TONE[inq.status] || 'neutral'}>{inq.status}</Badge>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    From {inq.customer?.name} ({inq.customer?.email}) ·{' '}
                    {inq.listing?.title || 'Listing'} ·{' '}
                    {new Date(inq.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>

              <p className="rounded-control bg-surface-bg border border-surface-border p-3 text-sm text-ink-primary">
                {inq.message}
              </p>

              {inq.sellerResponse && (
                <div className="rounded-control bg-semantic-success-bg/40 border border-semantic-success/30 p-3 text-sm">
                  <p className="text-xs font-semibold text-semantic-success mb-1">Your Reply</p>
                  <p className="text-ink-primary">{inq.sellerResponse}</p>
                </div>
              )}

              {inq.status !== 'CLOSED' && (
                <div className="space-y-2 pt-1">
                  <Textarea
                    label={inq.sellerResponse ? 'Update Reply' : 'Write Reply'}
                    rows={2}
                    value={replyDrafts[inq.id] ?? ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [inq.id]: e.target.value }))
                    }
                    placeholder="Provide clear, helpful details for the traveler..."
                  />
                  <Button
                    type="button"
                    variant="primary"
                    loading={sendingId === inq.id}
                    leftIcon={<Send className="h-4 w-4" />}
                    onClick={() => handleReply(inq.id)}
                  >
                    Send Response
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
