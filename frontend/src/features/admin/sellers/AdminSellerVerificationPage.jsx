import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, FileText, History, Search, XCircle } from 'lucide-react';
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
} from '@/components/ui';
import { ConfirmationModal } from '../ConfirmationModal';
import {
  approveSellerVerification,
  fetchAdminSellerDocumentAccess,
  fetchAdminSellerVerificationById,
  fetchSellerVerifications,
  rejectSellerVerification,
} from '../admin.api';

const STATUS_TONE = {
  PENDING_VERIFICATION: 'warning',
  VERIFIED: 'success',
  REJECTED: 'error',
};

export function AdminSellerVerificationPage() {
  const [statusFilter, setStatusFilter] = useState('PENDING_VERIFICATION');
  const [q, setQ] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  const [historySeller, setHistorySeller] = useState(null);
  const [inspectDetail, setInspectDetail] = useState(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [decisionModal, setDecisionModal] = useState({
    open: false,
    type: null,
    seller: null,
  });
  const [submitting, setSubmitting] = useState(false);

  const openSellerInspector = async (sellerId) => {
    setInspectLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminSellerVerificationById(sellerId);
      setInspectDetail(res.data?.seller || res.data || null);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to inspect seller profile details.');
    } finally {
      setInspectLoading(false);
    }
  };

  const openSellerDocAccess = async (sellerId, docId) => {
    setErrorMsg('');
    try {
      const res = await fetchAdminSellerDocumentAccess(sellerId, docId);
      const url = res.data?.accessUrl;
      if (url && typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (error) {
      setErrorMsg(error.message || 'Unable to generate secure document link.');
    }
  };

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchSellerVerifications({
        page,
        limit: 15,
        status: statusFilter,
        q: searchTerm,
      });
      setItems(res.data?.items || []);
      setMeta(res.meta || { page: 1, totalPages: 1 });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load seller verification queue.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, searchTerm]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const executeDecision = async (reason) => {
    if (!decisionModal.seller) return;
    setSubmitting(true);
    setErrorMsg('');
    setBannerMsg('');
    try {
      if (decisionModal.type === 'approve') {
        await approveSellerVerification(decisionModal.seller.id);
        setBannerMsg(`Approved seller "${decisionModal.seller.name}".`);
      } else {
        await rejectSellerVerification(decisionModal.seller.id, reason);
        setBannerMsg(`Rejected seller "${decisionModal.seller.name}".`);
      }
      setDecisionModal({ open: false, type: null, seller: null });
      await loadQueue();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to process seller verification decision.');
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
          Seller Verification Queue
        </h2>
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
              label="Search Providers"
              placeholder="Search business name or email..."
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
            label="Application Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All seller applications' },
              { value: 'PENDING_VERIFICATION', label: 'Pending Verification' },
              { value: 'VERIFIED', label: 'Verified' },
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
          title="Verification action error"
          description={errorMsg}
          onRetry={loadQueue}
        />
      )}

      {loading ? (
        <LoadingState count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No seller applications in this view"
          description="Pending provider registrations appear here for administrator approval before they pass server-side verification checks."
        />
      ) : (
        <div className="space-y-4">
          {items.map((seller) => (
            <Card key={seller.id} radius="md" className="p-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-ink-primary">
                      {seller.name}
                    </h3>
                    <Badge tone={STATUS_TONE[seller.sellerApplicationStatus] || 'neutral'}>
                      {seller.sellerApplicationStatus}
                    </Badge>
                    <Badge tone={seller.emailVerified ? 'success' : 'warning'}>
                      {seller.emailVerified ? 'Email Verified' : 'Email Unverified'}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {seller.email} · Registered{' '}
                    {new Date(seller.createdAt).toLocaleDateString()}
                  </p>
                  {seller.sellerRejectionReason && (
                    <p className="text-xs text-semantic-error font-medium">
                      Latest rejection note: {seller.sellerRejectionReason}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="secondary"
                    leftIcon={<FileText className="h-4 w-4" />}
                    onClick={() => openSellerInspector(seller.id)}
                  >
                    Inspect Profile & Docs
                  </Button>
                  <Button
                    variant="secondary"
                    leftIcon={<History className="h-4 w-4" />}
                    onClick={() => setHistorySeller(seller)}
                  >
                    History ({seller.sellerVerificationHistory?.length || 0})
                  </Button>
                  {seller.sellerApplicationStatus !== 'VERIFIED' && (
                    <Button
                      variant="primary"
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() =>
                        setDecisionModal({ open: true, type: 'approve', seller })
                      }
                    >
                      Approve
                    </Button>
                  )}
                  {seller.sellerApplicationStatus !== 'REJECTED' && (
                    <Button
                      variant="danger"
                      leftIcon={<XCircle className="h-4 w-4" />}
                      onClick={() =>
                        setDecisionModal({ open: true, type: 'reject', seller })
                      }
                    >
                      Reject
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
        open={Boolean(inspectDetail) || inspectLoading}
        onClose={() => setInspectDetail(null)}
        title={`Provider Details: ${inspectDetail?.name || ''}`}
        description={inspectDetail?.email}
        size="lg"
      >
        {inspectLoading ? (
          <LoadingState count={2} />
        ) : inspectDetail?.profile ? (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2 rounded-control border border-surface-border bg-surface-bg p-3">
              <p>
                <strong>Business Name:</strong> {inspectDetail.profile.businessName || '—'}
              </p>
              <p>
                <strong>Business Type:</strong> {inspectDetail.profile.businessType || '—'}
              </p>
              <p>
                <strong>Contact:</strong> {inspectDetail.profile.contactEmail}{' '}
                {inspectDetail.profile.contactPhone
                  ? `· ${inspectDetail.profile.contactPhone}`
                  : ''}
              </p>
              <p>
                <strong>Location:</strong> {inspectDetail.profile.city},{' '}
                {inspectDetail.profile.country}
              </p>
            </div>
            {inspectDetail.profile.businessDescription && (
              <p className="text-ink-secondary">{inspectDetail.profile.businessDescription}</p>
            )}
            <div className="space-y-2">
              <h4 className="font-semibold text-ink-primary">Submitted Verification Documents</h4>
              {inspectDetail.profile.submittedDocuments?.length ? (
                <ul className="space-y-2">
                  {inspectDetail.profile.submittedDocuments.map((doc) => (
                    <li
                      key={doc.id}
                      className="rounded-control border border-surface-border bg-surface-bg p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-ink-primary">
                          {doc.originalFilename} ({doc.documentType})
                        </p>
                        <p className="text-ink-secondary">
                          {(doc.bytes / 1024).toFixed(1)} KB
                          {doc.notes ? ` · ${doc.notes}` : ''}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                        onClick={() => openSellerDocAccess(inspectDetail.id, doc.id)}
                      >
                        Open Secure Doc
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-secondary">No verification documents uploaded yet.</p>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-secondary">
            Seller has not initialized a business profile yet.
          </p>
        )}
      </Modal>

      <Modal
        open={Boolean(historySeller)}
        onClose={() => setHistorySeller(null)}
        title={`Verification History: ${historySeller?.name || ''}`}
        description={historySeller?.email}
      >
        {historySeller?.sellerVerificationHistory?.length ? (
          <ul className="space-y-3">
            {historySeller.sellerVerificationHistory.map((entry, idx) => (
              <li
                key={idx}
                className="rounded-control border border-surface-border bg-surface-bg p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <Badge tone={entry.decision === 'VERIFIED' ? 'success' : 'error'}>
                    {entry.decision}
                  </Badge>
                  <span className="text-ink-secondary">
                    {new Date(entry.reviewedAt).toLocaleString()}
                  </span>
                </div>
                {entry.reason && <p className="text-ink-primary">{entry.reason}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-secondary">
            No verification decisions have been recorded for this seller yet.
          </p>
        )}
      </Modal>

      <ConfirmationModal
        open={decisionModal.open}
        onClose={() => setDecisionModal({ open: false, type: null, seller: null })}
        onConfirm={executeDecision}
        loading={submitting}
        requireReason={decisionModal.type === 'reject'}
        reasonLabel="Rejection Reason"
        confirmVariant={decisionModal.type === 'reject' ? 'danger' : 'primary'}
        confirmLabel={
          decisionModal.type === 'approve' ? 'Approve Seller' : 'Reject Seller'
        }
        title={
          decisionModal.type === 'approve'
            ? `Approve ${decisionModal.seller?.name || 'Seller'}`
            : `Reject ${decisionModal.seller?.name || 'Seller'}`
        }
        description="This decision updates authoritative server-side seller verification permissions."
      />
    </div>
  );
}
