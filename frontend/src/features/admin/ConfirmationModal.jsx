import { useEffect, useState } from 'react';
import { Button, Modal, Textarea } from '@/components/ui';

export function ConfirmationModal({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmVariant = 'primary',
  requireReason = false,
  reasonLabel = 'Reason',
  reasonPlaceholder = 'Provide a clear reason (minimum 5 characters)...',
  loading = false,
}) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setReasonError('');
    }
  }, [open]);

  const handleConfirm = async () => {
    if (requireReason && reason.trim().length < 5) {
      setReasonError('Please enter at least 5 characters.');
      return;
    }
    setReasonError('');
    await onConfirm(reason.trim());
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={confirmVariant} loading={loading} onClick={handleConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {requireReason ? (
        <Textarea
          label={reasonLabel}
          required
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={reasonPlaceholder}
          error={reasonError}
        />
      ) : (
        <p className="text-sm text-ink-secondary">
          This governance action is recorded in the immutable platform audit log.
        </p>
      )}
    </Modal>
  );
}
