import { useEffect, useState } from 'react';
import { FileText, Trash2 } from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui';
import { deleteExpenseReceipt, fetchExpenseReceipt } from './expenses.api';

export function ExpenseDetailModal({
  expense,
  tripId,
  canModify,
  onClose,
  onEdit,
  onVoid,
  onReceiptChanged,
}) {
  const [receiptAccess, setReceiptAccess] = useState(null);
  const [receiptError, setReceiptError] = useState('');

  useEffect(() => {
    let active = true;
    setReceiptAccess(null);
    setReceiptError('');
    if (!expense?.receipt?.publicId) return undefined;

    fetchExpenseReceipt(tripId, expense.id)
      .then((res) => {
        if (active) setReceiptAccess(res.data || null);
      })
      .catch((err) => {
        if (active) setReceiptError(err.message || 'Unable to load receipt access.');
      });
    return () => {
      active = false;
    };
  }, [expense, tripId]);

  if (!expense) return null;

  const handleDeleteReceipt = async () => {
    try {
      await deleteExpenseReceipt(tripId, expense.id);
      onReceiptChanged?.();
      onClose?.();
    } catch (err) {
      setReceiptError(err.message || 'Unable to remove receipt.');
    }
  };

  return (
    <Modal open={Boolean(expense)} onClose={onClose} title={expense.title} size="md">
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={expense.status === 'VOIDED' ? 'danger' : 'sage'}>{expense.status}</Badge>
          <Badge tone="info">{expense.category}</Badge>
          <Badge tone="neutral">{expense.splitType} Split</Badge>
          <Badge tone="neutral">{expense.paymentMethod.replace(/_/g, ' ')}</Badge>
        </div>

        <div className="rounded-xl bg-surface-soft p-3.5 grid grid-cols-2 gap-3 text-xs">
          <div>
            <p className="text-ink-muted">Total Amount</p>
            <p className="text-base font-semibold text-ink-primary">
              {expense.currency} {expense.amount}
            </p>
          </div>
          <div>
            <p className="text-ink-muted">Paid By</p>
            <p className="font-semibold text-ink-primary">{expense.paidByName}</p>
          </div>
          <div>
            <p className="text-ink-muted">Expense Date</p>
            <p className="font-medium text-ink-primary">
              {new Date(expense.expenseDate).toLocaleDateString()}
            </p>
          </div>
          <div>
            <p className="text-ink-muted">Recorded By</p>
            <p className="font-medium text-ink-primary">{expense.createdByName}</p>
          </div>
        </div>

        {expense.description && <p className="text-xs text-ink-secondary">{expense.description}</p>}
        {expense.notes && (
          <p className="text-xs rounded-lg bg-surface-soft p-2.5 text-ink-secondary">
            {expense.notes}
          </p>
        )}

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-ink-primary">Participant Shares</p>
          <ul className="space-y-1">
            {(expense.participants || []).map((p) => (
              <li
                key={p.userId}
                className="flex items-center justify-between rounded-lg border border-border-subtle px-3 py-1.5 text-xs"
              >
                <span>{p.name}</span>
                <span className="font-mono font-medium">
                  {expense.currency} {p.share}
                  {p.percentage !== null ? ` (${p.percentage}%)` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {expense.receipt?.publicId && (
          <div className="rounded-xl border border-border-subtle p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink-primary">
                <FileText className="h-4 w-4 text-action-primary" />
                {expense.receipt.originalFilename || 'Attached Receipt'}
              </span>
              {canModify && expense.status === 'ACTIVE' && (
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                  onClick={handleDeleteReceipt}
                >
                  Remove Receipt
                </Button>
              )}
            </div>
            {receiptAccess?.accessMode === 'signed_url' && (
              <a
                href={receiptAccess.signedUrl}
                target="_blank"
                rel="noreferrer"
                className="text-action-primary underline"
              >
                Open Signed Receipt (expires in {receiptAccess.expiresInSeconds}s)
              </a>
            )}
            {receiptAccess?.accessMode === 'mock_authorized_stream' && (
              <p className="text-ink-muted">{receiptAccess.notice}</p>
            )}
            {receiptError && <p className="text-rose-600">{receiptError}</p>}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-border-subtle">
          {canModify && expense.status === 'ACTIVE' && (
            <>
              <Button variant="secondary" size="sm" onClick={() => onEdit?.(expense)}>
                Edit
              </Button>
              <Button variant="danger" size="sm" onClick={() => onVoid?.(expense.id)}>
                Void Expense
              </Button>
            </>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
