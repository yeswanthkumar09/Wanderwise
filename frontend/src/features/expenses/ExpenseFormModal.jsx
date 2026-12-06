import { useEffect, useMemo, useState } from 'react';
import { Button, Input, Modal, Select, Textarea } from '@/components/ui';
import { SUPPORTED_CURRENCIES } from '@/features/trips/trips.api';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  SPLIT_TYPES,
  computeSplitPreview,
  createExpense,
  updateExpense,
  uploadExpenseReceipt,
} from './expenses.api';

export function ExpenseFormModal({
  open,
  onClose,
  tripId,
  members = [],
  defaultCurrency = 'USD',
  editingExpense = null,
  onSaved,
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [category, setCategory] = useState('FOOD');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [paidBy, setPaidBy] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CARD');
  const [splitType, setSplitType] = useState('EQUAL');
  const [selectedIds, setSelectedIds] = useState([]);
  const [customValues, setCustomValues] = useState({});
  const [notes, setNotes] = useState('');
  const [receiptFile, setReceiptFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setReceiptFile(null);
    if (editingExpense) {
      setTitle(editingExpense.title || '');
      setDescription(editingExpense.description || '');
      setAmount(String(editingExpense.amount ?? ''));
      setCurrency(editingExpense.currency || defaultCurrency);
      setCategory(editingExpense.category || 'FOOD');
      setExpenseDate(
        editingExpense.expenseDate
          ? new Date(editingExpense.expenseDate).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10)
      );
      setPaidBy(editingExpense.paidBy || members[0]?.userId || '');
      setPaymentMethod(editingExpense.paymentMethod || 'CARD');
      setSplitType(editingExpense.splitType || 'EQUAL');
      const ids = (editingExpense.participants || []).map((p) => p.userId);
      setSelectedIds(ids);
      const vals = {};
      for (const p of editingExpense.participants || []) {
        vals[p.userId] =
          editingExpense.splitType === 'PERCENTAGE' ? String(p.percentage ?? '') : String(p.share ?? '');
      }
      setCustomValues(vals);
      setNotes(editingExpense.notes || '');
    } else {
      setTitle('');
      setDescription('');
      setAmount('');
      setCurrency(defaultCurrency);
      setCategory('FOOD');
      setExpenseDate(new Date().toISOString().slice(0, 10));
      setPaidBy(members[0]?.userId || '');
      setPaymentMethod('CARD');
      setSplitType('EQUAL');
      setSelectedIds(members.map((m) => m.userId));
      setCustomValues({});
      setNotes('');
    }
  }, [open, editingExpense, members, defaultCurrency]);

  const activeParticipants = useMemo(
    () =>
      members
        .filter((m) => selectedIds.includes(m.userId))
        .map((m) => ({
          userId: m.userId,
          name: m.name,
          amount: customValues[m.userId] ?? '',
          percentage: customValues[m.userId] ?? '',
        })),
    [members, selectedIds, customValues]
  );

  const preview = useMemo(
    () => computeSplitPreview({ amount, currency, splitType, participants: activeParticipants }),
    [amount, currency, splitType, activeParticipants]
  );

  const toggleParticipant = (uid) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!preview.valid) {
      setErrorMsg(preview.error || 'Please fix the split details before saving.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        amount: Number(amount),
        currency,
        category,
        expenseDate,
        paidBy,
        paymentMethod,
        splitType,
        participants: activeParticipants.map((p) => ({
          userId: p.userId,
          ...(splitType === 'EXACT' ? { amount: Number(p.amount || 0) } : {}),
          ...(splitType === 'PERCENTAGE' ? { percentage: Number(p.percentage || 0) } : {}),
        })),
        notes: notes.trim(),
        ...(editingExpense ? { expectedVersion: editingExpense.version } : {}),
      };

      const res = editingExpense
        ? await updateExpense(tripId, editingExpense.id, payload)
        : await createExpense(tripId, payload);

      const savedExpense = res.data?.expense;
      if (receiptFile && savedExpense?.id) {
        await uploadExpenseReceipt(tripId, savedExpense.id, receiptFile);
      }

      onSaved?.();
      onClose?.();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingExpense ? 'Edit Expense' : 'Add Trip Expense'}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            {errorMsg}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Expense Title"
            placeholder="e.g. Nishiki Market Lunch"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Amount"
            type="number"
            min="0.01"
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <Select label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Input
            label="Expense Date"
            type="date"
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Select label="Paid By" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </Select>
          <Select
            label="Payment Method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
          >
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {pm.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
          <Select
            label="Split Method"
            value={splitType}
            onChange={(e) => setSplitType(e.target.value)}
          >
            {SPLIT_TYPES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </Select>
        </div>

        {/* Participants & Live Split Preview */}
        <div className="rounded-xl border border-border-subtle bg-surface-soft p-3.5 space-y-2.5">
          <p className="text-xs font-semibold text-ink-primary">
            Participants & Live Split Preview
          </p>
          <div className="space-y-2">
            {members.map((m) => {
              const checked = selectedIds.includes(m.userId);
              const shareRow = preview.shares.find((s) => s.userId === m.userId);
              return (
                <div
                  key={m.userId}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <label className="inline-flex items-center gap-2 font-medium text-ink-primary">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleParticipant(m.userId)}
                    />
                    <span>{m.name}</span>
                  </label>

                  {checked && splitType !== 'EQUAL' && (
                    <input
                      type="number"
                      min="0"
                      step="any"
                      aria-label={`${m.name} ${splitType === 'PERCENTAGE' ? 'percentage' : 'exact share'}`}
                      placeholder={splitType === 'PERCENTAGE' ? '%' : currency}
                      value={customValues[m.userId] ?? ''}
                      onChange={(e) =>
                        setCustomValues((prev) => ({ ...prev, [m.userId]: e.target.value }))
                      }
                      className="w-24 rounded-lg border border-border-subtle bg-surface-elevated px-2 py-1 text-xs"
                    />
                  )}

                  {checked && shareRow && (
                    <span className="font-mono text-ink-secondary">
                      {currency} {shareRow.share}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {!preview.valid && Number(amount) > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-300">{preview.error}</p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Textarea
            label="Notes (Optional)"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="receipt-upload" className="text-sm font-medium text-ink-primary">
              Receipt Image (Optional, JPEG/PNG/WebP)
            </label>
            <input
              id="receipt-upload"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
              className="text-xs text-ink-secondary"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving...' : editingExpense ? 'Update Expense' : 'Save Expense'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
