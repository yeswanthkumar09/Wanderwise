import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CheckCircle2, Search } from 'lucide-react';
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
import { ConfirmationModal } from '../ConfirmationModal';
import { fetchSellerVerifications, updateAdminUserStatus } from '../admin.api';

const APP_STATUS_TONE = {
  PENDING_VERIFICATION: 'warning',
  VERIFIED: 'success',
  REJECTED: 'error',
};

export function AdminSellersPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [q, setQ] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');
  const [modalState, setModalState] = useState({ open: false, seller: null, nextStatus: null });
  const [submitting, setSubmitting] = useState(false);

  const loadSellers = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchSellerVerifications({ status: statusFilter, q: searchTerm, limit: 25 });
      setItems(res.data?.items || []);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load sellers directory.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchTerm]);

  useEffect(() => {
    loadSellers();
  }, [loadSellers]);

  const executeStatusChange = async (reason) => {
    if (!modalState.seller) return;
    setSubmitting(true);
    setErrorMsg('');
    setBannerMsg('');
    try {
      await updateAdminUserStatus(modalState.seller.id, {
        status: modalState.nextStatus,
        reason,
      });
      setBannerMsg(
        `Updated seller "${modalState.seller.name}" account status to ${modalState.nextStatus}.`
      );
      setModalState({ open: false, seller: null, nextStatus: null });
      await loadSellers();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to update seller account status.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Admin Governance
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            Seller Directory & Account Governance
          </h2>
        </div>
        <Link to="/admin/verifications">
          <Button variant="secondary">Open Verification Queue</Button>
        </Link>
      </div>

      <Card radius="md" className="grid gap-3 md:grid-cols-12 md:items-end">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(q.trim());
          }}
          className="md:col-span-7 flex gap-2"
        >
          <div className="flex-1">
            <Input
              label="Search Sellers"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Seller name or email..."
              leftAdornment={<Search className="h-4 w-4" />}
            />
          </div>
          <div className="self-end">
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </div>
        </form>
        <div className="md:col-span-5">
          <Select
            label="Verification Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All providers' },
              { value: 'VERIFIED', label: 'Verified' },
              { value: 'PENDING_VERIFICATION', label: 'Pending Verification' },
              { value: 'REJECTED', label: 'Rejected' },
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
          title="Seller governance error"
          description={errorMsg}
          onRetry={loadSellers}
        />
      )}

      {loading ? (
        <LoadingState count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No sellers found"
          description="Registered travel service provider accounts will appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((seller) => (
            <Card key={seller.id} radius="md" className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-ink-primary">{seller.name}</h3>
                  <Badge tone={APP_STATUS_TONE[seller.sellerApplicationStatus] || 'neutral'}>
                    {seller.sellerApplicationStatus}
                  </Badge>
                  <Badge tone={seller.status === 'ACTIVE' ? 'success' : 'error'}>
                    Account: {seller.status}
                  </Badge>
                </div>
                <p className="text-xs text-ink-secondary">
                  {seller.email} · Joined {new Date(seller.createdAt).toLocaleDateString()}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {seller.status === 'ACTIVE' ? (
                  <Button
                    variant="danger"
                    leftIcon={<Ban className="h-4 w-4" />}
                    onClick={() =>
                      setModalState({ open: true, seller, nextStatus: 'SUSPENDED' })
                    }
                  >
                    Suspend Seller
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    leftIcon={<CheckCircle2 className="h-4 w-4" />}
                    onClick={() =>
                      setModalState({ open: true, seller, nextStatus: 'ACTIVE' })
                    }
                  >
                    Reactivate Seller
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmationModal
        open={modalState.open}
        onClose={() => setModalState({ open: false, seller: null, nextStatus: null })}
        onConfirm={executeStatusChange}
        loading={submitting}
        requireReason={modalState.nextStatus === 'SUSPENDED'}
        reasonLabel="Suspension Reason"
        confirmVariant={modalState.nextStatus === 'SUSPENDED' ? 'danger' : 'primary'}
        confirmLabel={
          modalState.nextStatus === 'SUSPENDED' ? 'Suspend Account' : 'Reactivate Account'
        }
        title={
          modalState.nextStatus === 'SUSPENDED'
            ? `Suspend ${modalState.seller?.name || 'Seller'}`
            : `Reactivate ${modalState.seller?.name || 'Seller'}`
        }
        description="Suspending a seller immediately hides their listings from public marketplace discovery and blocks account sessions."
      />
    </div>
  );
}
