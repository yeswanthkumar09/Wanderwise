import { useState } from 'react';
import { ArrowRight, Ban, CheckCircle2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Input, Select } from '@/components/ui';
import { SUPPORTED_CURRENCIES } from '@/features/trips/trips.api';
import { PAYMENT_METHODS, recordSettlement, voidSettlement } from './expenses.api';

export function GroupBalancesPanel({
  tripId,
  members = [],
  balancesByCurrency = [],
  settlements = [],
  defaultCurrency = 'USD',
  canEdit = false,
  onUpdated,
}) {
  const [fromUserId, setFromUserId] = useState(members[0]?.userId || '');
  const [toUserId, setToUserId] = useState(members[1]?.userId || members[0]?.userId || '');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const handleRecord = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback({ type: '', text: '' });
    try {
      await recordSettlement(tripId, {
        fromUserId,
        toUserId,
        amount: Number(amount),
        currency,
        paymentMethod,
        reference: reference.trim(),
        notes: notes.trim(),
      });
      setAmount('');
      setReference('');
      setNotes('');
      setFeedback({ type: 'success', text: 'Manual settlement recorded.' });
      onUpdated?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Unable to record settlement.' });
    } finally {
      setSaving(false);
    }
  };

  const handleVoid = async (settlementId) => {
    if (!window.confirm('Void this settlement record? Member balances will be recalculated.')) {
      return;
    }
    try {
      await voidSettlement(tripId, settlementId);
      setFeedback({ type: 'success', text: 'Settlement voided and balances recalculated.' });
      onUpdated?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Unable to void settlement.' });
    }
  };

  const prefillSuggestion = (s) => {
    setFromUserId(s.fromUserId);
    setToUserId(s.toUserId);
    setAmount(String(s.amount));
    setCurrency(s.currency);
  };

  return (
    <div className="space-y-6">
      {/* Explanation */}
      <div className="rounded-xl border border-border-subtle bg-surface-soft px-4 py-3 text-xs text-ink-secondary">
        <strong>How balances work:</strong> Net balance = (Amount Paid − Fair Share) + (Settlements
        Sent − Settlements Received). Positive balances mean a member should receive money; negative
        balances mean a member owes money. Recorded settlements are manually declared payment
        confirmations and are not verified by any bank or UPI provider.
      </div>

      {/* Balances by Currency */}
      {balancesByCurrency.length === 0 ? (
        <Card radius="md">
          <CardBody>
            <p className="text-sm text-ink-muted">
              No active expenses or settlements recorded yet.
            </p>
          </CardBody>
        </Card>
      ) : (
        balancesByCurrency.map((bucket) => (
          <div key={bucket.currency} className="grid gap-6 lg:grid-cols-12">
            <Card radius="md" className="lg:col-span-7">
              <CardHeader title={`Member Balances (${bucket.currency})`} />
              <CardBody className="space-y-2.5">
                {bucket.members.map((m) => (
                  <div
                    key={m.userId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-soft p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink-primary">{m.name}</p>
                      <p className="text-ink-muted">
                        Paid {bucket.currency} {m.paid} • Share {bucket.currency} {m.share}
                      </p>
                    </div>
                    <div className="text-right">
                      {m.netBalance > 0 ? (
                        <Badge tone="sage">
                          Should receive {bucket.currency} {m.netBalance}
                        </Badge>
                      ) : m.netBalance < 0 ? (
                        <Badge tone="danger">
                          Owes {bucket.currency} {Math.abs(m.netBalance)}
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Settled</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </CardBody>
            </Card>

            <Card radius="md" className="lg:col-span-5">
              <CardHeader
                title={`Suggested Settlements (${bucket.currency})`}
                subtitle="Recommendations only — record manually once paid"
              />
              <CardBody className="space-y-2.5">
                {bucket.suggestedSettlements.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>All members are settled in {bucket.currency}.</span>
                  </div>
                ) : (
                  bucket.suggestedSettlements.map((s, idx) => (
                    <div
                      key={`${s.fromUserId}-${s.toUserId}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle p-3 text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink-primary">
                        <span>{s.fromUserName}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-action-primary" />
                        <span>{s.toUserName}</span>
                        <strong className="ml-1">
                          {s.currency} {s.amount}
                        </strong>
                      </span>
                      {canEdit && (
                        <Button size="sm" variant="secondary" onClick={() => prefillSuggestion(s)}>
                          Use
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </CardBody>
            </Card>
          </div>
        ))
      )}

      {/* Record Settlement + History */}
      <div className="grid gap-6 lg:grid-cols-12">
        {canEdit && (
          <Card radius="md" className="lg:col-span-5">
            <CardHeader
              title="Record Settlement"
              subtitle="Manually log a payment made between trip members"
            />
            <CardBody>
              <form onSubmit={handleRecord} className="space-y-3">
                {feedback.text && (
                  <div
                    role="alert"
                    className={`rounded-xl border px-3 py-2 text-xs ${
                      feedback.type === 'error'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-700'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700'
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                <Select
                  label="From (Payer)"
                  value={fromUserId}
                  onChange={(e) => setFromUserId(e.target.value)}
                >
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </Select>
                <Select
                  label="To (Receiver)"
                  value={toUserId}
                  onChange={(e) => setToUserId(e.target.value)}
                >
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </Select>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Settlement Amount"
                    type="number"
                    min="0.01"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                  <Select
                    label="Settlement Currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </div>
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
                <Input
                  label="Reference (Optional)"
                  placeholder="e.g. Manual cash / transfer note"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? 'Recording...' : 'Record Settlement'}
                </Button>
              </form>
            </CardBody>
          </Card>
        )}

        <Card radius="md" className={canEdit ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <CardHeader title="Settlement History" />
          <CardBody className="space-y-2.5">
            {settlements.length === 0 ? (
              <p className="text-xs text-ink-muted">No settlements recorded yet.</p>
            ) : (
              settlements.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-soft p-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink-primary">
                        {s.fromUserName} → {s.toUserName}
                      </span>
                      <span className="font-mono font-semibold">
                        {s.currency} {s.amount}
                      </span>
                      <Badge tone={s.status === 'VOIDED' ? 'danger' : 'sage'}>{s.status}</Badge>
                    </div>
                    <p className="text-ink-muted">
                      {new Date(s.settlementDate).toLocaleDateString()} •{' '}
                      {s.paymentMethod.replace(/_/g, ' ')}
                      {s.reference ? ` • Ref: ${s.reference}` : ''}
                    </p>
                  </div>
                  {canEdit && s.status === 'RECORDED' && (
                    <Button
                      size="sm"
                      variant="danger"
                      leftIcon={<Ban className="h-3.5 w-3.5" />}
                      onClick={() => handleVoid(s.id)}
                    >
                      Void
                    </Button>
                  )}
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
