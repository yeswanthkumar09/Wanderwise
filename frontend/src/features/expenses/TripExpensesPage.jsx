import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Receipt, Wallet } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Select,
} from '@/components/ui';
import { fetchTripDetails } from '@/features/trips/trips.api';
import { useAuthStore } from '@/stores/useAuthStore';
import { BudgetManagementPanel } from './BudgetManagementPanel';
import { ExpenseDetailModal } from './ExpenseDetailModal';
import { ExpenseFormModal } from './ExpenseFormModal';
import { GroupBalancesPanel } from './GroupBalancesPanel';

const FinancialReportPanel = lazy(() =>
  import('./FinancialReportPanel').then((mod) => ({ default: mod.FinancialReportPanel }))
);
import {
  EXPENSE_CATEGORIES,
  fetchExpenses,
  fetchFinancialSummary,
  listSettlements,
  voidExpense,
} from './expenses.api';

const TABS = [
  { id: 'overview', label: 'Expenses & Overview' },
  { id: 'budget', label: 'Budget & Intelligence' },
  { id: 'balances', label: 'Group Balances & Settlements' },
  { id: 'report', label: 'Financial Report' },
];

export function TripExpensesPage() {
  const { tripId } = useParams();
  const currentUser = useAuthStore((s) => s.user);

  const [activeTab, setActiveTab] = useState('overview');
  const [trip, setTrip] = useState(null);
  const [summary, setSummary] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [detailExpense, setDetailExpense] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [detailRes, summaryRes, expRes, stlRes] = await Promise.all([
        fetchTripDetails(tripId),
        fetchFinancialSummary(tripId),
        fetchExpenses(tripId, {
          search,
          category: categoryFilter,
          status: statusFilter,
          limit: 50,
        }),
        listSettlements(tripId),
      ]);
      setTrip(detailRes.data?.trip || null);
      setSummary(summaryRes.data || null);
      setExpenses(expRes.data?.items || []);
      setSettlements(stlRes.data?.settlements || []);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to load trip expenses.');
    } finally {
      setLoading(false);
    }
  }, [tripId, search, categoryFilter, statusFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleVoidExpense = async (expenseId) => {
    if (!window.confirm('Void this expense? Voided records are excluded from active spending and balances.')) {
      return;
    }
    try {
      await voidExpense(tripId, expenseId);
      setDetailExpense(null);
      setActionMsg('Expense voided and balances recalculated.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to void expense.');
    }
  };

  if (loading && !trip) return <LoadingState count={4} />;
  if (errorMsg && !trip) {
    return (
      <ErrorState
        title="Expenses unavailable"
        description={errorMsg}
        onRetry={loadAll}
      />
    );
  }

  const isOwner = trip?.myRole === 'OWNER';
  const isArchived = trip?.status === 'ARCHIVED';
  const canEdit = (isOwner || trip?.myRole === 'EDITOR') && !isArchived;
  const members = trip?.members || [];
  const budget = summary?.budget || {};

  const canModifySpecificExpense = (exp) => {
    if (!canEdit) return false;
    if (isOwner) return true;
    return exp.createdBy === currentUser?.id || exp.paidBy === currentUser?.id;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to={`/customer/trips/${tripId}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-action-primary hover:underline mb-1"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Trip Overview</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-editorial text-3xl text-ink-primary">
              {trip?.title || 'Trip Expenses'} — Expenses & Budget
            </h1>
            <Badge tone="neutral">{trip?.myRole}</Badge>
          </div>
        </div>

        {canEdit && (
          <Button
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => {
              setEditingExpense(null);
              setFormOpen(true);
            }}
          >
            Add Expense
          </Button>
        )}
      </div>

      {actionMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {actionMsg}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border-subtle pb-3">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-action-primary text-ink-inverse'
                : 'bg-surface-soft text-ink-secondary hover:text-ink-primary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Top KPI Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card radius="md">
              <CardBody>
                <p className="text-xs text-ink-muted">Total Active Spending</p>
                <p className="text-2xl font-semibold text-ink-primary">
                  {budget.currency || 'USD'} {(budget.actualSpent ?? 0).toLocaleString()}
                </p>
                <p className="text-[11px] text-ink-muted mt-1">
                  {summary?.counts?.activeExpenses ?? 0} active expenses
                </p>
              </CardBody>
            </Card>
            <Card radius="md">
              <CardBody>
                <p className="text-xs text-ink-muted">Configured Budget</p>
                <p className="text-2xl font-semibold text-ink-primary">
                  {budget.currency || 'USD'} {(budget.totalBudget ?? 0).toLocaleString()}
                </p>
                <p className="text-[11px] text-ink-muted mt-1">
                  {budget.utilizationPercent ?? 0}% utilized
                </p>
              </CardBody>
            </Card>
            <Card radius="md">
              <CardBody>
                <p className="text-xs text-ink-muted">Remaining Budget</p>
                <p
                  className={`text-2xl font-semibold ${
                    budget.isOverBudget ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {budget.currency || 'USD'} {(budget.remainingBudget ?? 0).toLocaleString()}
                </p>
              </CardBody>
            </Card>
            <Card radius="md">
              <CardBody>
                <p className="text-xs text-ink-muted">Recorded Settlements</p>
                <p className="text-2xl font-semibold text-ink-primary">
                  {summary?.counts?.recordedSettlements ?? 0}
                </p>
                <p className="text-[11px] text-ink-muted mt-1">Manual confirmations</p>
              </CardBody>
            </Card>
          </div>

          {/* Filters */}
          <div className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <Input
                label="Search Expenses"
                placeholder="Search title, description, or notes..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="sm:col-span-3">
              <Select
                label="Category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="">All Categories</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-3">
              <Select
                label="Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="VOIDED">VOIDED</option>
              </Select>
            </div>
          </div>

          {/* Transactions List */}
          {expenses.length === 0 ? (
            <EmptyState
              icon={<Wallet className="h-8 w-8 text-action-primary" />}
              title="No expenses recorded yet"
              description="Track accommodation, meals, transport, and shared group costs with automatic splits."
              action={
                canEdit ? (
                  <Button
                    variant="primary"
                    leftIcon={<Plus className="h-4 w-4" />}
                    onClick={() => {
                      setEditingExpense(null);
                      setFormOpen(true);
                    }}
                  >
                    Add First Expense
                  </Button>
                ) : null
              }
            />
          ) : (
            <div className="space-y-3">
              {expenses.map((exp) => (
                <Card key={exp.id} radius="md">
                  <CardBody className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-ink-primary">{exp.title}</h3>
                        <Badge tone="info">{exp.category}</Badge>
                        <Badge tone={exp.status === 'VOIDED' ? 'danger' : 'sage'}>
                          {exp.status}
                        </Badge>
                        {exp.receipt?.publicId && (
                          <Badge tone="neutral">
                            <Receipt className="h-3 w-3 mr-1 inline" />
                            Receipt
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted">
                        Paid by <strong>{exp.paidByName}</strong> •{' '}
                        {new Date(exp.expenseDate).toLocaleDateString()} • {exp.splitType} split (
                        {exp.participants?.length || 0} members)
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-base font-semibold text-ink-primary">
                        {exp.currency} {exp.amount}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setDetailExpense(exp)}
                      >
                        Details
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'budget' && (
        <BudgetManagementPanel
          tripId={tripId}
          budget={budget}
          intelligence={summary?.intelligence || []}
          isOwner={isOwner}
          isArchived={isArchived}
          onUpdated={loadAll}
        />
      )}

      {activeTab === 'balances' && (
        <GroupBalancesPanel
          tripId={tripId}
          members={members}
          balancesByCurrency={summary?.balancesByCurrency || []}
          settlements={settlements}
          defaultCurrency={budget.currency || 'USD'}
          canEdit={canEdit}
          onUpdated={loadAll}
        />
      )}

      {activeTab === 'report' && (
        <Suspense fallback={<LoadingState count={3} />}>
          <FinancialReportPanel
            tripId={tripId}
            summary={summary}
            onError={(msg) => setErrorMsg(msg)}
          />
        </Suspense>
      )}

      <ExpenseFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingExpense(null);
        }}
        tripId={tripId}
        members={members}
        defaultCurrency={budget.currency || 'USD'}
        editingExpense={editingExpense}
        onSaved={() => {
          setActionMsg(editingExpense ? 'Expense updated.' : 'Expense added.');
          loadAll();
        }}
      />

      <ExpenseDetailModal
        expense={detailExpense}
        tripId={tripId}
        canModify={detailExpense ? canModifySpecificExpense(detailExpense) : false}
        onClose={() => setDetailExpense(null)}
        onEdit={(exp) => {
          setDetailExpense(null);
          setEditingExpense(exp);
          setFormOpen(true);
        }}
        onVoid={handleVoidExpense}
        onReceiptChanged={loadAll}
      />
    </div>
  );
}
