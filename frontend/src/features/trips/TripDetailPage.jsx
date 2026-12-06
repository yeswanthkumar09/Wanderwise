import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Calendar,
  Copy,
  Edit3,
  MapPin,
  MessageSquare,
  RotateCcw,
  Route,
  Send,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wallet,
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
  Modal,
  Select,
  Textarea,
} from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';
import { PlanningValidationPanel } from './PlanningValidationPanel';
import {
  SUPPORTED_CURRENCIES,
  TRIP_STATUS_LABELS,
  archiveTrip,
  createTripComment,
  deleteTrip,
  deleteTripComment,
  duplicateTrip,
  fetchTripComments,
  fetchTripDetails,
  fetchTripMembers,
  inviteTripMember,
  removeTripMember,
  restoreTrip,
  revokeTripInvitation,
  updateTrip,
  updateTripBudget,
  updateTripComment,
  updateTripMemberRole,
} from './trips.api';

const ItineraryMap = lazy(() =>
  import('./ItineraryMap').then((mod) => ({ default: mod.ItineraryMap }))
);

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function TripDetailPage() {
  const { tripId } = useParams();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);

  const [detail, setDetail] = useState(null);
  const [membersData, setMembersData] = useState({ members: [], pendingInvitations: [] });
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Edit trip modal
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editTravelers, setEditTravelers] = useState('1');
  const [editStatus, setEditStatus] = useState('PLANNING');
  const [savingTrip, setSavingTrip] = useState(false);

  // Budget edit modal
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budgetTotal, setBudgetTotal] = useState('0');
  const [budgetCurrency, setBudgetCurrency] = useState('USD');

  // Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('EDITOR');
  const [inviting, setInviting] = useState(false);

  // Comments
  const [commentBody, setCommentBody] = useState('');
  const [replyToId, setReplyToId] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentBody, setEditingCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [detailRes, memRes, comRes] = await Promise.all([
        fetchTripDetails(tripId),
        fetchTripMembers(tripId),
        fetchTripComments(tripId),
      ]);
      const data = detailRes.data;
      setDetail(data);
      setMembersData(memRes.data || { members: [], pendingInvitations: [] });
      setComments(comRes.data?.items || []);

      if (data?.trip) {
        setEditTitle(data.trip.title || '');
        setEditDesc(data.trip.description || '');
        setEditStart(data.trip.startDate ? data.trip.startDate.slice(0, 10) : '');
        setEditEnd(data.trip.endDate ? data.trip.endDate.slice(0, 10) : '');
        setEditTravelers(String(data.trip.travelerCount || 1));
        setEditStatus(data.trip.status === 'ARCHIVED' ? 'PLANNING' : data.trip.status);
        setBudgetTotal(String(data.trip.budget?.estimatedTotal ?? 0));
        setBudgetCurrency(data.trip.budget?.currency || 'USD');
      }
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load trip details.');
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (loading) return <LoadingState count={4} />;
  if (errorMsg || !detail?.trip) {
    return (
      <div className="space-y-4">
        <ErrorState
          title="Trip not available"
          description={errorMsg || 'You may not have access to this trip.'}
          onRetry={loadAll}
        />
        <Link to="/customer/trips">
          <Button variant="secondary" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Back to My Trips
          </Button>
        </Link>
      </div>
    );
  }

  const { trip, budgetSummary, itinerarySummary } = detail;
  const isOwner = trip.myRole === 'OWNER';
  const isArchived = trip.status === 'ARCHIVED';

  const handleSaveTrip = async (e) => {
    e.preventDefault();
    setSavingTrip(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await updateTrip(tripId, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        startDate: editStart || null,
        endDate: editEnd || null,
        travelerCount: Number(editTravelers) || 1,
        status: editStatus,
      });
      const outOfRange = res.data?.reconciliation?.outOfRangeActivitiesCount || 0;
      setEditOpen(false);
      setFeedback({
        type: 'success',
        text:
          outOfRange > 0
            ? `Trip updated. ${outOfRange} activity(s) outside the revised dates were preserved as unscheduled.`
            : 'Trip details updated.',
      });
      await loadAll();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Failed to update trip.' });
    } finally {
      setSavingTrip(false);
    }
  };

  const handleSaveBudget = async (e) => {
    e.preventDefault();
    try {
      await updateTripBudget(tripId, {
        estimatedTotal: Number(budgetTotal) || 0,
        currency: budgetCurrency,
      });
      setBudgetOpen(false);
      setFeedback({ type: 'success', text: 'Trip budget updated.' });
      await loadAll();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Unable to update budget.' });
    }
  };

  const handleArchiveToggle = async () => {
    try {
      if (isArchived) {
        await restoreTrip(tripId);
        setFeedback({ type: 'success', text: 'Trip restored.' });
      } else {
        await archiveTrip(tripId);
        setFeedback({ type: 'success', text: 'Trip archived.' });
      }
      await loadAll();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Action failed.' });
    }
  };

  const handleDeleteTrip = async () => {
    if (!window.confirm('Permanently delete this trip and all itinerary items? This cannot be undone.')) {
      return;
    }
    try {
      await deleteTrip(tripId);
      navigate('/customer/trips');
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Unable to delete trip.' });
    }
  };

  const handleDuplicateTrip = async () => {
    try {
      const res = await duplicateTrip(tripId);
      const copyId = res.data?.trip?.id;
      if (copyId) {
        navigate(`/customer/trips/${copyId}`);
      }
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Unable to duplicate trip.' });
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setFeedback({ type: '', text: '' });
    try {
      await inviteTripMember(tripId, { email: inviteEmail.trim(), role: inviteRole });
      setInviteEmail('');
      setFeedback({ type: 'success', text: 'Invitation sent to traveler.' });
      await loadAll();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Unable to send invitation.' });
    } finally {
      setInviting(false);
    }
  };

  const handlePostComment = async (e) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setPostingComment(true);
    try {
      await createTripComment(tripId, {
        body: commentBody.trim(),
        parentCommentId: replyToId,
      });
      setCommentBody('');
      setReplyToId(null);
      await loadAll();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Unable to post comment.' });
    } finally {
      setPostingComment(false);
    }
  };

  const handleSaveCommentEdit = async (commentId) => {
    if (!editingCommentBody.trim()) return;
    try {
      await updateTripComment(tripId, commentId, editingCommentBody.trim());
      setEditingCommentId(null);
      setEditingCommentBody('');
      await loadAll();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Unable to edit comment.' });
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      await deleteTripComment(tripId, commentId);
      await loadAll();
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Unable to delete comment.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/customer/trips"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-action-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to My Trips</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/customer/trips/${tripId}/itinerary`}>
            <Button variant="primary" leftIcon={<Route className="h-4 w-4" />}>
              Open Itinerary Builder
            </Button>
          </Link>
          <Link to={`/customer/trips/${tripId}/expenses`}>
            <Button variant="secondary" leftIcon={<Wallet className="h-4 w-4" />}>
              Expenses & Budget
            </Button>
          </Link>
          <Link to={`/customer/trips/${tripId}/route-planner`}>
            <Button variant="secondary" leftIcon={<Route className="h-4 w-4" />}>
              Route & Feasibility
            </Button>
          </Link>
          <Link to={`/customer/copilot?tripId=${tripId}`}>
            <Button variant="secondary" leftIcon={<Sparkles className="h-4 w-4" />}>
              Ask AI Copilot
            </Button>
          </Link>
          <Button
            variant="secondary"
            leftIcon={<Copy className="h-4 w-4" />}
            onClick={handleDuplicateTrip}
          >
            Duplicate Trip
          </Button>
          {isOwner && !isArchived && (
            <Button
              variant="secondary"
              leftIcon={<Edit3 className="h-4 w-4" />}
              onClick={() => setEditOpen(true)}
            >
              Edit Trip
            </Button>
          )}
          {isOwner && (
            <Button
              variant="secondary"
              leftIcon={isArchived ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
              onClick={handleArchiveToggle}
            >
              {isArchived ? 'Restore Trip' : 'Archive'}
            </Button>
          )}
          {isOwner && (
            <Button
              variant="danger"
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={handleDeleteTrip}
            >
              Delete
            </Button>
          )}
        </div>
      </div>

      {feedback.text && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Summary Header Card */}
      <Card radius="md">
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">{TRIP_STATUS_LABELS[trip.status] || trip.status}</Badge>
            <Badge tone="neutral">Your Role: {trip.myRole}</Badge>
            <Badge tone="neutral">{trip.visibility.replace('_', ' ')}</Badge>
            <span className="text-xs font-mono text-ink-muted ml-auto">{trip.tripCode}</span>
          </div>

          <h1 className="font-editorial text-3xl sm:text-4xl text-ink-primary">{trip.title}</h1>
          {trip.description && <p className="text-sm text-ink-secondary">{trip.description}</p>}

          <div className="grid gap-4 sm:grid-cols-3 pt-3 border-t border-border-subtle text-sm">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-action-primary shrink-0" />
              <div>
                <p className="text-xs text-ink-muted">Travel Dates</p>
                <p className="font-medium text-ink-primary">
                  {trip.startDate && trip.endDate
                    ? `${formatDate(trip.startDate)} – ${formatDate(trip.endDate)} (${trip.durationDays}d)`
                    : 'Not scheduled'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-action-primary shrink-0" />
              <div>
                <p className="text-xs text-ink-muted">Destinations</p>
                <p className="font-medium text-ink-primary">
                  {trip.destinations?.length > 0
                    ? trip.destinations.map((d) => d.name).join(', ')
                    : trip.originLocation?.label || 'Flexible'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-action-primary shrink-0" />
              <div>
                <p className="text-xs text-ink-muted">Travelers</p>
                <p className="font-medium text-ink-primary">
                  {trip.travelerCount} {trip.travelerCount === 1 ? 'traveler' : 'travelers'}
                </p>
              </div>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Budget + Itinerary Overview */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card radius="md" className="lg:col-span-6">
          <CardHeader
            title="Estimated Budget"
            action={
              isOwner && !isArchived ? (
                <Button size="sm" variant="secondary" onClick={() => setBudgetOpen(true)}>
                  Adjust Budget
                </Button>
              ) : null
            }
          />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-surface-soft p-3">
                <p className="text-xs text-ink-muted">Estimated Total</p>
                <p className="text-lg font-semibold text-ink-primary">
                  {budgetSummary.currency} {budgetSummary.estimatedTotal.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl bg-surface-soft p-3">
                <p className="text-xs text-ink-muted">Planned Activities</p>
                <p className="text-lg font-semibold text-ink-primary">
                  {budgetSummary.currency} {budgetSummary.totalEstimatedActivityCost.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl bg-surface-soft p-3">
                <p className="text-xs text-ink-muted">Remaining</p>
                <p
                  className={`text-lg font-semibold ${
                    budgetSummary.isOverBudget ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {budgetSummary.currency} {budgetSummary.remainingEstimatedBudget.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl bg-surface-soft p-3">
                <p className="text-xs text-ink-muted">Utilization</p>
                <p className="text-lg font-semibold text-ink-primary">
                  {budgetSummary.utilizationPercent}%
                </p>
              </div>
            </div>

            {budgetSummary.hasMixedCurrencies && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                <p className="font-semibold">Other Currency Activities (not converted):</p>
                <ul className="mt-1 space-y-0.5">
                  {budgetSummary.otherCurrencyTotals.map((b) => (
                    <li key={b.currency}>
                      {b.currency} {b.total.toLocaleString()} ({b.count} activity(s))
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-xs text-ink-muted flex items-start gap-1.5">
              <Wallet className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>{budgetSummary.costDisclaimer}</span>
            </p>
          </CardBody>
        </Card>

        <Card radius="md" className="lg:col-span-6">
          <CardHeader
            title="Itinerary Snapshot"
            action={
              <Link to={`/customer/trips/${tripId}/itinerary`}>
                <Button size="sm" variant="primary">
                  Manage Days
                </Button>
              </Link>
            }
          />
          <CardBody className="space-y-3">
            <div className="flex items-center gap-4 text-sm">
              <span className="font-medium text-ink-primary">
                {itinerarySummary.totalDays} Days
              </span>
              <span className="text-ink-muted">•</span>
              <span className="font-medium text-ink-primary">
                {itinerarySummary.totalActivities} Scheduled Activities
              </span>
            </div>
            {itinerarySummary.outOfRangeActivitiesCount > 0 && (
              <p className="text-xs text-amber-600 font-medium">
                {itinerarySummary.outOfRangeActivitiesCount} activity(s) fall outside the current
                date range and need rescheduling.
              </p>
            )}
            {itinerarySummary.upcomingActivities?.length > 0 ? (
              <ul className="space-y-2">
                {itinerarySummary.upcomingActivities.map((act) => (
                  <li
                    key={act.id}
                    className="flex items-center justify-between rounded-lg border border-border-subtle bg-surface-soft px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-ink-primary">{act.title}</span>
                      <span className="text-ink-muted ml-2">
                        Day {act.dayNumber}
                        {act.startTime ? ` • ${act.startTime}` : ''}
                      </span>
                    </div>
                    <Badge tone="neutral">{act.activityType.replace(/_/g, ' ')}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">
                No activities added yet. Open the Itinerary Builder to start planning.
              </p>
            )}
            {detail.progress?.totalActivities > 0 && (
              <div className="pt-2 border-t border-border-subtle space-y-1.5">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>
                    Progress: {detail.progress.completedActivities} /{' '}
                    {detail.progress.totalActivities} completed
                  </span>
                  <span className="font-semibold text-ink-primary">
                    {detail.progress.completionPercent}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface-soft overflow-hidden">
                  <div
                    className="h-full bg-action-primary transition-all duration-300"
                    style={{ width: `${detail.progress.completionPercent}%` }}
                  />
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Trip Map & Planning Intelligence */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card radius="md" className="lg:col-span-6">
          <CardHeader title="Trip Map" subtitle="Scheduled stops with verified coordinates" />
          <CardBody>
            <Suspense fallback={<LoadingState count={2} />}>
              <ItineraryMap
                activities={itinerarySummary.upcomingActivities || []}
                heightClass="h-64"
              />
            </Suspense>
          </CardBody>
        </Card>
        <div className="lg:col-span-6">
          <PlanningValidationPanel validation={detail.validation} />
        </div>
      </div>

      {/* Members & Collaboration */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card radius="md" className="lg:col-span-5">
          <CardHeader title={`Trip Members (${membersData.members.length})`} />
          <CardBody className="space-y-4">
            <ul className="space-y-2">
              {membersData.members.map((m) => (
                <li
                  key={m.userId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-soft px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink-primary truncate">{m.name}</p>
                    <p className="text-xs text-ink-muted truncate">{m.email}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isOwner && m.role !== 'OWNER' && !isArchived ? (
                      <>
                        <select
                          aria-label={`Role for ${m.name}`}
                          value={m.role}
                          onChange={(e) =>
                            updateTripMemberRole(tripId, m.userId, e.target.value).then(loadAll)
                          }
                          className="rounded-lg border border-border-subtle bg-surface-elevated px-2 py-1 text-xs"
                        >
                          <option value="EDITOR">EDITOR</option>
                          <option value="VIEWER">VIEWER</option>
                        </select>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => removeTripMember(tripId, m.userId).then(loadAll)}
                        >
                          Remove
                        </Button>
                      </>
                    ) : (
                      <Badge tone={m.role === 'OWNER' ? 'accent' : 'neutral'}>{m.role}</Badge>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {isOwner && !isArchived && (
              <form onSubmit={handleInvite} className="space-y-3 pt-3 border-t border-border-subtle">
                <p className="text-xs font-semibold text-ink-primary flex items-center gap-1.5">
                  <UserPlus className="h-3.5 w-3.5 text-action-primary" />
                  <span>Invite Registered Traveler</span>
                </p>
                <Input
                  label="Traveler Email"
                  type="email"
                  placeholder="friend@example.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  required
                />
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Select
                      label="Permission Role"
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value)}
                    >
                      <option value="EDITOR">Editor (Can edit itinerary)</option>
                      <option value="VIEWER">Viewer (Read-only)</option>
                    </Select>
                  </div>
                  <Button type="submit" variant="primary" disabled={inviting}>
                    {inviting ? 'Sending...' : 'Send Invite'}
                  </Button>
                </div>
              </form>
            )}

            {membersData.pendingInvitations?.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border-subtle">
                <p className="text-xs font-semibold text-ink-muted">Pending Invitations</p>
                {membersData.pendingInvitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between text-xs rounded-lg bg-surface-soft px-3 py-2"
                  >
                    <span>
                      {inv.inviteeEmail} ({inv.role})
                    </span>
                    {isOwner && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => revokeTripInvitation(tripId, inv.id).then(loadAll)}
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        {/* Comments / Collaboration Notes */}
        <Card radius="md" className="lg:col-span-7">
          <CardHeader title={`Collaboration Notes (${comments.length})`} />
          <CardBody className="space-y-4">
            {comments.length === 0 ? (
              <p className="text-sm text-ink-muted flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                <span>No collaboration notes yet. Start a discussion with your travel group.</span>
              </p>
            ) : (
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {comments.map((c) => {
                  const isAuthor = currentUser?.id && String(currentUser.id) === String(c.authorId);
                  const canDelete = isAuthor || isOwner;
                  return (
                    <div
                      key={c.id}
                      className={`rounded-xl border border-border-subtle p-3 ${
                        c.parentCommentId ? 'ml-6 bg-surface-soft/70' : 'bg-surface-soft'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink-primary">{c.authorName}</span>
                        <span className="text-ink-muted">
                          {new Date(c.createdAt).toLocaleString()}
                          {c.isEdited ? ' (edited)' : ''}
                        </span>
                      </div>

                      {editingCommentId === c.id ? (
                        <div className="mt-2 space-y-2">
                          <Textarea
                            rows={2}
                            value={editingCommentBody}
                            onChange={(e) => setEditingCommentBody(e.target.value)}
                          />
                          <div className="flex gap-2">
                            <Button size="sm" variant="primary" onClick={() => handleSaveCommentEdit(c.id)}>
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setEditingCommentId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-ink-primary mt-1 whitespace-pre-wrap">{c.body}</p>
                      )}

                      {!isArchived && editingCommentId !== c.id && (
                        <div className="mt-2 flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            className="text-action-primary hover:underline"
                            onClick={() => setReplyToId(c.id)}
                          >
                            Reply
                          </button>
                          {isAuthor && (
                            <button
                              type="button"
                              className="text-ink-secondary hover:underline"
                              onClick={() => {
                                setEditingCommentId(c.id);
                                setEditingCommentBody(c.body);
                              }}
                            >
                              Edit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="text-rose-600 hover:underline"
                              onClick={() => handleDeleteComment(c.id)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!isArchived && (
              <form onSubmit={handlePostComment} className="space-y-2 pt-3 border-t border-border-subtle">
                {replyToId && (
                  <div className="flex items-center justify-between text-xs text-ink-secondary">
                    <span>Replying to a note</span>
                    <button
                      type="button"
                      className="text-action-primary hover:underline"
                      onClick={() => setReplyToId(null)}
                    >
                      Cancel reply
                    </button>
                  </div>
                )}
                <Textarea
                  label="Add a note"
                  placeholder="Share ideas, packing reminders, or schedule questions..."
                  rows={2}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  leftIcon={<Send className="h-3.5 w-3.5" />}
                  disabled={postingComment || !commentBody.trim()}
                >
                  {postingComment ? 'Posting...' : 'Post Note'}
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Edit Trip Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Trip Details">
        <form onSubmit={handleSaveTrip} className="space-y-4">
          <Input
            label="Trip Title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
          />
          <Textarea
            label="Description"
            rows={2}
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Start Date"
              type="date"
              value={editStart}
              onChange={(e) => setEditStart(e.target.value)}
            />
            <Input
              label="End Date"
              type="date"
              value={editEnd}
              onChange={(e) => setEditEnd(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Travelers"
              type="number"
              min={1}
              max={50}
              value={editTravelers}
              onChange={(e) => setEditTravelers(e.target.value)}
            />
            <Select
              label="Status"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value)}
            >
              <option value="DRAFT">Draft</option>
              <option value="PLANNING">Planning</option>
              <option value="READY">Ready</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={savingTrip}>
              {savingTrip ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Budget Modal */}
      <Modal open={budgetOpen} onClose={() => setBudgetOpen(false)} title="Update Estimated Budget">
        <form onSubmit={handleSaveBudget} className="space-y-4">
          <Input
            label="Estimated Total Budget"
            type="number"
            min={0}
            value={budgetTotal}
            onChange={(e) => setBudgetTotal(e.target.value)}
            required
          />
          <Select
            label="Currency"
            value={budgetCurrency}
            onChange={(e) => setBudgetCurrency(e.target.value)}
          >
            {SUPPORTED_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setBudgetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save Budget
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
