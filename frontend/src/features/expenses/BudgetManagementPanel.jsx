import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Input, Select } from '@/components/ui';
import { SUPPORTED_CURRENCIES } from '@/features/trips/trips.api';
import { EXPENSE_CATEGORIES, upsertTripBudget } from './expenses.api';

export function BudgetManagementPanel({
  tripId,
  budget,
  intelligence = [],
  isOwner = false,
  isArchived = false,
  onUpdated,
}) {
  const [totalBudget, setTotalBudget] = useState(String(budget?.totalBudget ?? 0));
  const [currency, setCurrency] = useState(budget?.currency || 'USD');
  const [notes, setNotes] = useState(budget?.notes || '');
  const [allocations, setAllocations] = useState({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    setTotalBudget(String(budget?.totalBudget ?? 0));
    setCurrency(budget?.currency || 'USD');
    setNotes(budget?.notes || '');
    const map = {};
    for (const c of budget?.categories || []) {
      if (c.allocated > 0) map[c.category] = String(c.allocated);
    }
    setAllocations(map);
  }, [budget]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback({ type: '', text: '' });
    try {
      const categoryAllocations = Object.entries(allocations)
        .filter(([, val]) => Number(val) > 0)
        .map(([category, val]) => ({ category, allocated: Number(val) }));

      await upsertTripBudget(tripId, {
        totalBudget: Number(totalBudget) || 0,
        currency,
        categoryAllocations,
        notes: notes.trim(),
      });
      setFeedback({ type: 'success', text: 'Authoritative trip budget saved.' });
      onUpdated?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Unable to save budget.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card radius="md">
          <CardBody>
            <p className="text-xs text-ink-muted">Configured Budget</p>
            <p className="text-xl font-semibold text-ink-primary">
              {budget?.currency || 'USD'} {(budget?.totalBudget ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              {budget?.isConfigured ? 'Authoritative budget' : 'Not configured yet'}
            </p>
          </CardBody>
        </Card>
        <Card radius="md">
          <CardBody>
            <p className="text-xs text-ink-muted">Actual Spent</p>
            <p className="text-xl font-semibold text-ink-primary">
              {budget?.currency || 'USD'} {(budget?.actualSpent ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              Utilization: {budget?.utilizationPercent ?? 0}%
            </p>
          </CardBody>
        </Card>
        <Card radius="md">
          <CardBody>
            <p className="text-xs text-ink-muted">Remaining Budget</p>
            <p
              className={`text-xl font-semibold ${
                budget?.isOverBudget ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {budget?.currency || 'USD'} {(budget?.remainingBudget ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              Unallocated: {budget?.currency || 'USD'} {(budget?.unallocated ?? 0).toLocaleString()}
            </p>
          </CardBody>
        </Card>
        <Card radius="md">
          <CardBody>
            <p className="text-xs text-ink-muted">Planned Itinerary Estimates</p>
            <p className="text-xl font-semibold text-ink-primary">
              {budget?.currency || 'USD'}{' '}
              {(budget?.totalEstimatedActivityCost ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              Estimates only — distinct from actual expenses
            </p>
          </CardBody>
        </Card>
      </div>

      {/* Deterministic Budget Intelligence */}
      <Card radius="md">
        <CardHeader
          title="Budget Intelligence"
          subtitle="Deterministic spending & threshold observations from persisted trip records"
        />
        <CardBody className="space-y-2.5">
          {intelligence.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Spending is within configured budget and category allocations.</span>
            </div>
          ) : (
            intelligence.map((item, idx) => (
              <div
                key={`${item.code}-${idx}`}
                className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                  item.severity === 'ERROR'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                    : item.severity === 'WARNING'
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                      : 'border-border-subtle bg-surface-soft text-ink-secondary'
                }`}
              >
                {item.severity === 'ERROR' ? (
                  <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                ) : item.severity === 'WARNING' ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <Info className="h-4 w-4 shrink-0 mt-0.5 text-action-primary" />
                )}
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold">{item.title}</span>
                    {item.isProjection && <Badge tone="accent">Projection</Badge>}
                  </div>
                  <p>{item.message}</p>
                </div>
              </div>
            ))
          )}
        </CardBody>
      </Card>

      {/* Budget Configuration & Category Allocations */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card radius="md" className="lg:col-span-6">
          <CardHeader
            title="Budget Configuration"
            subtitle={
              isOwner
                ? 'Configure authoritative trip budget and category limits'
                : 'Only the trip owner can modify budget configuration'
            }
          />
          <CardBody>
            <form onSubmit={handleSave} className="space-y-4">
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

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Total Budget"
                  type="number"
                  min="0"
                  step="any"
                  disabled={!isOwner || isArchived}
                  value={totalBudget}
                  onChange={(e) => setTotalBudget(e.target.value)}
                  required
                />
                <Select
                  label="Budget Currency"
                  disabled={!isOwner || isArchived}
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

              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink-primary">
                  Category Allocations (Optional)
                </p>
                <div className="grid gap-2 sm:grid-cols-2 max-h-56 overflow-y-auto pr-1">
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <div key={cat} className="flex items-center justify-between gap-2 text-xs">
                      <label htmlFor={`alloc-${cat}`} className="text-ink-secondary">
                        {cat}
                      </label>
                      <input
                        id={`alloc-${cat}`}
                        type="number"
                        min="0"
                        step="any"
                        disabled={!isOwner || isArchived}
                        placeholder="0"
                        value={allocations[cat] ?? ''}
                        onChange={(e) =>
                          setAllocations((prev) => ({ ...prev, [cat]: e.target.value }))
                        }
                        className="w-24 rounded-lg border border-border-subtle bg-surface-elevated px-2 py-1 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {isOwner && !isArchived && (
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Budget Configuration'}
                </Button>
              )}
            </form>
          </CardBody>
        </Card>

        <Card radius="md" className="lg:col-span-6">
          <CardHeader title="Category Spending vs Allocation" />
          <CardBody className="space-y-3">
            {(budget?.categories || []).length === 0 ? (
              <p className="text-xs text-ink-muted">
                No category allocations or active expenses recorded in {budget?.currency || 'USD'}{' '}
                yet.
              </p>
            ) : (
              budget.categories.map((cat) => {
                const pct =
                  cat.allocated > 0
                    ? Math.min(100, Math.round((cat.spent / cat.allocated) * 100))
                    : 0;
                return (
                  <div key={cat.category} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-ink-primary">{cat.category}</span>
                      <span className={cat.isOverAllocated ? 'text-rose-600 font-semibold' : 'text-ink-secondary'}>
                        {cat.currency} {cat.spent}
                        {cat.allocated > 0 ? ` / ${cat.allocated}` : ''}
                      </span>
                    </div>
                    {cat.allocated > 0 && (
                      <div className="h-1.5 w-full rounded-full bg-surface-soft overflow-hidden">
                        <div
                          className={`h-full ${cat.isOverAllocated ? 'bg-rose-500' : 'bg-action-primary'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
