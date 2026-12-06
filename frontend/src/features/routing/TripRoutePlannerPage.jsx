import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Compass,
  Info,
  Plus,
  Route,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  Input,
  LoadingState,
  Select,
} from '@/components/ui';
import { fetchTripRecommendations } from '@/features/recommendations/recommendations.api';
import { fetchTripDetails, fetchTripItinerary } from '@/features/trips/trips.api';
import {
  ROUTE_MODES,
  calculateRoute,
  fetchTripFeasibility,
  optimizeTripRoute,
} from './routing.api';

const RouteMap = lazy(() =>
  import('./RouteMap').then((mod) => ({ default: mod.RouteMap }))
);

export function TripRoutePlannerPage() {
  const { tripId } = useParams();
  const [trip, setTrip] = useState(null);
  const [stops, setStops] = useState([]);
  const [unmappedActivities, setUnmappedActivities] = useState([]);
  const [mode, setMode] = useState('DRIVING');
  const [routeResult, setRouteResult] = useState(null);
  const [optimizationPreview, setOptimizationPreview] = useState(null);
  const [feasibility, setFeasibility] = useState(null);
  const [recommendations, setRecommendations] = useState([]);
  const [recMeta, setRecMeta] = useState(null);

  const [newLabel, setNewLabel] = useState('');
  const [newLat, setNewLat] = useState('');
  const [newLng, setNewLng] = useState('');
  const [loading, setLoading] = useState(true);
  const [optimizing, setOptimizing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [detailRes, itinRes, feasRes, recRes] = await Promise.all([
        fetchTripDetails(tripId),
        fetchTripItinerary(tripId),
        fetchTripFeasibility(tripId),
        fetchTripRecommendations(tripId, { limit: 4 }),
      ]);
      setTrip(detailRes.data?.trip || null);
      setFeasibility(feasRes.data || null);
      setRecommendations(recRes.data?.items || []);
      setRecMeta(recRes.data || null);

      const initialStops = [];
      const missingCoords = [];
      for (const day of itinRes.data?.days || []) {
        for (const act of day.activities || []) {
          if (typeof act.coordinates?.lat === 'number' && typeof act.coordinates?.lng === 'number') {
            initialStops.push({
              id: act.id,
              label: act.title,
              lat: act.coordinates.lat,
              lng: act.coordinates.lng,
            });
          } else {
            missingCoords.push({
              id: act.id,
              title: act.title,
              dayNumber: day.dayNumber,
            });
          }
        }
      }
      setStops(initialStops);
      setUnmappedActivities(missingCoords);
      if (initialStops.length >= 2) {
        const routeRes = await calculateRoute({ points: initialStops, mode: 'DRIVING' });
        setRouteResult(routeRes.data?.route || null);
      } else {
        setRouteResult(null);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Unable to load route planner.');
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddStop = async (e) => {
    e.preventDefault();
    const lat = Number(newLat);
    const lng = Number(newLng);
    if (!newLabel.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const nextStops = [...stops, { id: `custom-${Date.now()}`, label: newLabel.trim(), lat, lng }];
    setStops(nextStops);
    setNewLabel('');
    setNewLat('');
    setNewLng('');
    setOptimizationPreview(null);
    if (nextStops.length >= 2) {
      const res = await calculateRoute({ points: nextStops, mode });
      setRouteResult(res.data?.route || null);
    }
  };

  const handlePreviewOptimization = async () => {
    if (stops.length < 2) return;
    setOptimizing(true);
    setErrorMsg('');
    setActionMsg('');
    try {
      const res = await optimizeTripRoute(tripId, {
        stops,
        mode,
        fixedStart: true,
        fixedEnd: false,
      });
      setOptimizationPreview(res.data || null);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to preview route optimization.');
    } finally {
      setOptimizing(false);
    }
  };

  const handleConfirmOptimization = () => {
    if (!optimizationPreview?.proposedStops) return;
    setStops(optimizationPreview.proposedStops);
    setRouteResult(optimizationPreview.routePreview || routeResult);
    setOptimizationPreview(null);
    setActionMsg('Confirmed optimized stop order.');
  };

  const handleRejectOptimization = () => {
    setOptimizationPreview(null);
    setActionMsg('Optimization rejected; original stop order preserved.');
  };

  if (loading) return <LoadingState count={4} />;
  if (errorMsg && !trip) {
    return <ErrorState title="Route planner unavailable" description={errorMsg} onRetry={loadData} />;
  }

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
          <h1 className="font-editorial text-3xl text-ink-primary">
            {trip?.title || 'Trip'} — Route & Feasibility Intelligence
          </h1>
        </div>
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

      {/* Route Planner & Map */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card radius="md" className="lg:col-span-5">
          <CardHeader title="Multi-Stop Route Planner" subtitle="Order stops & preview optimization" />
          <CardBody className="space-y-4">
            <Select
              label="Travel Mode"
              value={mode}
              onChange={async (e) => {
                const nextMode = e.target.value;
                setMode(nextMode);
                if (stops.length >= 2) {
                  const res = await calculateRoute({ points: stops, mode: nextMode });
                  setRouteResult(res.data?.route || null);
                }
              }}
            >
              {ROUTE_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-primary">Stops ({stops.length})</p>
              {stops.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  No stops with coordinates yet. Add stops below or add published destinations or attractions in the
                  Itinerary Builder.
                </p>
              ) : (
                <ol className="space-y-1.5">
                  {stops.map((s, idx) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between rounded-lg border border-border-subtle bg-surface-soft px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-ink-primary">
                        #{idx + 1} {s.label}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${s.label}`}
                        onClick={() => {
                          const next = stops.filter((_, i) => i !== idx);
                          setStops(next);
                          setOptimizationPreview(null);
                          if (next.length < 2) setRouteResult(null);
                        }}
                        className="text-ink-muted hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              {unmappedActivities.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-300 space-y-1">
                  <p className="font-semibold">
                    {unmappedActivities.length} itinerary {unmappedActivities.length === 1 ? 'activity has' : 'activities have'} no coordinates (not plotted or fabricated):
                  </p>
                  <p className="truncate">
                    {unmappedActivities.map((a) => `Day ${a.dayNumber}: ${a.title}`).join(' · ')}
                  </p>
                </div>
              )}
            </div>

            <form onSubmit={handleAddStop} className="grid gap-2 sm:grid-cols-12 items-end pt-2 border-t border-border-subtle">
              <div className="sm:col-span-5">
                <Input
                  label="Stop Name"
                  placeholder="e.g. Kyoto Station"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                />
              </div>
              <div className="sm:col-span-3">
                <Input
                  label="Lat"
                  type="number"
                  step="any"
                  value={newLat}
                  onChange={(e) => setNewLat(e.target.value)}
                />
              </div>
              <div className="sm:col-span-3">
                <Input
                  label="Lng"
                  type="number"
                  step="any"
                  value={newLng}
                  onChange={(e) => setNewLng(e.target.value)}
                />
              </div>
              <div className="sm:col-span-1">
                <Button type="submit" size="sm" variant="secondary" aria-label="Add stop">
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </form>

            <Button
              variant="primary"
              leftIcon={<Route className="h-4 w-4" />}
              disabled={stops.length < 2 || optimizing}
              onClick={handlePreviewOptimization}
              className="w-full"
            >
              {optimizing ? 'Optimizing...' : 'Preview Route Optimization'}
            </Button>

            {optimizationPreview && (
              <div className="rounded-xl border border-action-primary/40 bg-surface-soft p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink-primary">Proposed Route Order</span>
                  <Badge tone="accent">Heuristic Preview</Badge>
                </div>
                <p className="text-ink-secondary">{optimizationPreview.optimization?.explanation}</p>
                <ol className="list-decimal list-inside space-y-1 text-ink-primary">
                  {(optimizationPreview.proposedStops || []).map((s) => (
                    <li key={s.id}>{s.label}</li>
                  ))}
                </ol>
                <div className="flex gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="primary"
                    leftIcon={<Check className="h-3.5 w-3.5" />}
                    onClick={handleConfirmOptimization}
                  >
                    Confirm Order
                  </Button>
                  <Button size="sm" variant="secondary" onClick={handleRejectOptimization}>
                    Reject
                  </Button>
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        <Card radius="md" className="lg:col-span-7">
          <CardHeader
            title="Route Map & Metrics"
            subtitle={routeResult?.attribution || 'Add 2+ stops to calculate route'}
          />
          <CardBody className="space-y-4">
            <Suspense fallback={<LoadingState count={2} />}>
              <RouteMap stops={stops} geometry={routeResult?.geometry} heightClass="h-72" />
            </Suspense>

            {routeResult && stops.length >= 2 && (
              <div className="rounded-xl border border-border-subtle bg-surface-soft p-3.5 text-xs space-y-1">
                {routeResult.available ? (
                  <>
                    <div className="flex flex-wrap gap-4 font-semibold text-ink-primary">
                      <span>Distance: {routeResult.distanceKm} km</span>
                      <span>Est. Duration: {routeResult.durationMinutes} min</span>
                      <span>Mode: {routeResult.travelMode}</span>
                    </div>
                    <p className="text-ink-muted">
                      Source: {routeResult.provider} •{' '}
                      {routeResult.isStraightLineApproximation
                        ? 'Straight-line approximation'
                        : 'Road network'}{' '}
                      • {routeResult.cached ? 'Cached' : 'Fresh'} ({new Date(routeResult.retrievedAt).toLocaleTimeString()})
                    </p>
                  </>
                ) : (
                  <p className="text-amber-700">{routeResult.error}</p>
                )}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Travel Feasibility & Trip Recommendations */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card radius="md" className="lg:col-span-6">
          <CardHeader
            title="Travel Feasibility Intelligence"
            subtitle="Deterministic checks across itinerary timing, distance, coordinates, and budget"
          />
          <CardBody className="space-y-2.5">
            {(feasibility?.observations || []).length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>No feasibility errors or warnings detected for this trip.</span>
              </div>
            ) : (
              feasibility.observations.map((obs, idx) => (
                <div
                  key={`${obs.ruleId}-${idx}`}
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    obs.severity === 'ERROR'
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                      : obs.severity === 'WARNING'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                        : 'border-border-subtle bg-surface-soft text-ink-secondary'
                  }`}
                >
                  {obs.severity === 'ERROR' ? (
                    <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  ) : obs.severity === 'WARNING' ? (
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="h-4 w-4 shrink-0 mt-0.5 text-action-primary" />
                  )}
                  <div>
                    <p className="font-semibold">{obs.explanation}</p>
                    {obs.recommendedAction && (
                      <p className="text-[11px] opacity-85 mt-0.5">{obs.recommendedAction}</p>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card radius="md" className="lg:col-span-6">
          <CardHeader
            title="Recommended Destinations for This Trip"
            subtitle={
              recMeta
                ? `Source: ${recMeta.providerSource} • Algorithm: ${recMeta.algorithm}`
                : 'Based on trip budget, duration, and travel styles'
            }
          />
          <CardBody className="space-y-3">
            {recommendations.length === 0 ? (
              <p className="text-xs text-ink-muted">
                No additional published destination recommendations available for this trip.
              </p>
            ) : (
              recommendations.map((rec) => (
                <div
                  key={rec.destination.id}
                  className="rounded-xl border border-border-subtle bg-surface-soft p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={`/customer/discover/${rec.destination.slug}`}
                      className="font-semibold text-sm text-action-primary hover:underline inline-flex items-center gap-1"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      {rec.destination.name}
                    </Link>
                    <Badge tone="sage">
                      <Sparkles className="h-3 w-3 mr-1 inline" />
                      Match {Math.round(rec.score * 100)}%
                    </Badge>
                  </div>
                  <p className="text-ink-muted">
                    {rec.destination.country} • {rec.destination.categories?.join(', ')}
                  </p>
                  <ul className="list-disc list-inside text-ink-secondary">
                    {(rec.reasons || []).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
