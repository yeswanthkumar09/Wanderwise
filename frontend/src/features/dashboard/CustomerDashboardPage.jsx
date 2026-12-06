import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  Bot,
  Calendar,
  Compass,
  Luggage,
  MapPin,
  Plus,
  Route,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui';
import { DestinationCard } from '@/features/destinations/DestinationCard';
import { fetchDestinationRecommendations } from '@/features/recommendations/recommendations.api';
import { fetchSavedDestinations } from '@/features/saved-destinations/savedDestinations.api';
import {
  TRIP_STATUS_LABELS,
  fetchMyTripInvitations,
  fetchMyTrips,
} from '@/features/trips/trips.api';
import { useAuthStore } from '@/stores/useAuthStore';

function formatDateRange(startDate, endDate) {
  if (!startDate || !endDate) return 'Dates flexible';
  const s = new Date(startDate).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const e = new Date(endDate).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `${s} – ${e}`;
}

function getDaysUntil(startDate) {
  if (!startDate) return null;
  const start = new Date(startDate).getTime();
  if (Number.isNaN(start)) return null;
  const diffDays = Math.ceil((start - Date.now()) / (1000 * 60 * 60 * 24));
  return diffDays;
}

export function CustomerDashboardPage() {
  const user = useAuthStore((s) => s.user);
  const [trips, setTrips] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [savedItems, setSavedItems] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [recMeta, setRecMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [tripsErrorMsg, setTripsErrorMsg] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    setTripsErrorMsg('');
    try {
      let tripsErr = '';
      const [tripsRes, invRes, savedRes, recRes] = await Promise.all([
        fetchMyTrips({ timeframe: 'ALL', sort: 'updated_desc', limit: 12 }).catch((err) => {
          tripsErr = err?.message || 'Unable to load your trips.';
          return { data: { items: [] } };
        }),
        fetchMyTripInvitations().catch(() => ({ data: { invitations: [] } })),
        fetchSavedDestinations({ limit: 3 }).catch(() => ({ data: { items: [] } })),
        fetchDestinationRecommendations({ limit: 3 }).catch(() => ({ data: { items: [] } })),
      ]);

      setTripsErrorMsg(tripsErr);
      setTrips(tripsRes.data?.items || []);
      setInvitations(invRes.data?.invitations || []);
      setSavedItems(savedRes.data?.items || []);
      const validRecs = (recRes.data?.items || []).filter(
        (r) => r?.destination?.id && r?.destination?.slug
      );
      setRecommendations(validRecs);
      setRecMeta(validRecs.length > 0 ? recRes.data || null : null);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load your travel dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const { activeTrips, completedTrips, nextAdventure } = useMemo(() => {
    const active = trips.filter(
      (t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED' && t.status !== 'ARCHIVED'
    );
    const completed = trips.filter((t) => t.status === 'COMPLETED');

    const withDates = [...active]
      .filter((t) => t.startDate)
      .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());

    return {
      activeTrips: active,
      completedTrips: completed,
      nextAdventure: withDates[0] || active[0] || null,
    };
  }, [trips]);

  if (loading) {
    return <LoadingState count={4} />;
  }

  if (errorMsg) {
    return (
      <ErrorState
        title="Unable to load your traveler dashboard"
        description={errorMsg}
        onRetry={loadDashboard}
      />
    );
  }

  const firstName = (user?.name || 'Traveler').split(' ')[0];
  const nextDays = nextAdventure ? getDaysUntil(nextAdventure.startDate) : null;

  return (
    <div className="space-y-8">
      {/* Personalized Welcome Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-surface-border pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Traveler Workspace
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl text-ink-primary">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-ink-secondary">
            {activeTrips.length > 0
              ? `You have ${activeTrips.length} active or upcoming ${activeTrips.length === 1 ? 'trip' : 'trips'} in progress.`
              : 'Explore curated destinations or start planning your next journey.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/customer/trips/new">
            <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />}>
              Create New Trip
            </Button>
          </Link>
          <Link to="/customer/discover">
            <Button variant="secondary" leftIcon={<Compass className="h-4 w-4" />}>
              Discover
            </Button>
          </Link>
          <Link to="/customer/copilot">
            <Button variant="soft" leftIcon={<Bot className="h-4 w-4" />}>
              AI Copilot
            </Button>
          </Link>
        </div>
      </div>

      {/* Pending Trip Invitations */}
      {invitations.length > 0 && (
        <Card radius="md" className="border-action-primary/35 bg-action-secondary/20">
          <CardBody className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Users className="h-5 w-5 text-action-primary shrink-0" />
              <div>
                <p className="text-sm font-semibold text-ink-primary">
                  You have {invitations.length} pending trip{' '}
                  {invitations.length === 1 ? 'invitation' : 'invitations'}
                </p>
                <p className="text-xs text-ink-secondary">
                  Review and accept invitations from your My Trips workspace.
                </p>
              </div>
            </div>
            <Link to="/customer/trips">
              <Button size="sm" variant="primary" rightIcon={<ArrowRight className="h-4 w-4" />}>
                Review Invitations
              </Button>
            </Link>
          </CardBody>
        </Card>
      )}

      {/* Trips section error (isolated so saved destinations & recommendations remain visible) */}
      {tripsErrorMsg && (
        <ErrorState
          title="Unable to load your trips"
          description={tripsErrorMsg}
          onRetry={loadDashboard}
        />
      )}

      {/* Scenario A: First-time traveler with no trips */}
      {!tripsErrorMsg && trips.length === 0 && (
        <Card radius="lg" elevated className="overflow-hidden">
          <CardBody className="p-6 sm:p-8 grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-8 space-y-3">
              <Badge tone="sage">Start Your Journey</Badge>
              <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary">
                Plan your first trip with confidence
              </h2>
              <p className="text-sm sm:text-base text-ink-secondary leading-relaxed max-w-2xl">
                Organize day-by-day itineraries, optimize multi-stop routes, split expenses
                transparently with travel companions, and consult the AI Travel Copilot.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link to="/customer/trips/new">
                  <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />}>
                    Plan Your First Trip
                  </Button>
                </Link>
                <Link to="/customer/discover">
                  <Button variant="secondary" leftIcon={<Compass className="h-4 w-4" />}>
                    Browse Destinations
                  </Button>
                </Link>
              </div>
            </div>
            <div className="lg:col-span-4 rounded-card-md bg-action-secondary/35 p-5 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 font-semibold text-ink-primary">
                <Route className="h-4 w-4 text-action-primary" />
                <span>What you can do next</span>
              </div>
              <ul className="space-y-1.5 text-xs text-ink-secondary list-disc list-inside">
                <li>Bookmark favorite destinations to compare seasons</li>
                <li>Build conflict-checked daily schedules</li>
                <li>Set a trip budget and split group expenses</li>
              </ul>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Scenario B: Next Adventure Spotlight */}
      {nextAdventure && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-2xl text-ink-primary">Next Adventure</h2>
            <Link
              to="/customer/trips"
              className="text-sm font-semibold text-action-primary hover:underline inline-flex items-center gap-1"
            >
              View all trips <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <Card radius="lg" elevated>
            <CardBody className="p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="sage">
                      {TRIP_STATUS_LABELS[nextAdventure.status] || nextAdventure.status}
                    </Badge>
                    {nextDays !== null && nextDays > 0 && (
                      <Badge tone="info">In {nextDays} days</Badge>
                    )}
                  </div>
                  <Link
                    to={`/customer/trips/${nextAdventure.id}`}
                    className="block font-editorial text-2xl sm:text-3xl text-ink-primary hover:text-action-primary transition-colors"
                  >
                    {nextAdventure.title}
                  </Link>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link to={`/customer/trips/${nextAdventure.id}/itinerary`}>
                    <Button size="sm" variant="primary" leftIcon={<Route className="h-4 w-4" />}>
                      Itinerary
                    </Button>
                  </Link>
                  <Link to={`/customer/trips/${nextAdventure.id}/expenses`}>
                    <Button size="sm" variant="secondary" leftIcon={<Wallet className="h-4 w-4" />}>
                      Budget
                    </Button>
                  </Link>
                  <Link to={`/customer/copilot?tripId=${nextAdventure.id}`}>
                    <Button size="sm" variant="soft" leftIcon={<Sparkles className="h-4 w-4" />}>
                      Ask Copilot
                    </Button>
                  </Link>
                </div>
              </div>

              <div className="flex flex-wrap gap-5 text-sm text-ink-secondary pt-2 border-t border-surface-border">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-action-primary" />
                  {formatDateRange(nextAdventure.startDate, nextAdventure.endDate)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-action-primary" />
                  {nextAdventure.travelerCount || 1}{' '}
                  {(nextAdventure.travelerCount || 1) === 1 ? 'traveler' : 'travelers'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-action-primary" />
                  {(nextAdventure.destinations || []).length} linked{' '}
                  {(nextAdventure.destinations || []).length === 1 ? 'destination' : 'destinations'}
                </span>
                {nextAdventure.budget?.estimatedTotal > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink-primary">
                    <Wallet className="h-4 w-4 text-action-primary" />
                    Budget: {nextAdventure.budget.currency || 'USD'}{' '}
                    {nextAdventure.budget.estimatedTotal}
                  </span>
                )}
              </div>
            </CardBody>
          </Card>
        </section>
      )}

      {/* Active / Planning Trips List */}
      {activeTrips.length > 1 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl text-ink-primary">Upcoming &amp; Planning</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeTrips.slice(0, 6).map((trip) => (
              <Card key={trip.id} radius="md" interactive>
                <CardHeader
                  title={
                    <Link
                      to={`/customer/trips/${trip.id}`}
                      className="hover:text-action-primary transition-colors"
                    >
                      {trip.title}
                    </Link>
                  }
                  action={
                    <Badge tone="neutral">{TRIP_STATUS_LABELS[trip.status] || trip.status}</Badge>
                  }
                />
                <CardBody className="space-y-2 text-xs text-ink-secondary">
                  <p className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-action-primary" />
                    {formatDateRange(trip.startDate, trip.endDate)}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Luggage className="h-3.5 w-3.5 text-action-primary" />
                    {trip.travelerCount || 1} travelers
                  </p>
                </CardBody>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Recently Saved Destinations */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-editorial text-2xl text-ink-primary flex items-center gap-2">
            <Bookmark className="h-5 w-5 text-action-primary" />
            Saved Destinations
          </h2>
          <Link
            to="/customer/saved"
            className="text-sm font-semibold text-action-primary hover:underline inline-flex items-center gap-1"
          >
            Manage saved <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {savedItems.length === 0 ? (
          <EmptyState
            title="No saved destinations yet"
            description="Bookmark published destinations from Discover to keep track of places you want to visit."
            action={
              <Link to="/customer/discover">
                <Button variant="secondary" size="sm">
                  Explore Destinations
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {savedItems.map((entry) => (
              <DestinationCard
                key={entry.savedId}
                destination={entry.destination}
                detailBasePath="/customer/discover"
              />
            ))}
          </div>
        )}
      </section>

      {/* Personalized / General Recommendations */}
      {recommendations.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-editorial text-2xl text-ink-primary flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-action-primary" />
              {recMeta?.isColdStart ? 'Curated Discovery Picks' : 'Recommended for You'}
            </h2>
            <Badge tone={recMeta?.isColdStart ? 'neutral' : 'sage'}>
              {recMeta?.isColdStart ? 'General Discovery' : 'Personalized'}
            </Badge>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {recommendations.map((rec) => (
              <DestinationCard
                key={rec.destination.id}
                destination={rec.destination}
                detailBasePath="/customer/discover"
              />
            ))}
          </div>
        </section>
      )}

      {/* Scenario C: Completed Trips */}
      {completedTrips.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl text-ink-primary">Completed Journeys</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {completedTrips.slice(0, 3).map((trip) => (
              <Card key={trip.id} radius="md" interactive>
                <CardHeader
                  title={
                    <Link
                      to={`/customer/trips/${trip.id}`}
                      className="hover:text-action-primary transition-colors"
                    >
                      {trip.title}
                    </Link>
                  }
                  action={<Badge tone="sage">Completed</Badge>}
                />
                <CardBody className="text-xs text-ink-secondary">
                  <p className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-action-primary" />
                    {formatDateRange(trip.startDate, trip.endDate)}
                  </p>
                </CardBody>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
