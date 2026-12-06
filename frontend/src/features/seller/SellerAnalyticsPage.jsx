import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui';
import { fetchSellerAnalytics, fetchSellerVerificationStatus } from './seller.api';

const PIE_COLORS = ['#173F35', '#D97736', '#3B82F6', '#6B7280'];

export function SellerAnalyticsPage() {
  const [analytics, setAnalytics] = useState(null);
  const [verified, setVerified] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const statusRes = await fetchSellerVerificationStatus();
      if (statusRes.data?.verificationStatus !== 'VERIFIED') {
        setVerified(false);
        setLoading(false);
        return;
      }
      setVerified(true);
      const res = await fetchSellerAnalytics();
      setAnalytics(res.data || null);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load listing analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading) return <LoadingState count={3} />;

  if (!verified) {
    return (
      <EmptyState
        title="Provider Verification Required"
        description="Listing performance charts unlock once your provider account is verified and you publish services."
        action={
          <Link to="/seller/profile">
            <Button variant="primary">Complete Verification</Button>
          </Link>
        }
      />
    );
  }

  if (errorMsg) {
    return (
      <ErrorState
        title="Analytics unavailable"
        description={errorMsg}
        onRetry={loadAnalytics}
      />
    );
  }

  const listings = analytics?.listingPerformance || [];
  const inquiryBreakdown = analytics?.inquiryStatusBreakdown || [];
  const bookingBreakdown = analytics?.bookingStatusBreakdown || [];

  if (
    !analytics ||
    (!analytics.hasData && inquiryBreakdown.length === 0 && bookingBreakdown.length === 0)
  ) {
    return (
      <div className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Real Database Telemetry
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            Listing & Demand Analytics
          </h2>
        </div>
        <EmptyState
          title="No analytics activity recorded yet"
          description="Views, customer inquiries, and booking requests are tracked exclusively from real traveler interactions—zero synthetic metrics are shown."
          action={
            <Link to="/seller/listings">
              <Button variant="primary">Manage Listings</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
          Real Database Telemetry
        </p>
        <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
          Listing & Demand Analytics
        </h2>
      </div>

      <Card radius="md">
        <CardHeader
          title="Listing Engagement Comparison"
          subtitle="Actual recorded detail views, customer inquiries, and booking requests per service listing"
        />
        <CardBody>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={listings} margin={{ top: 10, right: 16, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E1D8" />
                <XAxis
                  dataKey="title"
                  tick={{ fontSize: 12 }}
                  interval={0}
                  tickFormatter={(val) => (val.length > 18 ? `${val.slice(0, 18)}…` : val)}
                />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="views" name="Views" fill="#173F35" radius={[4, 4, 0, 0]} />
                <Bar dataKey="inquiries" name="Inquiries" fill="#D97736" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="bookingRequests"
                  name="Booking Requests"
                  fill="#3B82F6"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card radius="md">
          <CardHeader title="Inquiry Status Breakdown" />
          <CardBody>
            {inquiryBreakdown.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={inquiryBreakdown}
                      dataKey="count"
                      nameKey="status"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      label
                    >
                      {inquiryBreakdown.map((entry, idx) => (
                        <Cell key={entry.status} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-ink-secondary">No customer inquiries recorded yet.</p>
            )}
          </CardBody>
        </Card>

        <Card radius="md">
          <CardHeader title="Booking Request Status Breakdown" />
          <CardBody>
            {bookingBreakdown.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={bookingBreakdown}
                      dataKey="count"
                      nameKey="status"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      label
                    >
                      {bookingBreakdown.map((entry, idx) => (
                        <Cell key={entry.status} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-ink-secondary">No booking requests recorded yet.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
