import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Compass,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  TravelImage,
} from '@/components/ui';
import {
  confirmAiAction,
  createAiConversation,
  deleteAiConversation,
  getAiConversation,
  getAiHealth,
  listAiConversations,
  rejectAiAction,
  sendAiMessageStream,
} from './ai.api';

const SUGGESTED_PROMPTS = [
  'Show attractions and 3-day sample itinerary for Jaipur',
  'What are the daily budget estimates for Munnar?',
  'Recommend moderate-budget nature destinations in India',
  'Share high-altitude safety guide for Leh-Ladakh',
  'Tell me about my existing trip',
];

function KnowledgeVerificationBadge({ status, isEstimate = false }) {
  if (isEstimate) {
    return <Badge tone="info">Planning Estimate</Badge>;
  }
  if (!status) return null;
  if (status === 'VERIFIED') {
    return <Badge tone="success">Verified</Badge>;
  }
  if (status === 'EXTERNALLY_SOURCED' || status === 'ADMIN_ENTERED') {
    return <Badge tone="sage">Curated</Badge>;
  }
  if (status === 'ESTIMATED') {
    return <Badge tone="info">Estimated</Badge>;
  }
  return <Badge tone="neutral">{status.replace(/_/g, ' ')}</Badge>;
}

function StructuredBlockView({ block }) {
  if (!block || typeof block !== 'object') return null;

  if (block.type === 'recommendations' && Array.isArray(block.items)) {
    return (
      <div className="mt-3 space-y-2 rounded-card-sm border border-surface-border bg-surface-soft p-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
          {block.title || 'Recommended Destinations'}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {block.items.map((item) => (
            <div
              key={item.id || item.name}
              className="rounded-control border border-surface-border bg-surface-elevated overflow-hidden text-sm"
            >
              {item.coverImage?.url && (
                <TravelImage
                  src={item.coverImage.url}
                  alt={item.coverImage.altText || item.name}
                  sourceType={item.coverImage.sourceType}
                  fallbackTitle={item.name}
                  aspect="video"
                  showSourceBadge
                />
              )}
              <div className="p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {item.slug ? (
                    <Link
                      to={`/customer/discover/${item.slug}`}
                      className="font-semibold text-action-primary hover:underline"
                    >
                      {item.name}
                    </Link>
                  ) : (
                    <span className="font-semibold text-ink-primary">{item.name}</span>
                  )}
                  <div className="flex items-center gap-1">
                    {item.budgetLevel && <Badge tone="neutral">{item.budgetLevel}</Badge>}
                    {item.score !== undefined && (
                      <Badge tone="sage">Score {Math.round(Number(item.score) * 100) / 100}</Badge>
                    )}
                  </div>
                </div>
                {(item.stateProvince || item.country) && (
                  <div className="text-xs text-ink-secondary">
                    {[item.stateProvince, item.country].filter(Boolean).join(', ')}
                  </div>
                )}
                {item.indicativeBudget?.maxPerDay != null && (
                  <div className="text-[11px] text-ink-secondary">
                    Est. {item.indicativeBudget.currency || 'USD'} {item.indicativeBudget.minPerDay ?? 0}–
                    {item.indicativeBudget.maxPerDay}/day (estimate)
                  </div>
                )}
                {item.reasons?.[0] && (
                  <p className="mt-1 text-xs text-ink-secondary">{item.reasons[0]}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === 'destinationCards' && Array.isArray(block.items)) {
    return (
      <div className="mt-3 space-y-2 rounded-card-sm border border-surface-border bg-surface-soft p-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
          {block.title || 'Verified Destinations'}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {block.items.map((item) => (
            <div
              key={item.id || item.slug}
              className="rounded-control border border-surface-border bg-surface-elevated overflow-hidden text-sm"
            >
              <TravelImage
                src={item.coverImage?.url}
                alt={item.coverImage?.altText || item.name}
                sourceType={item.coverImage?.sourceType}
                fallbackTitle={item.name}
                aspect="video"
                showSourceBadge={Boolean(item.coverImage?.url)}
              />
              <div className="p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {item.slug ? (
                    <Link
                      to={`/customer/discover/${item.slug}`}
                      className="font-semibold text-action-primary hover:underline"
                    >
                      {item.name}
                    </Link>
                  ) : (
                    <span className="font-semibold text-ink-primary">{item.name}</span>
                  )}
                  <KnowledgeVerificationBadge status={item.verificationStatus} />
                </div>
                {(item.stateProvince || item.country) && (
                  <div className="text-xs text-ink-secondary">
                    {[item.stateProvince, item.country].filter(Boolean).join(', ')}
                    {item.budgetLevel ? ` · ${item.budgetLevel}` : ''}
                  </div>
                )}
                {item.shortDescription && (
                  <p className="text-xs text-ink-secondary line-clamp-2">{item.shortDescription}</p>
                )}
                {item.activityTags?.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {item.activityTags.slice(0, 3).map((tag) => (
                      <Badge key={tag} tone="neutral">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === 'attractionCards' && Array.isArray(block.items)) {
    return (
      <div className="mt-3 space-y-2 rounded-card-sm border border-surface-border bg-surface-soft p-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
          {block.title || 'Curated Attractions'}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {block.items.map((attr) => (
            <div
              key={attr.id || attr.slug}
              className="rounded-control border border-surface-border bg-surface-elevated overflow-hidden text-sm"
            >
              <TravelImage
                src={attr.image?.url}
                alt={attr.image?.altText || attr.name}
                sourceType={attr.image?.sourceType}
                fallbackTitle={attr.name}
                aspect="video"
                showSourceBadge={Boolean(attr.image?.url)}
              />
              <div className="p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-semibold text-ink-primary">{attr.name}</span>
                  <div className="flex items-center gap-1">
                    {attr.category && <Badge tone="neutral">{attr.category}</Badge>}
                    <KnowledgeVerificationBadge status={attr.verificationStatus} />
                  </div>
                </div>
                {attr.recommendedVisitDuration && (
                  <div className="text-[11px] text-ink-secondary">
                    Typical visit: {attr.recommendedVisitDuration}
                  </div>
                )}
                {attr.shortDescription && (
                  <p className="text-xs text-ink-secondary line-clamp-2">{attr.shortDescription}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === 'activityCards' && Array.isArray(block.items)) {
    return (
      <div className="mt-3 space-y-2 rounded-card-sm border border-surface-border bg-surface-soft p-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
          {block.title || 'Curated Activities'}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {block.items.map((act) => (
            <div
              key={act.id || act.key}
              className="rounded-control border border-surface-border bg-surface-elevated p-2.5 text-sm space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink-primary">{act.name}</span>
                {act.category && <Badge tone="sage">{act.category}</Badge>}
              </div>
              {act.description && <p className="text-xs text-ink-secondary">{act.description}</p>}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === 'guideCards' && Array.isArray(block.items)) {
    return (
      <div className="mt-3 space-y-2 rounded-card-sm border border-surface-border bg-surface-soft p-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
          {block.title || 'Destination Travel Guides'}
        </div>
        <div className="space-y-2">
          {block.items.map((guide) => (
            <div
              key={guide.id || guide.slug}
              className="rounded-control border border-surface-border bg-surface-elevated p-3 text-sm space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold text-ink-primary">{guide.title}</span>
                <div className="flex items-center gap-1">
                  {guide.category && (
                    <Badge tone="neutral">{guide.category.replace(/_/g, ' ')}</Badge>
                  )}
                  <KnowledgeVerificationBadge status={guide.verificationStatus} />
                </div>
              </div>
              <p className="text-xs text-ink-secondary leading-relaxed">{guide.content}</p>
              {guide.localTravelInformation && (
                <div className="text-xs text-ink-secondary">
                  <strong className="text-ink-primary">Local Mobility:</strong>{' '}
                  {guide.localTravelInformation}
                </div>
              )}
              {guide.safetyInformation && (
                <div className="text-xs text-ink-secondary">
                  <strong className="text-ink-primary">Safety & Preparation:</strong>{' '}
                  {guide.safetyInformation}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === 'destinationBudgetCards') {
    const budgets = Array.isArray(block.items) ? block.items : [];
    const ind = block.indicativeBudget;
    return (
      <div className="mt-3 space-y-2 rounded-card-sm border border-surface-border bg-surface-soft p-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            {block.title || 'Indicative Destination Budget'}
          </span>
          <Badge tone="info">Planning Estimate Only (Not a Live Quote)</Badge>
        </div>
        {budgets.length > 0 ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {budgets.map((b) => (
              <div
                key={b.id || `${b.budgetLevel}-${b.travelerType}`}
                className="rounded-control border border-surface-border bg-surface-elevated p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-ink-primary">
                    {b.currency} {b.dailyTotalEstimate} / day
                  </span>
                  <div className="flex items-center gap-1">
                    <Badge tone="sage">{b.budgetLevel}</Badge>
                    {b.travelerType && <Badge tone="neutral">{b.travelerType}</Badge>}
                  </div>
                </div>
                {b.normalizedEstimate?.dailyTotalEstimate != null && (
                  <div className="text-ink-primary font-medium">
                    Approx. {b.normalizedEstimate.currency}{' '}
                    {b.normalizedEstimate.dailyTotalEstimate}/day (reference rate estimate)
                  </div>
                )}
                {b.normalizedEstimate?.available === false && b.normalizedEstimate?.note && (
                  <div className="text-semantic-warning">{b.normalizedEstimate.note}</div>
                )}
                <div className="text-ink-secondary">
                  Stay: {b.currency} {b.accommodationEstimate} · Food: {b.currency} {b.foodEstimate} ·
                  Transit: {b.currency} {b.localTransportEstimate} · Activities: {b.currency}{' '}
                  {b.activitiesEstimate}
                </div>
                {b.estimationMethod && (
                  <p className="text-[11px] text-ink-secondary">{b.estimationMethod}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          ind?.maxPerDay != null && (
            <div className="rounded-control border border-surface-border bg-surface-elevated p-2.5 text-xs text-ink-secondary">
              Indicative range: <strong className="text-ink-primary">{ind.currency || 'USD'} {ind.minPerDay ?? 0}–{ind.maxPerDay}/day</strong> (planning estimate only).
            </div>
          )
        )}
      </div>
    );
  }

  if (block.type === 'sampleItineraryCards' && Array.isArray(block.items)) {
    return (
      <div className="mt-3 space-y-2 rounded-card-sm border border-surface-border bg-surface-soft p-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            {block.title || 'Sample Itineraries'}
          </span>
          {block.destinationSlug && (
            <Link
              to={`/customer/discover/${block.destinationSlug}`}
              className="text-xs font-medium text-action-primary hover:underline"
            >
              View Destination Guide
            </Link>
          )}
        </div>
        <div className="space-y-2.5">
          {block.items.map((it) => (
            <div
              key={it.id || it.slug}
              className="rounded-control border border-surface-border bg-surface-elevated p-3 text-sm space-y-2"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold text-ink-primary">{it.title}</span>
                <div className="flex items-center gap-1 flex-wrap">
                  <Badge tone="neutral">
                    {it.durationDays}D / {it.durationNights}N
                  </Badge>
                  {it.budgetLevel && <Badge tone="sage">{it.budgetLevel}</Badge>}
                  <KnowledgeVerificationBadge status={it.verificationStatus} />
                </div>
              </div>
              {it.description && <p className="text-xs text-ink-secondary">{it.description}</p>}
              {it.days?.length > 0 && (
                <ol className="space-y-1 text-xs text-ink-primary">
                  {it.days.map((d) => (
                    <li
                      key={d.dayNumber}
                      className="rounded border border-surface-border/60 bg-surface-soft px-2.5 py-1.5"
                    >
                      <span className="font-semibold">Day {d.dayNumber}: {d.title}</span>
                      {d.activities?.length > 0 && (
                        <span className="text-ink-secondary"> — {d.activities.join(', ')}</span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === 'itineraryPreview' && Array.isArray(block.activities)) {
    return (
      <div className="mt-3 space-y-2 rounded-card-sm border border-surface-border bg-surface-soft p-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
          {block.title || 'Proposed Itinerary Optimization'}
        </div>
        <ol className="list-decimal list-inside space-y-1 text-sm text-ink-primary">
          {block.activities.map((act) => (
            <li key={act.id || act.title}>
              {act.title} {act.startTime ? `(${act.startTime})` : ''}
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (block.type === 'routePreview') {
    return (
      <div className="mt-3 rounded-card-sm border border-surface-border bg-surface-soft p-3 text-sm">
        <div className="font-semibold text-ink-primary">{block.title || 'Route Summary'}</div>
        <div className="mt-1 text-xs text-ink-secondary">
          Distance: {block.distanceKm ?? 'N/A'} km · Provider: {block.provider}
          {block.isStraightLineApproximation ? ' (Straight-line approximation)' : ''}
        </div>
      </div>
    );
  }

  if (block.type === 'budgetSummary') {
    const b = block.budget || {};
    return (
      <div className="mt-3 rounded-card-sm border border-surface-border bg-surface-soft p-3 text-sm">
        <div className="font-semibold text-ink-primary">{block.title || 'Budget Summary'}</div>
        <div className="mt-1 text-xs text-ink-secondary">
          Budget: {b.currency || 'USD'} {b.totalBudget ?? b.total ?? 0} · Actual Spent:{' '}
          {b.currency || 'USD'} {b.actualSpent ?? 0}
        </div>
      </div>
    );
  }

  if (block.type === 'weatherSummary') {
    return (
      <div className="mt-3 rounded-card-sm border border-surface-border bg-surface-soft p-3 text-sm">
        <div className="font-semibold text-ink-primary">{block.title || 'Weather Forecast'}</div>
        {block.current && (
          <div className="mt-1 text-xs text-ink-secondary">
            Current: {block.current.temperatureC}°C · {block.current.condition} ({block.provider},{' '}
            {block.freshness})
          </div>
        )}
      </div>
    );
  }

  return null;
}

export function AiCopilotPage() {
  const [searchParams] = useSearchParams();
  const initialTripId = searchParams.get('tripId') || null;
  const initialPrompt = searchParams.get('prompt') || '';

  const [health, setHealth] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [actionsById, setActionsById] = useState({});
  const [input, setInput] = useState(initialPrompt);
  const [loadingInit, setLoadingInit] = useState(true);
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [activeTools, setActiveTools] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionBusyId, setActionBusyId] = useState(null);

  const loadConversation = useCallback(async (convId) => {
    try {
      const detail = await getAiConversation(convId);
      setActiveConvId(convId);
      setMessages(detail.messages || []);
      const map = {};
      for (const a of detail.actions || []) {
        map[a.id] = a;
      }
      setActionsById(map);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to load conversation.');
    }
  }, []);

  const bootstrap = useCallback(async () => {
    setLoadingInit(true);
    setErrorMsg('');
    try {
      const [h, convData] = await Promise.all([getAiHealth(), listAiConversations()]);
      setHealth(h);
      const items = convData?.items || [];
      setConversations(items);
      if (items.length > 0 && !initialTripId) {
        await loadConversation(items[0].id);
      } else {
        const created = await createAiConversation({
          title: initialTripId ? 'Trip Planning Copilot' : 'New Travel Conversation',
          tripId: initialTripId,
        });
        setConversations((prev) => [created, ...prev]);
        setActiveConvId(created.id);
        setMessages([]);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to initialize AI Travel Copilot.');
    } finally {
      setLoadingInit(false);
    }
  }, [initialTripId, loadConversation]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const handleNewConversation = async () => {
    setErrorMsg('');
    try {
      const created = await createAiConversation({
        title: 'New Travel Conversation',
        tripId: initialTripId,
      });
      setConversations((prev) => [created, ...prev]);
      setActiveConvId(created.id);
      setMessages([]);
      setActionsById({});
    } catch (err) {
      setErrorMsg(err.message || 'Failed to create conversation.');
    }
  };

  const handleDeleteConversation = async (convId) => {
    try {
      await deleteAiConversation(convId);
      const remaining = conversations.filter((c) => c.id !== convId);
      setConversations(remaining);
      if (activeConvId === convId) {
        if (remaining.length > 0) {
          await loadConversation(remaining[0].id);
        } else {
          await handleNewConversation();
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to delete conversation.');
    }
  };

  const handleSend = async (overrideText) => {
    const text = (typeof overrideText === 'string' ? overrideText : input).trim();
    if (!text || !activeConvId || sending) return;

    setErrorMsg('');
    setSending(true);
    setStreamingText('');
    setActiveTools([]);
    if (typeof overrideText !== 'string') setInput('');

    const optimisticUser = {
      id: `temp_user_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const finalData = await sendAiMessageStream({
        conversationId: activeConvId,
        content: text,
        tripId: initialTripId,
        onEvent: (eventType, data) => {
          if (eventType === 'tool_call' && data?.toolName) {
            setActiveTools((prev) => [...prev, data.toolName]);
          } else if (eventType === 'chunk' && data?.delta) {
            setStreamingText((prev) => prev + data.delta);
          } else if (eventType === 'action_proposal' && data?.id) {
            setActionsById((prev) => ({ ...prev, [data.id]: data }));
          }
        },
      });

      if (finalData?.assistantMessage) {
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== optimisticUser.id),
          finalData.userMessage || optimisticUser,
          finalData.assistantMessage,
        ]);
        for (const a of finalData.pendingActions || []) {
          setActionsById((prev) => ({ ...prev, [a.id]: a }));
        }
      }
      const listRes = await listAiConversations();
      setConversations(listRes.items || []);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to get response from AI Travel Copilot.');
    } finally {
      setSending(false);
      setStreamingText('');
      setActiveTools([]);
    }
  };

  const handleConfirmAction = async (actionId) => {
    setActionBusyId(actionId);
    setErrorMsg('');
    try {
      const res = await confirmAiAction(actionId);
      setActionsById((prev) => ({ ...prev, [actionId]: res.action }));
      if (activeConvId) {
        await loadConversation(activeConvId);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to confirm action.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRejectAction = async (actionId) => {
    setActionBusyId(actionId);
    setErrorMsg('');
    try {
      const res = await rejectAiAction(actionId);
      setActionsById((prev) => ({ ...prev, [actionId]: res.action }));
      if (activeConvId) {
        await loadConversation(activeConvId);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to reject action.');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl text-ink-primary flex items-center gap-2">
            <Bot className="h-6 w-6 text-action-primary" />
            AI Travel Copilot
          </h1>
          <p className="text-sm text-ink-secondary">
            Context-aware travel intelligence powered by Wanderwise tools, RAG, and confirmation
            safety.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {initialTripId && (
            <Badge variant="brand">Trip Context Linked</Badge>
          )}
          {health && (
            <Badge variant={health.configured ? (health.isSimulated ? 'warning' : 'success') : 'danger'}>
              {health.status === 'CONFIGURATION_REQUIRED'
                ? 'Configuration Required'
                : health.isSimulated
                  ? 'Simulated Provider (Test Mode)'
                  : `${health.provider} (${health.model})`}
            </Badge>
          )}
        </div>
      </div>

      {health && !health.configured && (
        <div className="rounded-card-sm border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>LLM Provider Not Configured:</strong> {health.reason}
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-card-sm border border-red-300 bg-red-50 dark:bg-red-950/30 p-3 text-sm text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12 min-w-0">
        {/* Conversation Sidebar */}
        <Card className="lg:col-span-4 xl:col-span-3 min-w-0" radius="md">
          <CardHeader
            title="Conversations"
            action={
              <Button
                size="sm"
                variant="primary"
                leftIcon={<MessageSquarePlus className="h-4 w-4" />}
                onClick={handleNewConversation}
              >
                New Chat
              </Button>
            }
          />
          <CardBody className="space-y-2 max-h-[240px] lg:max-h-[540px] overflow-y-auto">
            {loadingInit ? (
              <div className="text-sm text-ink-secondary flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading conversations...
              </div>
            ) : conversations.length === 0 ? (
              <EmptyState
                icon={<Compass className="h-6 w-6" />}
                title="No conversations yet"
                description="Start a new conversation to plan your trip."
              />
            ) : (
              conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`flex items-center justify-between gap-2 rounded-control border p-2.5 text-sm transition-colors ${
                    conv.id === activeConvId
                      ? 'border-action-primary bg-action-primary/10 text-ink-primary'
                      : 'border-surface-border bg-surface-elevated text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadConversation(conv.id)}
                    className="flex-1 text-left truncate font-medium"
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete conversation ${conv.title}`}
                    onClick={() => handleDeleteConversation(conv.id)}
                    className="p-1 text-ink-secondary hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        {/* Main Chat Area */}
        <Card className="lg:col-span-8 xl:col-span-9 min-w-0" radius="md">
          <CardBody className="space-y-4 min-w-0">
            {/* Suggested Prompts */}
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  disabled={sending || !activeConvId}
                  className="inline-flex items-center gap-1.5 rounded-control border border-surface-border bg-surface-soft px-3 py-1.5 text-left text-xs font-medium text-ink-primary hover:border-action-primary transition-colors disabled:opacity-50 max-w-full"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-action-primary" />
                  <span className="break-words">{prompt}</span>
                </button>
              ))}
            </div>

            {/* Messages List */}
            <div className="space-y-4 lg:overflow-y-auto lg:max-h-[460px] pr-1">
              {messages.length === 0 && !sending && (
                <EmptyState
                  icon={<Bot className="h-6 w-6" />}
                  title="Ask Wanderwise AI Copilot"
                  description="Ask for personalized destination recommendations, check your trip feasibility and budget, or optimize your itinerary with safe confirmation previews."
                />
              )}

              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const pendingActionObjects = (msg.pendingActions || []).map(
                  (a) => actionsById[a.id || a] || a
                );

                return (
                  <div
                    key={msg.id}
                    className={`rounded-card-sm p-3.5 ${
                      isUser
                        ? 'ml-auto max-w-[85%] bg-action-primary text-white'
                        : 'mr-auto max-w-[95%] border border-surface-border bg-surface-elevated text-ink-primary'
                    }`}
                  >
                    <div className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</div>

                    {/* Tool Activity Indicators */}
                    {!isUser && msg.toolCalls?.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {msg.toolCalls.map((tc, i) => (
                          <span
                            key={`${tc.toolName}-${i}`}
                            className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-surface-soft px-2 py-0.5 text-xs text-ink-secondary"
                          >
                            <Wrench className="h-3 w-3" />
                            {tc.toolName}: {tc.status}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Structured Blocks */}
                    {!isUser &&
                      (msg.structuredBlocks || []).map((block, idx) => (
                        <StructuredBlockView key={`${msg.id}-block-${idx}`} block={block} />
                      ))}

                    {/* Action Confirmation Cards */}
                    {!isUser &&
                      pendingActionObjects
                        .filter((a) => a && a.id)
                        .map((action) => (
                          <div
                            key={action.id}
                            className="mt-3 rounded-card-sm border border-action-primary/40 bg-surface-soft p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-sm text-ink-primary flex items-center gap-1.5">
                                <ShieldCheck className="h-4 w-4 text-action-primary" />
                                {action.title}
                              </span>
                              <Badge
                                tone={
                                  action.status === 'EXECUTED'
                                    ? 'success'
                                    : action.status === 'REJECTED'
                                      ? 'error'
                                      : 'warning'
                                }
                              >
                                {action.status}
                              </Badge>
                            </div>
                            <p className="text-xs text-ink-secondary">{action.summary}</p>
                            {action.status === 'PENDING' && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                <Button
                                  size="sm"
                                  variant="primary"
                                  leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                                  loading={actionBusyId === action.id}
                                  onClick={() => handleConfirmAction(action.id)}
                                >
                                  Confirm Action
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  leftIcon={<XCircle className="h-3.5 w-3.5" />}
                                  disabled={actionBusyId === action.id}
                                  onClick={() => handleRejectAction(action.id)}
                                >
                                  Reject
                                </Button>
                              </div>
                            )}
                          </div>
                        ))}

                    {/* Sources */}
                    {!isUser && msg.sources?.length > 0 && (
                      <div className="mt-3 border-t border-surface-border pt-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-secondary">
                          Sources & Provenance
                        </div>
                        <ul className="mt-1 space-y-1 text-xs text-ink-secondary">
                          {msg.sources.map((src, idx) => (
                            <li key={`${src.sourceName}-${idx}`} className="flex flex-wrap items-center gap-1.5">
                              <span>
                                {src.sourceName} ({src.sourceType} · {src.freshness})
                              </span>
                              <KnowledgeVerificationBadge
                                status={src.verificationStatus}
                                isEstimate={Boolean(src.isEstimate)}
                              />
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Streaming Indicator */}
              {sending && (
                <div className="mr-auto max-w-[95%] rounded-card-sm border border-surface-border bg-surface-elevated p-3.5 text-sm text-ink-primary">
                  {activeTools.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5 text-xs text-ink-secondary">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Running tools: {activeTools.join(', ')}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap">
                    {streamingText || 'Thinking with Wanderwise intelligence...'}
                  </div>
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex flex-col sm:flex-row gap-2 border-t border-surface-border pt-3"
            >
              <div className="flex-1">
                <Input
                  aria-label="Ask AI Travel Copilot"
                  placeholder="Ask about destinations, your trip itinerary, budget, or route..."
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={sending || !activeConvId}
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                leftIcon={<Send className="h-4 w-4" />}
                loading={sending}
                disabled={!input.trim() || !activeConvId}
              >
                Send
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
