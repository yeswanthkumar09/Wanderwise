import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Check,
  Compass,
  Copy,
  Luggage,
  MapPin,
  Plus,
  Users,
  X,
} from 'lucide-react';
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
import {
  TRIP_STATUS_LABELS,
  acceptTripInvitation,
  duplicateTrip,
  fetchMyTripInvitations,
  fetchMyTrips,
  rejectTripInvitation,
} from './trips.api';

const TIMEFRAME_TABS = [
  { id: 'ALL', label: 'All Trips', countKey: 'all' },
  { id: 'UPCOMING', label: 'Upcoming', countKey: 'upcoming' },
  { id: 'IN_PROGRESS', label: 'In Progress', countKey: 'inProgress' },
  { id: 'COMPLETED', label: 'Completed', countKey: 'completed' },
  { id: 'DRAFT', label: 'Drafts', countKey: 'draft' },
  { id: 'ARCHIVED', label: 'Archived', countKey: 'archived' },
];

function statusTone(status) {
  if (status === 'READY' || status === 'COMPLETED') return 'sage';
  if (status === 'PLANNING') return 'info';
  if (status === 'DRAFT') return 'accent';
  if (status === 'CANCELLED') return 'danger';
  return 'neutral';
}

function formatDateRange(startDate, endDate) {
  if (!startDate || !endDate) return 'Dates not set yet';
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

export function TripDashboardPage() {
  const [trips, setTrips] = useState([]);
  const [counts, setCounts] = useState({});
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  const [timeframe, setTimeframe] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('updated_desc');
  const [page, setPage] = useState(1);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [tripsRes, invRes] = await Promise.all([
        fetchMyTrips({ timeframe, search, sort, page, limit: 9 }),
        fetchMyTripInvitations(),
      ]);
      setTrips(tripsRes.data?.items || []);
      setCounts(tripsRes.data?.counts || {});
      setMeta(tripsRes.data?.meta || { page: 1, totalPages: 1, total: 0 });
      setInvitations(invRes.data?.invitations || []);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load your trips.');
    } finally {
      setLoading(false);
    }
  }, [timeframe, search, sort, page]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleInvitationAction = async (invitationId, action) => {
    setActionMsg('');
    try {
      if (action === 'accept') {
        await acceptTripInvitation(invitationId);
        setActionMsg('Invitation accepted! The shared trip now appears in your dashboard.');
      } else {
        await rejectTripInvitation(invitationId);
        setActionMsg('Invitation declined.');
      }
      await loadDashboard();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to process invitation.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl text-ink-primary">My Trips</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Plan itineraries, coordinate with fellow travelers, and track estimated trip budgets.
          </p>
        </div>
        <Link to="/customer/trips/new">
          <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />}>
            Create New Trip
          </Button>
        </Link>
      </div>

      {/* Pending Invitations */}
      {invitations.length > 0 && (
        <Card radius="md" className="border-action-primary/30 bg-surface-soft">
          <CardBody className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink-primary">
                Pending Trip Invitations ({invitations.length})
              </h2>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-elevated p-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-ink-primary">
                      {inv.tripTitle || 'Shared Trip'}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      Invited by {inv.inviterName || 'Traveler'} as{' '}
                      <span className="font-semibold">{inv.role}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="primary"
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                      onClick={() => handleInvitationAction(inv.id, 'accept')}
                    >
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<X className="h-3.5 w-3.5" />}
                      onClick={() => handleInvitationAction(inv.id, 'reject')}
                    >
                      Decline
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {actionMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {actionMsg}
        </div>
      )}

      {/* Timeframe Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border-subtle pb-3">
        {TIMEFRAME_TABS.map((tab) => {
          const active = timeframe === tab.id;
          const count = counts[tab.countKey] ?? 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setTimeframe(tab.id);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-action-primary text-white'
                  : 'bg-surface-soft text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                  active ? 'bg-white/20 text-white' : 'bg-surface-elevated text-ink-muted'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Sort Controls */}
      <div className="grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-8">
          <Input
            label="Search trips"
            placeholder="Search by title, destination, or trip code..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="sm:col-span-4">
          <Select
            label="Sort by"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            <option value="updated_desc">Recently Updated</option>
            <option value="start_asc">Start Date (Earliest)</option>
            <option value="start_desc">Start Date (Latest)</option>
            <option value="created_desc">Newest Created</option>
          </Select>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <LoadingState count={3} />
      ) : errorMsg ? (
        <ErrorState title="Could not load trips" description={errorMsg} onRetry={loadDashboard} />
      ) : trips.length === 0 ? (
        <EmptyState
          icon={<Luggage className="h-8 w-8 text-action-primary" />}
          title={search || timeframe !== 'ALL' ? 'No matching trips' : 'No trips planned yet'}
          description={
            search || timeframe !== 'ALL'
              ? 'Try clearing your search or switching to a different trip status tab.'
              : 'Create your first travel plan to organize destinations, build day-by-day itineraries, and collaborate with friends.'
          }
          action={
            <Link to="/customer/trips/new">
              <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />}>
                Plan Your First Trip
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {trips.map((trip) => {
              const primaryDest = trip.destinations?.[0];
              const destinationLabel =
                trip.destinations?.length > 0
                  ? trip.destinations.map((d) => d.name).join(', ')
                  : trip.originLocation?.label || 'Destination flexible';
              return (
                <Card key={trip.id} radius="md" padding="none" className="overflow-hidden flex flex-col">
                  <div className="aspect-[16/9] w-full bg-surface-soft relative overflow-hidden">
                    {trip.coverImage?.url || primaryDest?.coverImageUrl ? (
                      <img
                        src={trip.coverImage?.url || primaryDest?.coverImageUrl}
                        alt={trip.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-emerald-900/15 via-teal-800/10 to-amber-700/15">
                        <Compass className="h-10 w-10 text-action-primary/50" />
                      </div>
                    )}
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <Badge tone={statusTone(trip.status)}>
                        {TRIP_STATUS_LABELS[trip.status] || trip.status}
                      </Badge>
                      <Badge tone="neutral">{trip.myRole || 'MEMBER'}</Badge>
                    </div>
                  </div>

                  <CardBody className="flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-editorial text-xl text-ink-primary line-clamp-1">
                          {trip.title}
                        </h3>
                        <span className="text-[11px] font-mono text-ink-muted shrink-0">
                          {trip.tripCode}
                        </span>
                      </div>

                      <p className="text-xs text-ink-secondary flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-action-primary shrink-0" />
                        <span className="line-clamp-1">{destinationLabel}</span>
                      </p>

                      <p className="text-xs text-ink-secondary flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-action-primary shrink-0" />
                        <span>
                          {formatDateRange(trip.startDate, trip.endDate)}
                          {trip.durationDays > 0 ? ` (${trip.durationDays} days)` : ''}
                        </span>
                      </p>

                      <p className="text-xs text-ink-secondary flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-action-primary shrink-0" />
                        <span>
                          {trip.travelerCount}{' '}
                          {trip.travelerCount === 1 ? 'traveler' : 'travelers'} •{' '}
                          {trip.members?.length || 1}{' '}
                          {(trip.members?.length || 1) === 1 ? 'member' : 'members'}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-border-subtle">
                      <Link to={`/customer/trips/${trip.id}`} className="flex-1">
                        <Button variant="secondary" size="sm" className="w-full">
                          Overview
                        </Button>
                      </Link>
                      <Link to={`/customer/trips/${trip.id}/itinerary`} className="flex-1">
                        <Button variant="primary" size="sm" className="w-full">
                          Itinerary
                        </Button>
                      </Link>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Duplicate ${trip.title}`}
                        leftIcon={<Copy className="h-3.5 w-3.5" />}
                        onClick={async () => {
                          try {
                            await duplicateTrip(trip.id);
                            setActionMsg(`Duplicated "${trip.title}" as a draft.`);
                            await loadDashboard();
                          } catch (err) {
                            setErrorMsg(err.message || 'Unable to duplicate trip.');
                          }
                        }}
                      >
                        Copy
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              );
            })}
          </div>

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-ink-secondary">
                Page {meta.page} of {meta.totalPages} ({meta.total} trips)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
