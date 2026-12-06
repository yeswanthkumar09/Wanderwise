import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button, Card, CardBody, CardHeader } from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';

export function FinancialReportPanel({
  tripId,
  summary,
  onError,
}) {
  const categoryData = summary?.categoryBreakdown || [];
  const dailyData = summary?.dailySpending || [];

  const handleExportCsv = async () => {
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');
      const token = useAuthStore.getState().accessToken;
      const res = await fetch(`${apiBase}/trips/${tripId}/expenses/export`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Unable to export CSV report.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `trip-${tripId}-expenses.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      onError?.(err.message || 'Unable to export CSV report.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial text-2xl text-ink-primary">Trip Financial Report</h2>
          <p className="text-xs text-ink-secondary">
            Real spending analytics derived strictly from active trip expenses and settlements
          </p>
        </div>
        <Button
          variant="primary"
          leftIcon={<Download className="h-4 w-4" />}
          onClick={handleExportCsv}
        >
          Export CSV Report
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card radius="md">
          <CardHeader title="Spending by Category" />
          <CardBody>
            {categoryData.length === 0 ? (
              <p className="text-xs text-ink-muted">No active expenses to chart yet.</p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="spent" name="Actual Spent" fill="#173F35" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>

        <Card radius="md">
          <CardHeader title="Daily Spending Trend" />
          <CardBody>
            {dailyData.length === 0 ? (
              <p className="text-xs text-ink-muted">No daily spending records yet.</p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="total" name="Daily Total" fill="#C4622D" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
