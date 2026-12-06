import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, CheckCircle2, Edit3, Eye, Plus, Search, Trash2, XCircle } from 'lucide-react';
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
import {
  archiveAdminDestination,
  deleteAdminDestination,
  fetchAdminDestinations,
  publishAdminDestination,
  rejectAdminDestination,
} from '../admin.api';

const STATUS_TONE = {
  DRAFT: 'neutral',
  PENDING_REVIEW: 'warning',
  PUBLISHED: 'success',
  REJECTED: 'error',
  ARCHIVED: 'info',
};

export function AdminDestinationsPage() {
  const [q, setQ] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionBanner, setActionBanner] = useState('');

  const [modalState, setModalState] = useState({
    open: false,
    type: null,
    target: null,
  });
  const [actionLoading, setActionLoading] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminDestinations({
        page,
        limit: 12,
        status: statusFilter,
        q: searchTerm,
      });
      setItems(res.data?.items || []);
      setMeta(res.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load destinations.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, searchTerm]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const executeModalAction = async (reason) => {
    if (!modalState.target) return;
    setActionLoading(true);
    setErrorMsg('');
    setActionBanner('');
    const id = modalState.target.id;

    try {
      if (modalState.type === 'publish') {
        await publishAdminDestination(id);
        setActionBanner(`Published "${modalState.target.name}".`);
      } else if (modalState.type === 'reject') {
        await rejectAdminDestination(id, reason);
        setActionBanner(`Rejected "${modalState.target.name}".`);
      } else if (modalState.type === 'archive') {
        await archiveAdminDestination(id);
        setActionBanner(`Archived "${modalState.target.name}".`);
      } else if (modalState.type === 'delete') {
        const res = await deleteAdminDestination(id);
        setActionBanner(res.message || 'Destination updated.');
      }
      setModalState({ open: false, type: null, target: null });
      await loadList();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to perform action.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Admin Governance
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            Destination Management
          </h2>
        </div>
        <Link to="/admin/destinations/new">
          <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />}>
            Create Destination
          </Button>
        </Link>
      </div>

      <Card radius="md" className="space-y-4">
        <div className="grid gap-3 md:grid-cols-12 md:items-end">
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
                label="Search Destinations"
                placeholder="Search by name, slug, or country..."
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

          <div className="md:col-span-5">
            <Select
              label="Lifecycle Status"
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
                { value: 'ARCHIVED', label: 'Archived' },
              ]}
            />
          </div>
        </div>
      </Card>

      {actionBanner && (
        <p className="rounded-control bg-semantic-success-bg text-semantic-success px-4 py-3 text-sm font-medium">
          {actionBanner}
        </p>
      )}

      {errorMsg && (
        <ErrorState
          title="Destination action failed"
          description={errorMsg}
          onRetry={loadList}
        />
      )}

      {loading ? (
        <LoadingState count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No destination records found"
          description="Create a new destination record or clear active status/search filters."
          action={
            <Link to="/admin/destinations/new">
              <Button variant="primary">Create First Destination</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4">
            {items.map((dest) => (
              <Card key={dest.id} radius="md" className="p-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-editorial text-xl text-ink-primary">
                        {dest.name}
                      </h3>
                      <Badge tone={STATUS_TONE[dest.status] || 'neutral'}>
                        {dest.status}
                      </Badge>
                      <Badge tone="sage">
                        {dest.provenance?.classification || 'ADMIN_ENTERED'}
                      </Badge>
                    </div>
                    <p className="text-xs text-ink-secondary">
                      {[dest.cityLocality, dest.stateProvince, dest.country]
                        .filter(Boolean)
                        .join(', ')}{' '}
                      · slug: <code>{dest.slug}</code>
                    </p>
                    <p className="text-sm text-ink-secondary line-clamp-1">
                      {dest.shortDescription}
                    </p>
                    {dest.status === 'REJECTED' && dest.rejectionReason && (
                      <p className="text-xs text-semantic-error font-medium">
                        Rejection note: {dest.rejectionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link to={`/admin/destinations/${dest.id}/review`}>
                      <Button variant="secondary" leftIcon={<Eye className="h-4 w-4" />}>
                        Review
                      </Button>
                    </Link>
                    <Link to={`/admin/destinations/${dest.id}/edit`}>
                      <Button variant="soft" leftIcon={<Edit3 className="h-4 w-4" />}>
                        Edit
                      </Button>
                    </Link>

                    {['DRAFT', 'PENDING_REVIEW', 'REJECTED'].includes(dest.status) && (
                      <Button
                        variant="primary"
                        leftIcon={<CheckCircle2 className="h-4 w-4" />}
                        onClick={() =>
                          setModalState({ open: true, type: 'publish', target: dest })
                        }
                      >
                        Publish
                      </Button>
                    )}

                    {dest.status === 'PENDING_REVIEW' && (
                      <Button
                        variant="danger"
                        leftIcon={<XCircle className="h-4 w-4" />}
                        onClick={() =>
                          setModalState({ open: true, type: 'reject', target: dest })
                        }
                      >
                        Reject
                      </Button>
                    )}

                    {dest.status !== 'ARCHIVED' && (
                      <Button
                        variant="ghost"
                        leftIcon={<Archive className="h-4 w-4" />}
                        onClick={() =>
                          setModalState({ open: true, type: 'archive', target: dest })
                        }
                      >
                        Archive
                      </Button>
                    )}

                    {['DRAFT', 'REJECTED'].includes(dest.status) && (
                      <Button
                        variant="ghost"
                        className="text-semantic-error"
                        leftIcon={<Trash2 className="h-4 w-4" />}
                        onClick={() =>
                          setModalState({ open: true, type: 'delete', target: dest })
                        }
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>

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
        onClose={() => setModalState({ open: false, type: null, target: null })}
        onConfirm={executeModalAction}
        loading={actionLoading}
        requireReason={modalState.type === 'reject'}
        reasonLabel="Rejection Reason"
        confirmVariant={
          modalState.type === 'reject' || modalState.type === 'delete'
            ? 'danger'
            : 'primary'
        }
        confirmLabel={
          modalState.type === 'publish'
            ? 'Publish Destination'
            : modalState.type === 'reject'
              ? 'Reject Submission'
              : modalState.type === 'archive'
                ? 'Archive Destination'
                : 'Delete / Archive'
        }
        title={
          modalState.target
            ? `${modalState.type?.toUpperCase()}: ${modalState.target.name}`
            : 'Confirm'
        }
        description="Confirm this destination lifecycle change."
      />
    </div>
  );
}
