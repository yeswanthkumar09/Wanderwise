import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Accessibility,
  ArrowLeft,
  Calendar,
  Clock,
  CloudSun,
  Compass,
  Globe,
  Info,
  MapPin,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  LoadingState,
  TravelImage,
} from '@/components/ui';
import { SaveDestinationButton } from '@/features/saved-destinations/SaveDestinationButton';
import { AddToTripModal } from '@/features/trips/AddToTripModal';
import { fetchSimilarDestinations } from '@/features/recommendations/recommendations.api';
import { fetchTravelDataBySlug } from '@/features/travelData/travelData.api';
import { useAuthStore } from '@/stores/useAuthStore';
import { DestinationCard } from './DestinationCard';
import { fetchDestinationBySlug } from './destinations.api';

const DestinationMap = lazy(() =>
  import('./DestinationMap').then((mod) => ({ default: mod.DestinationMap }))
);

export function DestinationDetailPage({ insideWorkspace = false }) {
  const { slug } = useParams();
  const backPath = insideWorkspace ? '/customer/discover' : '/discover';
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const isCustomer = authStatus === 'authenticated' && user?.role === 'CUSTOMER';

  const [destination, setDestination] = useState(null);
  const [related, setRelated] = useState([]);
  const [similar, setSimilar] = useState([]);
  const [knowledge, setKnowledge] = useState({
    attractions: [],
    guides: [],
    budgets: [],
    sampleItineraries: [],
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [addToTripOpen, setAddToTripOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchDestinationBySlug(slug);
      const dest = res.data?.destination || null;
      setDestination(dest);
      setRelated(res.data?.related || []);
      fetchTravelDataBySlug(slug)
        .then((tdRes) => {
          if (tdRes?.data) {
            setKnowledge({
              attractions: tdRes.data.attractions || [],
              guides: tdRes.data.guides || [],
              budgets: tdRes.data.budgets || [],
              sampleItineraries: tdRes.data.sampleItineraries || [],
            });
          }
        })
        .catch(() => {});
      if (dest?.id) {
        fetchSimilarDestinations(dest.id, { limit: 3 })
          .then((simRes) =>
            setSimilar(
              (simRes.data?.items || []).filter(
                (item) => item?.destination?.id && item?.destination?.slug
              )
            )
          )
          .catch(() => setSimilar([]));
      }
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load destination details.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const wrapperClass = insideWorkspace
    ? 'space-y-8'
    : 'mx-auto max-w-wide px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8';

  if (loading) {
    return (
      <div className={wrapperClass}>
        <LoadingState count={2} />
      </div>
    );
  }

  if (errorMsg || !destination) {
    return (
      <div className={wrapperClass}>
        <ErrorState
          title="Destination not available"
          description={errorMsg || 'This destination could not be found.'}
          onRetry={loadDetail}
        />
        <Link to={backPath}>
          <Button variant="secondary" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Back to Discover
          </Button>
        </Link>
      </div>
    );
  }

  const locationParts = [
    destination.cityLocality,
    destination.stateProvince,
    destination.country,
  ].filter(Boolean);
  const budget = destination.indicativeBudget;
  const hasBudget =
    budget &&
    (typeof budget.minPerDay === 'number' || typeof budget.maxPerDay === 'number');
  const duration = destination.typicalDurationDays;
  const hasDuration =
    duration && (typeof duration.min === 'number' || typeof duration.max === 'number');

  return (
    <div className={wrapperClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-action-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Destinations</span>
        </Link>
        <div className="flex items-center gap-2">
          {isCustomer && (
            <Button variant="secondary" size="sm" onClick={() => setAddToTripOpen(true)}>
              Add to Trip
            </Button>
          )}
          <SaveDestinationButton destinationId={destination.id} />
        </div>
      </div>

      <AddToTripModal
        open={addToTripOpen}
        onClose={() => setAddToTripOpen(false)}
        sourceType="DESTINATION"
        item={destination}
      />

      {/* Hero Cover + Title */}
      <Card radius="lg" padding="none" className="overflow-hidden">
        <TravelImage
          src={destination.coverImage?.url}
          alt={destination.coverImage?.altText || destination.name}
          caption={destination.coverImage?.caption}
          attribution={destination.coverImage?.attribution}
          license={destination.coverImage?.license}
          sourceType={destination.coverImage?.sourceType}
          aspect="wide"
          priority
          showSourceBadge
          showCaptionBar
          className="border-b border-surface-border"
        />
        <div className="p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="sage">{destination.destinationType.replace(/_/g, ' ')}</Badge>
            {destination.featured && <Badge tone="accent">Featured</Badge>}
            {destination.provenance?.classification && (
              <Badge tone="info">
                Source: {destination.provenance.classification.replace(/_/g, ' ')}
              </Badge>
            )}
          </div>

          <h1 className="font-editorial text-3xl sm:text-5xl text-ink-primary">
            {destination.name}
          </h1>

          <p className="text-sm sm:text-base font-medium text-ink-secondary flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-action-primary shrink-0" />
            <span>{locationParts.join(', ')}</span>
          </p>

          <p className="text-base sm:text-lg text-ink-primary leading-relaxed max-w-3xl">
            {destination.shortDescription}
          </p>
        </div>
      </Card>

      {/* Main Content + Logistics Sidebar */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-6">
          <Card radius="md">
            <CardHeader title="Overview & Context" />
            <CardBody className="space-y-4">
              <p className="text-sm sm:text-base text-ink-primary leading-relaxed whitespace-pre-line">
                {destination.detailedDescription}
              </p>

              {destination.categories?.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {destination.categories.map((cat) => (
                    <Badge key={cat} tone="neutral">
                      {cat}
                    </Badge>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          {destination.knownAttractions?.length > 0 && (
            <Card radius="md">
              <CardHeader title="Notable Attractions" />
              <CardBody className="grid gap-3 sm:grid-cols-2">
                {destination.knownAttractions.map((item, idx) => (
                  <div
                    key={`${item.name}-${idx}`}
                    className="rounded-control border border-surface-border bg-surface-bg p-4 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm text-ink-primary">{item.name}</p>
                      {item.category && <Badge tone="sage">{item.category}</Badge>}
                    </div>
                    {item.summary && (
                      <p className="text-xs text-ink-secondary leading-relaxed">
                        {item.summary}
                      </p>
                    )}
                  </div>
                ))}
              </CardBody>
            </Card>
          )}

          {destination.travelTips?.length > 0 && (
            <Card radius="md">
              <CardHeader title="Practical Travel Tips" />
              <CardBody>
                <ul className="space-y-2.5 text-sm text-ink-primary">
                  {destination.travelTips.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <Compass className="h-4 w-4 text-action-primary shrink-0 mt-0.5" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}

          {destination.gallery?.length > 0 && (
            <Card radius="md">
              <CardHeader title="Destination Gallery" subtitle={`${destination.gallery.length} curated photographs`} />
              <CardBody className="grid gap-4 sm:grid-cols-2">
                {destination.gallery.map((img, idx) => (
                  <TravelImage
                    key={`${img.publicId || img.url}-${idx}`}
                    src={img.url}
                    alt={img.altText || destination.name}
                    caption={img.caption || img.altText}
                    attribution={img.attribution}
                    license={img.license}
                    sourceType={img.sourceType}
                    aspect="video"
                    showSourceBadge
                    showCaptionBar
                    className="rounded-card-sm border border-surface-border"
                  />
                ))}
              </CardBody>
            </Card>
          )}

          {/* Interactive Leaflet Map */}
          <div className="space-y-3">
            <h2 className="font-editorial text-2xl text-ink-primary">Location Map</h2>
            {destination.regionDescription && (
              <p className="text-sm text-ink-secondary">{destination.regionDescription}</p>
            )}
            <Suspense fallback={<LoadingState count={2} />}>
              <DestinationMap destinations={[destination]} heightClass="h-80" zoom={11} />
            </Suspense>
          </div>

          {/* Curated Travel Knowledge Sections */}
          {knowledge.attractions.length > 0 && (
            <Card radius="md">
              <CardHeader title="Curated Attractions" />
              <CardBody className="grid gap-4 sm:grid-cols-2">
                {knowledge.attractions.map((attr) => {
                  const primaryPhoto = attr.imageAssets?.[0] || null;
                  return (
                    <div
                      key={attr._id || attr.slug}
                      className="rounded-card-sm border border-surface-border bg-surface-bg overflow-hidden flex flex-col"
                    >
                      <TravelImage
                        src={primaryPhoto?.url || ''}
                        alt={primaryPhoto?.altText || attr.name}
                        caption={primaryPhoto?.caption}
                        attribution={primaryPhoto?.attribution}
                        license={primaryPhoto?.license}
                        sourceType={primaryPhoto?.sourceType}
                        aspect="video"
                        showSourceBadge={Boolean(primaryPhoto?.url)}
                        showCaptionBar={Boolean(primaryPhoto?.url)}
                      />
                      <div className="p-4 space-y-1.5 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-sm text-ink-primary">{attr.name}</p>
                          <Badge tone="neutral">{attr.category}</Badge>
                        </div>
                        <p className="text-xs text-ink-secondary leading-relaxed">
                          {attr.shortDescription}
                        </p>
                        {attr.recommendedVisitDuration && (
                          <p className="text-[11px] text-ink-secondary pt-1">
                            Suggested visit: {attr.recommendedVisitDuration}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </CardBody>
            </Card>
          )}

          {knowledge.guides.length > 0 && (
            <Card radius="md">
              <CardHeader title="Travel Guides & Local Guidance" />
              <CardBody className="space-y-4">
                {knowledge.guides.map((g) => (
                  <div key={g._id || g.slug} className="space-y-2.5 border-b border-surface-border pb-4 last:border-b-0 last:pb-0">
                    {g.coverImage?.url && (
                      <TravelImage
                        src={g.coverImage.url}
                        alt={g.coverImage.altText || g.title}
                        caption={g.coverImage.caption}
                        attribution={g.coverImage.attribution}
                        license={g.coverImage.license}
                        sourceType={g.coverImage.sourceType}
                        showCaptionBar
                        aspect="video"
                        className="rounded-control border border-surface-border"
                      />
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-sm text-ink-primary">{g.title}</h3>
                      {g.lastVerifiedAt && (
                        <span className="text-[11px] text-ink-secondary">
                          Verified: {new Date(g.lastVerifiedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-secondary leading-relaxed">{g.content}</p>
                  </div>
                ))}
              </CardBody>
            </Card>
          )}

          {knowledge.budgets.length > 0 && (
            <Card radius="md">
              <CardHeader
                title="Indicative Daily Budgets"
                action={<Badge tone="warning">Planning Estimates Only</Badge>}
              />
              <CardBody className="grid gap-3 sm:grid-cols-2">
                {knowledge.budgets.map((b) => (
                  <div
                    key={b._id}
                    className="rounded-control border border-surface-border bg-surface-bg p-4 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-ink-primary">
                        {b.budgetLevel} ({b.travelerType})
                      </span>
                      <span className="font-bold text-action-primary">
                        {b.currency} {b.dailyTotalEstimate}/day
                      </span>
                    </div>
                    <p className="text-ink-secondary">
                      Stay: {b.currency} {b.accommodationEstimate} • Food: {b.currency}{' '}
                      {b.foodEstimate} • Local Transit: {b.currency} {b.localTransportEstimate}
                    </p>
                    <p className="text-[11px] text-ink-secondary">{b.estimationMethod}</p>
                  </div>
                ))}
              </CardBody>
            </Card>
          )}

          {knowledge.sampleItineraries.length > 0 && (
            <Card radius="md">
              <CardHeader
                title="Sample Itineraries"
                action={<Badge tone="neutral">Suggested Outline</Badge>}
              />
              <CardBody className="space-y-4">
                {knowledge.sampleItineraries.map((itin) => (
                  <div key={itin._id || itin.slug} className="space-y-3">
                    {itin.coverImage?.url && (
                      <TravelImage
                        src={itin.coverImage.url}
                        alt={itin.coverImage.altText || itin.title}
                        caption={itin.coverImage.caption}
                        attribution={itin.coverImage.attribution}
                        license={itin.coverImage.license}
                        sourceType={itin.coverImage.sourceType}
                        showCaptionBar
                        aspect="video"
                        className="rounded-control border border-surface-border"
                      />
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-base text-ink-primary">{itin.title}</h3>
                      <Badge tone="sage">
                        {itin.durationDays}D / {itin.durationNights}N
                      </Badge>
                    </div>
                    <p className="text-xs text-ink-secondary">{itin.description}</p>
                    <div className="space-y-2">
                      {(itin.days || []).map((day) => (
                        <div
                          key={day.dayNumber}
                          className="rounded-control border border-surface-border bg-surface-bg p-3 text-xs flex flex-col sm:flex-row gap-3 items-start"
                        >
                          {day.image?.url && (
                            <div className="w-full sm:w-32 shrink-0">
                              <TravelImage
                                src={day.image.url}
                                alt={day.image.altText || day.title}
                                aspect="video"
                                className="rounded-control border border-surface-border"
                              />
                            </div>
                          )}
                          <div className="flex-1">
                            <p className="font-semibold text-ink-primary">
                              Day {day.dayNumber}: {day.title}
                            </p>
                            {day.activities?.length > 0 && (
                              <p className="text-ink-secondary mt-1">{day.activities.join(' • ')}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </CardBody>
            </Card>
          )}
        </div>

        {/* Sidebar Logistics */}
        <div className="lg:col-span-4 space-y-5">
          <Card radius="md" elevated className="space-y-4">
            <CardHeader title="Travel Essentials" />
            <CardBody className="space-y-3.5 text-sm">
              {hasBudget && (
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-surface-border">
                  <div>
                    <p className="text-xs text-ink-secondary">Indicative Daily Budget</p>
                    <p className="font-semibold text-ink-primary mt-0.5">
                      {budget.currency || 'USD'} {budget.minPerDay ?? '?'}–
                      {budget.maxPerDay ?? '?'} / day
                    </p>
                    {budget.basisNote && (
                      <p className="text-xs text-ink-secondary mt-1">{budget.basisNote}</p>
                    )}
                  </div>
                  <Badge tone="warning">Estimated</Badge>
                </div>
              )}

              {hasDuration && (
                <div className="flex items-center gap-2.5">
                  <Clock className="h-4 w-4 text-action-primary shrink-0" />
                  <span>
                    Typical visit: {duration.min || duration.max}
                    {duration.max && duration.max !== duration.min
                      ? `–${duration.max}`
                      : ''}{' '}
                    days
                  </span>
                </div>
              )}

              {destination.bestTimeToVisit?.length > 0 && (
                <div className="flex items-center gap-2.5">
                  <Calendar className="h-4 w-4 text-action-primary shrink-0" />
                  <span>Best time: {destination.bestTimeToVisit.join(', ')}</span>
                </div>
              )}

              {destination.languages?.length > 0 && (
                <div className="flex items-center gap-2.5">
                  <Globe className="h-4 w-4 text-action-primary shrink-0" />
                  <span>Languages: {destination.languages.join(', ')}</span>
                </div>
              )}

              {destination.timeZone && (
                <div className="flex items-center gap-2.5">
                  <Info className="h-4 w-4 text-action-primary shrink-0" />
                  <span>Time Zone: {destination.timeZone}</span>
                </div>
              )}
            </CardBody>
          </Card>

          {(destination.climateInfo?.summary || destination.climateInfo?.seasonalNotes) && (
            <Card radius="md">
              <CardHeader
                title="Climate Notes"
                action={
                  <Badge tone={destination.climateInfo.verified ? 'success' : 'neutral'}>
                    {destination.climateInfo.verified ? 'Verified' : 'General Note'}
                  </Badge>
                }
              />
              <CardBody className="space-y-2 text-sm text-ink-secondary">
                <div className="flex items-start gap-2">
                  <CloudSun className="h-4 w-4 text-action-primary shrink-0 mt-0.5" />
                  <span>{destination.climateInfo.summary}</span>
                </div>
                {destination.climateInfo.seasonalNotes && (
                  <p className="text-xs">{destination.climateInfo.seasonalNotes}</p>
                )}
              </CardBody>
            </Card>
          )}

          {(destination.accessibilityInfo?.summary ||
            destination.accessibilityInfo?.mobilityNotes) && (
            <Card radius="md">
              <CardHeader title="Accessibility Information" />
              <CardBody className="space-y-2 text-sm text-ink-secondary">
                <div className="flex items-start gap-2">
                  <Accessibility className="h-4 w-4 text-action-primary shrink-0 mt-0.5" />
                  <span>{destination.accessibilityInfo.summary}</span>
                </div>
                {destination.accessibilityInfo.mobilityNotes && (
                  <p className="text-xs">{destination.accessibilityInfo.mobilityNotes}</p>
                )}
              </CardBody>
            </Card>
          )}

          <Card radius="md">
            <CardHeader title="Data Provenance" />
            <CardBody className="space-y-1.5 text-xs text-ink-secondary">
              <p>
                <strong className="text-ink-primary">Classification:</strong>{' '}
                {destination.provenance?.classification || 'ADMIN_ENTERED'}
              </p>
              {destination.provenance?.sourceName && (
                <p>
                  <strong className="text-ink-primary">Source:</strong>{' '}
                  {destination.provenance.sourceName}
                </p>
              )}
              {destination.provenance?.lastReviewedAt && (
                <p>
                  <strong className="text-ink-primary">Last Reviewed:</strong>{' '}
                  {new Date(destination.provenance.lastReviewedAt).toLocaleDateString()}
                </p>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {/* Similar Destinations (Phase 6 Metadata Similarity) */}
      {similar.length > 0 && (
        <section className="space-y-5 pt-4 border-t border-surface-border">
          <h2 className="font-editorial text-2xl text-ink-primary">
            Similar Destinations
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {similar.map((item) => (
              <div key={item.destination.id} className="space-y-2">
                <DestinationCard
                  destination={item.destination}
                  detailBasePath={backPath}
                />
                {item.reasons?.length > 0 && (
                  <p className="text-xs text-ink-secondary px-1">
                    {item.reasons[0]} (Match {Math.round(item.similarityScore * 100)}%)
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Related Destinations */}
      {related.length > 0 && (
        <section className="space-y-5 pt-4 border-t border-surface-border">
          <h2 className="font-editorial text-2xl text-ink-primary">
            Related Destinations
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <DestinationCard
                key={item.id}
                destination={item}
                detailBasePath={backPath}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
