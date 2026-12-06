import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, Search, ShieldOff } from 'lucide-react';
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
import { fetchAdminUsers, updateAdminUserStatus } from '../admin.api';

const STATUS_TONE = {
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  DISABLED: 'error',
};

export function AdminUsersPage() {
  const [q, setQ] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  const [modalState, setModalState] = useState({
    open: false,
    user: null,
    nextStatus: null,
  });
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminUsers({
        page,
        limit: 15,
        q: searchTerm,
        role: roleFilter,
        status: statusFilter,
      });
      setItems(res.data?.items || []);
      setMeta(res.meta || { page: 1, totalPages: 1 });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load user directory.');
    } finally {
      setLoading(false);
    }
  }, [page, searchTerm, roleFilter, statusFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleConfirmStatus = async (reason) => {
    if (!modalState.user || !modalState.nextStatus) return;
    setSubmitting(true);
    setErrorMsg('');
    setBannerMsg('');
    try {
      await updateAdminUserStatus(modalState.user.id, {
        status: modalState.nextStatus,
        reason,
      });
      setBannerMsg(
        `Updated "${modalState.user.email}" status to ${modalState.nextStatus}.`
      );
      setModalState({ open: false, user: null, nextStatus: null });
      await loadUsers();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to update user status.');
      setModalState({ open: false, user: null, nextStatus: null });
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
          User Management
        </h2>
      </div>

      <Card radius="md" className="grid gap-3 md:grid-cols-12 md:items-end">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(q.trim());
            setPage(1);
          }}
          className="md:col-span-6 flex gap-2"
        >
          <div className="flex-1">
            <Input
              label="Search Users"
              placeholder="Search name or email..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              leftAdornment={<Search className="h-4 w-4" />}
            />
          </div>
          <div className="self-end">
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </div>
        </form>

        <div className="md:col-span-3">
          <Select
            label="Role"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All roles' },
              { value: 'CUSTOMER', label: 'Customer' },
              { value: 'SELLER', label: 'Seller' },
              { value: 'ADMIN', label: 'Admin' },
            ]}
          />
        </div>

        <div className="md:col-span-3">
          <Select
            label="Account Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All statuses' },
              { value: 'ACTIVE', label: 'Active' },
              { value: 'SUSPENDED', label: 'Suspended' },
              { value: 'DISABLED', label: 'Disabled' },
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
          title="User management error"
          description={errorMsg}
          onRetry={loadUsers}
        />
      )}

      {loading ? (
        <LoadingState count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No matching user accounts"
          description="Adjust search terms or role/status filters to locate accounts."
        />
      ) : (
        <div className="space-y-4">
          {items.map((u) => (
            <Card key={u.id} radius="md" className="p-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-ink-primary">{u.name}</h3>
                    <Badge tone="sage">{u.role}</Badge>
                    <Badge tone={STATUS_TONE[u.status] || 'neutral'}>{u.status}</Badge>
                    {u.role === 'SELLER' && (
                      <Badge tone="info">{u.sellerApplicationStatus}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {u.email} · {u.emailVerified ? 'Verified' : 'Unverified'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {u.status !== 'ACTIVE' && (
                    <Button
                      variant="primary"
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() =>
                        setModalState({ open: true, user: u, nextStatus: 'ACTIVE' })
                      }
                    >
                      Reactivate
                    </Button>
                  )}
                  {u.status === 'ACTIVE' && (
                    <Button
                      variant="secondary"
                      leftIcon={<Ban className="h-4 w-4" />}
                      onClick={() =>
                        setModalState({ open: true, user: u, nextStatus: 'SUSPENDED' })
                      }
                    >
                      Suspend
                    </Button>
                  )}
                  {u.status !== 'DISABLED' && (
                    <Button
                      variant="danger"
                      leftIcon={<ShieldOff className="h-4 w-4" />}
                      onClick={() =>
                        setModalState({ open: true, user: u, nextStatus: 'DISABLED' })
                      }
                    >
                      Disable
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
        open={modalState.open}
        onClose={() => setModalState({ open: false, user: null, nextStatus: null })}
        onConfirm={handleConfirmStatus}
        loading={submitting}
        confirmVariant={modalState.nextStatus === 'ACTIVE' ? 'primary' : 'danger'}
        confirmLabel={`Set ${modalState.nextStatus || ''}`}
        title={`Change account status for ${modalState.user?.name || ''}`}
        description={`Transition ${modalState.user?.email || ''} to ${modalState.nextStatus || ''}. Active refresh sessions are revoked on suspension/disablement.`}
      />
    </div>
  );
}
