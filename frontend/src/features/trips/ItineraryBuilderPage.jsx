import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  MapPin,
  Plus,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Select,
  Textarea,
} from '@/components/ui';
import { fetchPublicDestinations } from '@/features/destinations/destinations.api';
import { fetchMarketplaceListings } from '@/features/marketplace/marketplace.api';
import { PlanningValidationPanel } from './PlanningValidationPanel';
import {
  applyTripItineraryOptimization,
  optimizeTripItinerary,
} from '@/features/routing/routing.api';
import {
  ACTIVITY_PRIORITY_OPTIONS,
  ACTIVITY_TYPE_OPTIONS,
  SUPPORTED_CURRENCIES,
  addItineraryActivity,
  deleteItineraryActivity,
  duplicateItineraryActivity,
  fetchTripDetails,
  fetchTripItinerary,
  generateItineraryDays,
  moveItineraryActivity,
  reorderItineraryActivities,
  updateItineraryActivity,
  updateItineraryActivityStatus,
  updateItineraryDay,
  validateTripItinerary,
} from './trips.api';

const ItineraryMap = lazy(() =>
  import('./ItineraryMap').then((mod) => ({ default: mod.ItineraryMap }))
);

function getTimeSlotLabel(startTime) {
  if (!startTime) return 'Flexible';
  const hour = Number(startTime.split(':')[0]);
  if (Number.isNaN(hour)) return 'Flexible';
  if (hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  return 'Evening';
}

function formatDayDate(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function ItineraryBuilderPage() {
  const { tripId } = useParams();
  const [trip, setTrip] = useState(null);
  const [itinerary, setItinerary] = useState(null);
  const [selectedDayId, setSelectedDayId] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [warningMsg, setWarningMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Day notes editing
  const [dayTitle, setDayTitle] = useState('');
  const [dayNotes, setDayNotes] = useState('');
  const [savingDay, setSavingDay] = useState(false);

  // Add/Edit Activity Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState(null);
  const [sourceMode, setSourceMode] = useState('CUSTOM'); // CUSTOM | DESTINATION | LISTING
  const [publishedDestinations, setPublishedDestinations] = useState([]);
  const [publishedListings, setPublishedListings] = useState([]);
  const [selectedDestId, setSelectedDestId] = useState('');
  const [selectedListingId, setSelectedListingId] = useState('');

  const [actTitle, setActTitle] = useState('');
  const [actType, setActType] = useState('CUSTOM');
  const [actStartTime, setActStartTime] = useState('');
  const [actEndTime, setActEndTime] = useState('');
  const [actLocation, setActLocation] = useState('');
  const [actCost, setActCost] = useState('0');
  const [actCurrency, setActCurrency] = useState('USD');
  const [actNotes, setActNotes] = useState('');
  const [actPriority, setActPriority] = useState('MEDIUM');
  const [savingActivity, setSavingActivity] = useState(false);
  const [selectedActivityId, setSelectedActivityId] = useState(null);
  const [validatingPlan, setValidatingPlan] = useState(false);
  const [optPreview, setOptPreview] = useState(null);
  const [optimizingDay, setOptimizingDay] = useState(false);

  const loadItinerary = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [detailRes, itinRes] = await Promise.all([
        fetchTripDetails(tripId),
        fetchTripItinerary(tripId),
      ]);
      const t = detailRes.data?.trip;
      const itin = itinRes.data;
      setTrip(t);
      setItinerary(itin);
      setActCurrency(t?.budget?.currency || 'USD');

      const days = itin?.days || [];
      if (days.length > 0) {
        setSelectedDayId((prev) => {
          const found = days.find((d) => d.id === prev);
          return found ? prev : days[0].id;
        });
      } else {
        setSelectedDayId('');
      }
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load itinerary.');
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadItinerary();
  }, [loadItinerary]);

  useEffect(() => {
    const activeDay = itinerary?.days?.find((d) => d.id === selectedDayId);
    if (activeDay) {
      setDayTitle(activeDay.title || `Day ${activeDay.dayNumber}`);
      setDayNotes(activeDay.notes || '');
    }
  }, [itinerary, selectedDayId]);

  const loadCatalogSources = async () => {
    if (publishedDestinations.length > 0 || publishedListings.length > 0) return;
    try {
      const [destRes, listRes] = await Promise.all([
        fetchPublicDestinations({ limit: 40 }),
        fetchMarketplaceListings({ limit: 40 }),
      ]);
      setPublishedDestinations(destRes.data?.items || []);
      setPublishedListings(listRes.data?.items || []);
    } catch {
      // Non-blocking
    }
  };

  const openAddModal = () => {
    setEditingActivity(null);
    setSourceMode('CUSTOM');
    setSelectedDestId('');
    setSelectedListingId('');
    setActTitle('');
    setActType('CUSTOM');
    setActStartTime('');
    setActEndTime('');
    setActLocation('');
    setActCost('0');
    setActCurrency(trip?.budget?.currency || 'USD');
    setActNotes('');
    setActPriority('MEDIUM');
    setModalOpen(true);
    loadCatalogSources();
  };

  const openEditModal = (act) => {
    setEditingActivity(act);
    setSourceMode('CUSTOM');
    setActTitle(act.title || '');
    setActType(act.activityType || 'CUSTOM');
    setActStartTime(act.startTime || '');
    setActEndTime(act.endTime || '');
    setActLocation(act.locationName || '');
    setActCost(String(act.estimatedCost ?? 0));
    setActCurrency(act.currency || trip?.budget?.currency || 'USD');
    setActNotes(act.notes || '');
    setActPriority(act.priority || 'MEDIUM');
    setModalOpen(true);
  };

  const handleSelectDestination = (destId) => {
    setSelectedDestId(destId);
    const dest = publishedDestinations.find((d) => d.id === destId);
    if (dest) {
      setActTitle(dest.name);
      setActType('DESTINATION');
      setActLocation([dest.cityLocality, dest.country].filter(Boolean).join(', '));
    }
  };

  const handleSelectListing = (listingId) => {
    setSelectedListingId(listingId);
    const item = publishedListings.find((l) => l.id === listingId);
    if (item) {
      setActTitle(item.title);
      setActType(
        item.category === 'ACCOMMODATION'
          ? 'ACCOMMODATION'
          : item.category === 'TRANSPORTATION_SERVICES'
            ? 'TRANSPORTATION'
            : item.category === 'GUIDED_TOURS'
              ? 'GUIDED_TOUR'
              : 'LOCAL_EXPERIENCE'
      );
      setActLocation(
        [item.serviceLocation?.city, item.serviceLocation?.country].filter(Boolean).join(', ')
      );
      if (typeof item.pricing?.amount === 'number') {
        setActCost(String(item.pricing.amount));
      }
      if (item.pricing?.currency) {
        setActCurrency(item.pricing.currency);
      }
    }
  };

  const handleSaveActivity = async (e) => {
    e.preventDefault();
    setSavingActivity(true);
    setWarningMsg('');
    setSuccessMsg('');
    setErrorMsg('');

    try {
      const payload = {
        title: actTitle.trim(),
        activityType: actType,
        startTime: actStartTime || null,
        endTime: actEndTime || null,
        locationName: actLocation.trim(),
        estimatedCost: Number(actCost) || 0,
        currency: actCurrency,
        notes: actNotes.trim(),
        priority: actPriority,
      };

      let res;
      if (editingActivity) {
        res = await updateItineraryActivity(tripId, editingActivity.id, payload);
      } else {
        res = await addItineraryActivity(tripId, {
          ...payload,
          dayId: selectedDayId,
          ...(sourceMode === 'DESTINATION' && selectedDestId ? { destinationId: selectedDestId } : {}),
          ...(sourceMode === 'LISTING' && selectedListingId ? { listingId: selectedListingId } : {}),
        });
      }

      if (res.data?.warnings?.length > 0) {
        setWarningMsg(res.data.warnings[0]);
      } else {
        setSuccessMsg(editingActivity ? 'Activity updated.' : 'Activity added to itinerary.');
      }

      setModalOpen(false);
      await loadItinerary();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to save activity.');
    } finally {
      setSavingActivity(false);
    }
  };

  const handleDeleteActivity = async (activityId) => {
    try {
      await deleteItineraryActivity(tripId, activityId);
      setSuccessMsg('Activity removed.');
      await loadItinerary();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to remove activity.');
    }
  };

  const handleReorder = async (day, index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= day.activities.length) return;
    const ids = day.activities.map((a) => a.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(newIndex, 0, moved);
    try {
      await reorderItineraryActivities(tripId, day.id, ids);
      await loadItinerary();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to reorder activities.');
    }
  };

  const handleMoveToDay = async (activityId, targetDayId) => {
    if (!targetDayId) return;
    setWarningMsg('');
    try {
      const res = await moveItineraryActivity(tripId, activityId, targetDayId);
      if (res.data?.warnings?.length > 0) {
        setWarningMsg(res.data.warnings[0]);
      } else {
        setSuccessMsg('Activity moved to selected day.');
      }
      await loadItinerary();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to move activity.');
    }
  };

  const handleSaveDayNotes = async (e) => {
    e.preventDefault();
    if (!selectedDayId) return;
    setSavingDay(true);
    try {
      await updateItineraryDay(tripId, selectedDayId, {
        title: dayTitle.trim(),
        notes: dayNotes.trim(),
      });
      setSuccessMsg('Day summary saved.');
      await loadItinerary();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to save day notes.');
    } finally {
      setSavingDay(false);
    }
  };

  const handleActivityStatus = async (activityId, status) => {
    setErrorMsg('');
    try {
      await updateItineraryActivityStatus(tripId, activityId, status);
      setSuccessMsg(`Activity marked ${status.toLowerCase()}.`);
      await loadItinerary();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to update activity status.');
    }
  };

  const handleDuplicateActivity = async (activityId) => {
    setErrorMsg('');
    setWarningMsg('');
    try {
      const res = await duplicateItineraryActivity(tripId, activityId);
      if (res.data?.warnings?.length > 0) {
        setWarningMsg(res.data.warnings[0]);
      } else {
        setSuccessMsg('Activity duplicated.');
      }
      await loadItinerary();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to duplicate activity.');
    }
  };

  const handleRevalidate = async () => {
    setValidatingPlan(true);
    try {
      const res = await validateTripItinerary(tripId);
      setItinerary((prev) =>
        prev
          ? {
              ...prev,
              validation: res.data?.validation || prev.validation,
              progress: res.data?.progress || prev.progress,
            }
          : prev
      );
    } catch (error) {
      setErrorMsg(error.message || 'Unable to validate itinerary.');
    } finally {
      setValidatingPlan(false);
    }
  };

  const handlePreviewDayOptimization = async () => {
    if (!activeDay) return;
    setOptimizingDay(true);
    setErrorMsg('');
    try {
      const res = await optimizeTripItinerary(tripId, { dayId: activeDay.id });
      setOptPreview(res.data || null);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to optimize day schedule.');
    } finally {
      setOptimizingDay(false);
    }
  };

  const handleApplyDayOptimization = async () => {
    if (!optPreview?.proposedOrder?.length || !activeDay) return;
    try {
      await applyTripItineraryOptimization(tripId, {
        dayId: activeDay.id,
        orderedActivityIds: optPreview.proposedOrder,
      });
      setOptPreview(null);
      setSuccessMsg('Optimized day schedule applied.');
      await loadItinerary();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to apply day optimization.');
    }
  };

  if (loading) return <LoadingState count={4} />;
  if (errorMsg && !itinerary) {
    return (
      <ErrorState
        title="Itinerary unavailable"
        description={errorMsg}
        onRetry={loadItinerary}
      />
    );
  }

  const canEdit =
    (trip?.myRole === 'OWNER' || trip?.myRole === 'EDITOR') && trip?.status !== 'ARCHIVED';
  const days = itinerary?.days || [];
  const activeDay = days.find((d) => d.id === selectedDayId) || days[0] || null;
  const activeDayIndex = activeDay ? days.findIndex((d) => d.id === activeDay.id) : -1;
  const unscheduled = itinerary?.unscheduledOutOfRange || [];
  const progress = itinerary?.progress || {
    totalActivities: 0,
    completedActivities: 0,
    skippedActivities: 0,
    completionPercent: 0,
  };
  const validation = itinerary?.validation || null;

  return (
    <div className="space-y-6">
      {/* Header */}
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
              {trip?.title || 'Trip Itinerary'}
            </h1>
            <Badge tone="neutral">{trip?.myRole}</Badge>
          </div>
        </div>
        {canEdit && activeDay && (
          <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={openAddModal}>
            Add Activity
          </Button>
        )}
      </div>

      {/* Derived Itinerary Progress */}
      {progress.totalActivities > 0 && (
        <div className="rounded-xl border border-surface-border bg-surface-card p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-ink-secondary">
            <span>
              Itinerary Completion: {progress.completedActivities} of {progress.totalActivities}{' '}
              activities completed
              {progress.skippedActivities > 0 ? ` (${progress.skippedActivities} skipped)` : ''}
            </span>
            <span className="font-semibold text-ink-primary">{progress.completionPercent}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-surface-soft overflow-hidden">
            <div
              className="h-full bg-action-primary transition-all duration-300"
              style={{ width: `${progress.completionPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Feedback / Conflict Warnings */}
      {warningMsg && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300 flex items-center gap-2"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{warningMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {successMsg}
        </div>
      )}

      {/* Out-of-range preserved activities */}
      {unscheduled.length > 0 && (
        <Card radius="md" className="border-amber-500/40 bg-amber-500/5">
          <CardHeader title={`Unscheduled Activities Outside Trip Dates (${unscheduled.length})`} />
          <CardBody className="space-y-3">
            <p className="text-xs text-ink-secondary">
              These activities were preserved when the trip dates changed. Move them to an active day
              or remove them.
            </p>
            {unscheduled.map((act) => (
              <div
                key={act.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-elevated p-3 text-sm"
              >
                <span className="font-medium text-ink-primary">{act.title}</span>
                {canEdit && days.length > 0 && (
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Move ${act.title} to day`}
                      defaultValue=""
                      onChange={(e) => handleMoveToDay(act.id, e.target.value)}
                      className="rounded-lg border border-border-subtle bg-surface-soft px-2 py-1 text-xs"
                    >
                      <option value="" disabled>
                        Move to day...
                      </option>
                      {days.map((d) => (
                        <option key={d.id} value={d.id}>
                          Day {d.dayNumber} ({formatDayDate(d.date)})
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => handleDeleteActivity(act.id)}
                    >
                      Remove
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      {/* No days yet */}
      {days.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-8 w-8 text-action-primary" />}
          title="No itinerary days generated yet"
          description="Set start and end dates on your trip to generate a day-by-day itinerary."
          action={
            trip?.startDate && trip?.endDate && canEdit ? (
              <Button
                variant="primary"
                onClick={() => generateItineraryDays(tripId).then(loadItinerary)}
              >
                Generate Itinerary Days
              </Button>
            ) : (
              <Link to={`/customer/trips/${tripId}`}>
                <Button variant="secondary">Go to Trip Overview</Button>
              </Link>
            )
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Mobile Day Selector */}
          <div className="lg:hidden">
            <Select
              label="Select Day"
              value={activeDay?.id || ''}
              onChange={(e) => setSelectedDayId(e.target.value)}
            >
              {days.map((d) => (
                <option key={d.id} value={d.id}>
                  Day {d.dayNumber} — {formatDayDate(d.date)} ({d.activityCount} items)
                </option>
              ))}
            </Select>
          </div>

          {/* Desktop Day Navigation Sidebar */}
          <div className="hidden lg:block lg:col-span-4 space-y-2">
            <Card radius="md">
              <CardHeader title="Trip Days" />
              <CardBody className="space-y-2">
                {days.map((d) => {
                  const selected = d.id === activeDay?.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDayId(d.id)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        selected
                          ? 'border-action-primary bg-action-primary/10'
                          : 'border-border-subtle bg-surface-soft hover:bg-surface-elevated'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-ink-primary">
                          Day {d.dayNumber}
                        </span>
                        <Badge tone={selected ? 'accent' : 'neutral'}>
                          {d.activityCount} {d.activityCount === 1 ? 'item' : 'items'}
                        </Badge>
                      </div>
                      <p className="text-xs text-ink-secondary mt-0.5">{formatDayDate(d.date)}</p>
                      {d.title && d.title !== `Day ${d.dayNumber}` && (
                        <p className="text-xs text-ink-muted truncate mt-1">{d.title}</p>
                      )}
                    </button>
                  );
                })}
              </CardBody>
            </Card>
          </div>

          {/* Active Day Timeline */}
          <div className="lg:col-span-8 space-y-5 min-w-0">
            {activeDay && (
              <>
                <Card radius="md">
                  <CardBody className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-subtle pb-4">
                      <h2 className="text-base sm:text-[17px] font-semibold text-ink-primary leading-snug">
                        Day {activeDay.dayNumber} — {formatDayDate(activeDay.date)}
                      </h2>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {days.length > 1 && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label="Previous day"
                              disabled={activeDayIndex <= 0}
                              onClick={() => setSelectedDayId(days[activeDayIndex - 1].id)}
                              leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
                            >
                              Prev
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label="Next day"
                              disabled={activeDayIndex < 0 || activeDayIndex >= days.length - 1}
                              onClick={() => setSelectedDayId(days[activeDayIndex + 1].id)}
                              rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
                            >
                              Next
                            </Button>
                          </>
                        )}
                        {canEdit && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                              disabled={optimizingDay || (activeDay.activities || []).length < 2}
                              onClick={handlePreviewDayOptimization}
                            >
                              {optimizingDay ? 'Optimizing...' : 'Optimize Day'}
                            </Button>
                            <Button
                              size="sm"
                              variant="primary"
                              leftIcon={<Plus className="h-3.5 w-3.5" />}
                              onClick={openAddModal}
                            >
                              Add Activity
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    {canEdit ? (
                      <form onSubmit={handleSaveDayNotes} className="grid gap-3 sm:grid-cols-12 items-end">
                        <div className="sm:col-span-5">
                          <Input
                            label="Day Title"
                            value={dayTitle}
                            onChange={(e) => setDayTitle(e.target.value)}
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <Input
                            label="Daily Notes"
                            placeholder="Key reminders for this day..."
                            value={dayNotes}
                            onChange={(e) => setDayNotes(e.target.value)}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Button type="submit" size="sm" variant="secondary" disabled={savingDay} className="w-full">
                            {savingDay ? '...' : 'Save'}
                          </Button>
                        </div>
                      </form>
                    ) : (
                      activeDay.notes && (
                        <p className="text-sm text-ink-secondary">{activeDay.notes}</p>
                      )
                    )}

                    {/* Activities List */}
                    {activeDay.activities.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border-subtle p-6 text-center text-sm text-ink-muted">
                        No activities scheduled for Day {activeDay.dayNumber} yet.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {activeDay.activities.map((act, idx) => (
                          <div
                            key={act.id}
                            onClick={() => setSelectedActivityId(act.id)}
                            className={`rounded-xl border p-4 space-y-2 transition-colors ${
                              selectedActivityId === act.id
                                ? 'border-action-primary bg-surface-elevated'
                                : 'border-border-subtle bg-surface-soft'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge tone="neutral">{getTimeSlotLabel(act.startTime)}</Badge>
                                  <Badge tone="info">
                                    {act.activityType.replace(/_/g, ' ')}
                                  </Badge>
                                  {act.status === 'COMPLETED' && (
                                    <Badge tone="sage">Completed</Badge>
                                  )}
                                  {act.status === 'SKIPPED' && (
                                    <Badge tone="accent">Skipped</Badge>
                                  )}
                                  {act.sourceSnapshot?.sourceType &&
                                    act.sourceSnapshot.sourceType !== 'CUSTOM' && (
                                      <Badge tone="sage">
                                        From {act.sourceSnapshot.sourceType}
                                      </Badge>
                                    )}
                                  {act.startTime && (
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary">
                                      <Clock className="h-3.5 w-3.5" />
                                      {act.startTime}
                                      {act.endTime ? ` – ${act.endTime}` : ''}
                                    </span>
                                  )}
                                </div>
                                <h3 className="text-base font-semibold text-ink-primary">
                                  {act.title}
                                </h3>
                              </div>

                              <div className="text-right">
                                {act.estimatedCost > 0 && (
                                  <span className="text-sm font-semibold text-ink-primary">
                                    Est. {act.currency} {act.estimatedCost.toLocaleString()}
                                  </span>
                                )}
                              </div>
                            </div>

                            {act.locationName && (
                              <p className="text-xs text-ink-secondary flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 text-action-primary shrink-0" />
                                <span>{act.locationName}</span>
                              </p>
                            )}

                            {!(
                              typeof act.coordinates?.lat === 'number' &&
                              typeof act.coordinates?.lng === 'number'
                            ) && (
                              <p className="text-[11px] text-ink-muted">
                                No verified coordinates — omitted from map plot
                              </p>
                            )}

                            {act.description && (
                              <p className="text-xs text-ink-secondary leading-relaxed">
                                {act.description}
                              </p>
                            )}

                            {act.notes && (
                              <p className="text-xs text-ink-secondary bg-surface-elevated rounded-lg p-2">
                                {act.notes}
                              </p>
                            )}

                            {act.sourceSnapshot?.disclaimer && (
                              <p className="text-[11px] text-ink-muted italic">
                                {act.sourceSnapshot.disclaimer}
                              </p>
                            )}

                            {canEdit && (
                              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-subtle">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  aria-label={`Move ${act.title} up`}
                                  disabled={idx === 0}
                                  onClick={() => handleReorder(activeDay, idx, -1)}
                                  leftIcon={<ArrowUp className="h-3.5 w-3.5" />}
                                >
                                  Up
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  aria-label={`Move ${act.title} down`}
                                  disabled={idx === activeDay.activities.length - 1}
                                  onClick={() => handleReorder(activeDay, idx, 1)}
                                  leftIcon={<ArrowDown className="h-3.5 w-3.5" />}
                                >
                                  Down
                                </Button>
                                {days.length > 1 && (
                                  <div className="inline-flex items-center gap-1">
                                    <ArrowRightLeft className="h-3.5 w-3.5 text-ink-muted" />
                                    <select
                                      aria-label={`Move ${act.title} to day`}
                                      value={activeDay.id}
                                      onChange={(e) => handleMoveToDay(act.id, e.target.value)}
                                      className="rounded-lg border border-border-subtle bg-surface-elevated px-2 py-1 text-xs"
                                    >
                                      {days.map((d) => (
                                        <option key={d.id} value={d.id}>
                                          Day {d.dayNumber}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                                <div className="ml-auto flex flex-wrap items-center gap-2">
                                  {act.status !== 'COMPLETED' ? (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      leftIcon={<Check className="h-3.5 w-3.5" />}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleActivityStatus(act.id, 'COMPLETED');
                                      }}
                                    >
                                      Complete
                                    </Button>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleActivityStatus(act.id, 'PENDING');
                                      }}
                                    >
                                      Reset
                                    </Button>
                                  )}
                                  {act.status !== 'SKIPPED' && (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      leftIcon={<SkipForward className="h-3.5 w-3.5" />}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleActivityStatus(act.id, 'SKIPPED');
                                      }}
                                    >
                                      Skip
                                    </Button>
                                  )}
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    leftIcon={<Copy className="h-3.5 w-3.5" />}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDuplicateActivity(act.id);
                                    }}
                                  >
                                    Duplicate
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openEditModal(act);
                                    }}
                                  >
                                    Edit
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteActivity(act.id);
                                    }}
                                  >
                                    Delete
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardBody>
                </Card>
              </>
            )}

            {/* Day Itinerary Map & Deterministic Planning Intelligence */}
            {activeDay && (
              <div className="grid gap-6 lg:grid-cols-2 min-w-0">
                <Card radius="md">
                  <CardHeader
                    title={`Day ${activeDay.dayNumber} Map`}
                    subtitle="Numbered stops in itinerary order"
                  />
                  <CardBody>
                    <Suspense fallback={<LoadingState count={2} />}>
                      <ItineraryMap
                        activities={activeDay.activities || []}
                        selectedActivityId={selectedActivityId}
                        onSelectActivity={(act) => setSelectedActivityId(act.id)}
                        heightClass="h-64"
                      />
                    </Suspense>
                  </CardBody>
                </Card>
                <PlanningValidationPanel
                  validation={validation}
                  onRevalidate={handleRevalidate}
                  validating={validatingPlan}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Activity Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingActivity ? 'Edit Activity' : 'Add Activity to Day'}
      >
        <form onSubmit={handleSaveActivity} className="space-y-4">
          {!editingActivity && (
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'CUSTOM', label: 'Custom' },
                { id: 'DESTINATION', label: 'Published Destination' },
                { id: 'LISTING', label: 'Marketplace Service' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSourceMode(m.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border ${
                    sourceMode === m.id
                      ? 'border-action-primary bg-action-primary text-white'
                      : 'border-border-subtle bg-surface-soft text-ink-secondary'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          {!editingActivity && sourceMode === 'DESTINATION' && (
            <Select
              label="Choose Published Destination"
              value={selectedDestId}
              onChange={(e) => handleSelectDestination(e.target.value)}
            >
              <option value="">Select a destination...</option>
              {publishedDestinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.country})
                </option>
              ))}
            </Select>
          )}

          {!editingActivity && sourceMode === 'LISTING' && (
            <div className="space-y-2">
              <Select
                label="Choose Marketplace Listing"
                value={selectedListingId}
                onChange={(e) => handleSelectListing(e.target.value)}
              >
                <option value="">Select a service listing...</option>
                {publishedListings.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title} ({l.pricing?.currency} {l.pricing?.amount})
                  </option>
                ))}
              </Select>
              <p className="text-[11px] text-ink-muted">
                Adding a listing to your itinerary is for planning only and does not confirm a
                booking or availability.
              </p>
            </div>
          )}

          <Input
            label="Activity Title"
            value={actTitle}
            onChange={(e) => setActTitle(e.target.value)}
            required
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Activity Type"
              value={actType}
              onChange={(e) => setActType(e.target.value)}
            >
              {ACTIVITY_TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
            <Input
              label="Location"
              placeholder="e.g. Fushimi Inari, Kyoto"
              value={actLocation}
              onChange={(e) => setActLocation(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Start Time (Optional)"
              type="time"
              value={actStartTime}
              onChange={(e) => setActStartTime(e.target.value)}
            />
            <Input
              label="End Time (Optional)"
              type="time"
              value={actEndTime}
              onChange={(e) => setActEndTime(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Estimated Cost"
              type="number"
              min={0}
              step="0.01"
              value={actCost}
              onChange={(e) => setActCost(e.target.value)}
            />
            <Select
              label="Currency"
              value={actCurrency}
              onChange={(e) => setActCurrency(e.target.value)}
            >
              {SUPPORTED_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </div>

          <Select
            label="Priority"
            value={actPriority}
            onChange={(e) => setActPriority(e.target.value)}
          >
            {ACTIVITY_PRIORITY_OPTIONS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>

          <Textarea
            label="Personal Notes"
            rows={2}
            value={actNotes}
            onChange={(e) => setActNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={savingActivity}>
              {savingActivity ? 'Saving...' : editingActivity ? 'Update Activity' : 'Add Activity'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Day Optimization Preview Modal */}
      <Modal
        open={Boolean(optPreview)}
        onClose={() => setOptPreview(null)}
        title={`Optimize Day ${optPreview?.dayNumber || ''} Schedule`}
        size="md"
      >
        {optPreview && (
          <div className="space-y-4 text-xs">
            <p className="text-ink-secondary">{optPreview.explanation}</p>
            {(optPreview.warnings || []).map((w, i) => (
              <div key={i} className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-amber-800 dark:text-amber-300">
                {w}
              </div>
            ))}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border-subtle p-3 space-y-1.5">
                <p className="font-semibold text-ink-primary">Original Order</p>
                <ol className="list-decimal list-inside space-y-1 text-ink-secondary">
                  {(optPreview.originalActivities || []).map((a) => (
                    <li key={a.id}>{a.title}</li>
                  ))}
                </ol>
              </div>
              <div className="rounded-xl border border-action-primary/40 bg-surface-soft p-3 space-y-1.5">
                <p className="font-semibold text-ink-primary">Proposed Order</p>
                <ol className="list-decimal list-inside space-y-1 text-ink-primary">
                  {(optPreview.proposedActivities || []).map((a) => (
                    <li key={a.id}>{a.title}</li>
                  ))}
                </ol>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" size="sm" onClick={() => setOptPreview(null)}>
                Reject
              </Button>
              <Button variant="primary" size="sm" onClick={handleApplyDayOptimization}>
                Accept & Apply
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
