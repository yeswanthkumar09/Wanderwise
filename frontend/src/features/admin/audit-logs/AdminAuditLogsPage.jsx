import { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  Select,
} from '@/components/ui';
import { fetchAuditLogs } from '../admin.api';

export function AdminAuditLogsPage() {
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAuditLogs({
        page,
        limit: 25,
        entityType,
        action,
      });
      setItems(res.data?.items || []);
      setMeta(res.meta || { page: 1, totalPages: 1 });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, entityType, action]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
          Immutable Security &amp; Governance Trail
        </p>
        <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
          Audit Logs
        </h2>
      </div>

      <Card radius="md" className="grid gap-3 sm:grid-cols-2">
        <Select
          label="Entity Type"
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          options={[
            { value: '', label: 'All entity types' },
            { value: 'DESTINATION', label: 'Destination' },
            { value: 'SELLER', label: 'Seller' },
            { value: 'USER', label: 'User' },
            { value: 'MEDIA', label: 'Media' },
          ]}
        />

        <Select
          label="Action"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          options={[
            { value: '', label: 'All actions' },
            { value: 'DESTINATION_CREATED', label: 'Destination Created' },
            { value: 'DESTINATION_UPDATED', label: 'Destination Updated' },
            { value: 'DESTINATION_PUBLISHED', label: 'Destination Published' },
            { value: 'DESTINATION_REJECTED', label: 'Destination Rejected' },
            { value: 'DESTINATION_ARCHIVED', label: 'Destination Archived' },
            { value: 'DESTINATION_DELETED', label: 'Destination Deleted' },
            { value: 'SELLER_APPROVED', label: 'Seller Approved' },
            { value: 'SELLER_REJECTED', label: 'Seller Rejected' },
            { value: 'USER_SUSPENDED', label: 'User Suspended' },
            { value: 'USER_REACTIVATED', label: 'User Reactivated' },
            { value: 'USER_DISABLED', label: 'User Disabled' },
          ]}
        />
      </Card>

      {errorMsg && (
        <ErrorState title="Audit logs unavailable" description={errorMsg} onRetry={loadLogs} />
      )}

      {loading ? (
        <LoadingState count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No audit log entries match your filters"
          description="Immutable administrative actions appear here automatically."
        />
      ) : (
        <div className="space-y-3">
          {items.map((log) => (
            <Card key={log.id} radius="sm" padding="sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="sage">{log.action}</Badge>
                    <Badge tone="neutral">{log.entityType}</Badge>
                    <span className="text-xs font-mono text-ink-secondary">
                      {log.entityId}
                    </span>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    Actor: <strong className="text-ink-primary">{log.actor?.email || log.actorRole}</strong>{' '}
                    · {new Date(log.createdAt).toLocaleString()}
                  </p>
                </div>

                <Button variant="secondary" onClick={() => setSelectedLog(log)}>
                  Inspect Metadata
                </Button>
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
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.action || 'Audit Entry'}
        description={
          selectedLog ? `${selectedLog.entityType} · ${selectedLog.entityId}` : ''
        }
      >
        {selectedLog && (
          <div className="space-y-3 text-xs">
            <p>
              <strong>Changed Fields:</strong>{' '}
              {selectedLog.changedFields?.length
                ? selectedLog.changedFields.join(', ')
                : 'None recorded'}
            </p>
            <p>
              <strong>Request ID:</strong> {selectedLog.requestId || 'N/A'}
            </p>
            <pre className="rounded-control bg-surface-bg border border-surface-border p-3 overflow-x-auto text-ink-primary">
              {JSON.stringify(selectedLog.metadata || {}, null, 2)}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
