import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutGrid, Map as MapIcon, RotateCcw, Search, SlidersHorizontal, Sparkles, ThumbsDown, ThumbsUp } from 'lucide-react';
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
  TravelImage,
} from '@/components/ui';
import {
  fetchDestinationRecommendations,
  submitRecommendationFeedback,
} from '@/features/recommendations/recommendations.api';
import { TravelPreferencesModal } from '@/features/recommendations/TravelPreferencesModal';
import { useAuthStore } from '@/stores/useAuthStore';
import { DestinationCard } from './DestinationCard';
import {
  BEST_TIME_OPTIONS,
  DESTINATION_CATEGORIES,
  DESTINATION_TYPES,
  fetchPublicDestinations,
} from './destinations.api';

const DestinationMap = lazy(() =>
  import('./DestinationMap').then((mod) => ({ default: mod.DestinationMap }))
);

const INITIAL_FILTERS = {
  q: '',
  country: '',
  category: '',
  type: '',
  maxBudget: '',
  bestTime: '',
  sort: 'featured',
  page: 1,
};

export function DiscoverPage({ insideWorkspace = false }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const detailBasePath = insideWorkspace ? '/customer/discover' : '/discover';

  const initialQ = searchParams.get('q') || '';
  const initialCategory = searchParams.get('category') || '';

  const [filters, setFilters] = useState({
    ...INITIAL_FILTERS,
    q: initialQ,
    category: initialCategory,
  });
  const [searchDraft, setSearchDraft] = useState(initialQ);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'map'
  const [items, setItems] = useState([]);
  const [facets, setFacets] = useState({ countries: [] });
  const [meta, setMeta] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [recommendations, setRecommendations] = useState([]);
  const [recInfo, setRecInfo] = useState(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const isAuthenticated = useAuthStore((s) => s.status === 'authenticated');

  const loadRecommendations = useCallback(async () => {
    try {
      const res = await fetchDestinationRecommendations({ limit: 3 });
      const validRecs = (res.data?.items || []).filter(
        (item) => item?.destination?.id && item?.destination?.slug
      );
      setRecommendations(validRecs);
      setRecInfo(validRecs.length > 0 ? res.data || null : null);
    } catch {
      // Non-blocking fallback
    }
  }, []);

  const loadDestinations = useCallback(async (activeFilters) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchPublicDestinations({
        ...activeFilters,
        limit: 9,
      });
      setItems(res.data?.items || []);
      setFacets(res.data?.facets || { countries: [] });
      setMeta(res.meta || { page: 1, limit: 9, total: 0, totalPages: 1 });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load destinations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDestinations(filters);
  }, [filters, loadDestinations]);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setFilters((prev) => ({ ...prev, q: searchDraft.trim(), page: 1 }));
  };

  const handleFilterChange = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }));
  };

  const handleClearFilters = () => {
    setSearchDraft('');
    setFilters(INITIAL_FILTERS);
  };

  const hasActiveFilters = Boolean(
    filters.q ||
      filters.country ||
      filters.category ||
      filters.type ||
      filters.maxBudget ||
      filters.bestTime
  );

  return (
    <div
      className={
        insideWorkspace
          ? 'space-y-8'
          : 'mx-auto max-w-wide px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8'
      }
    >
      {/* Editorial Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-surface-border pb-6">
        <div className="space-y-2 max-w-2xl">
          <Badge tone="sage">Published Destination Directory</Badge>
          <h1 className="font-editorial text-3xl sm:text-4xl text-ink-primary">
            Discover Destinations
          </h1>
          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
            Explore curated, administrator-reviewed destinations with transparent
            geographic coordinates and indicative daily cost ranges.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAuthenticated && (
            <Button
              variant="secondary"
              leftIcon={<SlidersHorizontal className="h-4 w-4" />}
              onClick={() => setPrefsOpen(true)}
            >
              Travel Preferences
            </Button>
          )}
          <Button
            variant={viewMode === 'grid' ? 'primary' : 'secondary'}
            leftIcon={<LayoutGrid className="h-4 w-4" />}
            onClick={() => setViewMode('grid')}
          >
            Grid
          </Button>
          <Button
            variant={viewMode === 'map' ? 'primary' : 'secondary'}
            leftIcon={<MapIcon className="h-4 w-4" />}
            onClick={() => setViewMode('map')}
          >
            Map + List
          </Button>
        </div>
      </div>

      {/* Phase 6: Personalized / General Discovery Recommendations */}
      {recommendations.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-action-primary" />
              <h2 className="font-editorial text-2xl text-ink-primary">
                {recInfo?.isColdStart ? 'Curated Discovery Picks' : 'Recommended for You'}
              </h2>
              <Badge tone={recInfo?.isColdStart ? 'neutral' : 'sage'}>
                {recInfo?.isColdStart ? 'General Discovery' : 'Personalized'}
              </Badge>
            </div>
            {recInfo && (
              <span className="text-[11px] text-ink-muted">
                Source: {recInfo.providerSource} • {recInfo.algorithm}
              </span>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {recommendations.map((rec) => (
              <Card key={rec.destination.id} radius="md" padding="none" className="overflow-hidden">
                <Link to={`${detailBasePath}/${rec.destination.slug}`} className="block">
                  <TravelImage
                    src={rec.destination.coverImage?.url}
                    alt={rec.destination.coverImage?.altText || rec.destination.name}
                    sourceType={rec.destination.coverImage?.sourceType}
                    fallbackTitle={rec.destination.name}
                    aspect="video"
                  />
                </Link>
                <CardBody className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`${detailBasePath}/${rec.destination.slug}`}
                      className="font-editorial text-lg text-action-primary hover:underline"
                    >
                      {rec.destination.name}
                    </Link>
                    <Badge tone="info">{rec.destination.country}</Badge>
                  </div>
                  <ul className="text-xs text-ink-secondary space-y-1 list-disc list-inside">
                    {(rec.reasons || []).slice(0, 2).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                  {isAuthenticated && (
                    <div className="flex items-center gap-2 pt-2 border-t border-border-subtle">
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<ThumbsUp className="h-3 w-3" />}
                        onClick={async () => {
                          await submitRecommendationFeedback({
                            destinationId: rec.destination.id,
                            action: 'RELEVANT',
                            source: 'DISCOVERY',
                          });
                          loadRecommendations();
                        }}
                      >
                        Relevant
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<ThumbsDown className="h-3 w-3" />}
                        onClick={async () => {
                          await submitRecommendationFeedback({
                            destinationId: rec.destination.id,
                            action: 'DISMISSED',
                            source: 'DISCOVERY',
                          });
                          loadRecommendations();
                        }}
                      >
                        Dismiss
                      </Button>
                    </div>
                  )}
                </CardBody>
              </Card>
            ))}
          </div>
        </section>
      )}

      <TravelPreferencesModal
        open={prefsOpen}
        onClose={() => setPrefsOpen(false)}
        onSaved={loadRecommendations}
      />

      {/* Search & Filter Controls */}
      <Card radius="md" className="space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Input
              aria-label="Search destinations"
              placeholder="Search destination name, city, country, or category..."
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              leftAdornment={<Search className="h-4 w-4" />}
            />
          </div>
          <Button type="submit" variant="primary">
            Search
          </Button>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              leftIcon={<RotateCcw className="h-4 w-4" />}
              onClick={handleClearFilters}
            >
              Clear Filters
            </Button>
          )}
        </form>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Select
            label="Country"
            value={filters.country}
            onChange={(e) => handleFilterChange('country', e.target.value)}
            options={[
              { value: '', label: 'All countries' },
              ...(facets.countries || []).map((c) => ({ value: c, label: c })),
            ]}
          />

          <Select
            label="Category"
            value={filters.category}
            onChange={(e) => handleFilterChange('category', e.target.value)}
            options={[
              { value: '', label: 'All categories' },
              ...DESTINATION_CATEGORIES.map((c) => ({ value: c, label: c })),
            ]}
          />

          <Select
            label="Type"
            value={filters.type}
            onChange={(e) => handleFilterChange('type', e.target.value)}
            options={[{ value: '', label: 'All types' }, ...DESTINATION_TYPES]}
          />

          <Select
            label="Best Time"
            value={filters.bestTime}
            onChange={(e) => handleFilterChange('bestTime', e.target.value)}
            options={[{ value: '', label: 'Any season' }, ...BEST_TIME_OPTIONS]}
          />

          <Input
            label="Max Daily Budget"
            type="number"
            min={0}
            placeholder="e.g. 200"
            value={filters.maxBudget}
            onChange={(e) => handleFilterChange('maxBudget', e.target.value)}
          />

          <Select
            label="Sort By"
            value={filters.sort}
            onChange={(e) => handleFilterChange('sort', e.target.value)}
            options={[
              { value: 'featured', label: 'Featured first' },
              { value: 'newest', label: 'Recently published' },
              { value: 'name_asc', label: 'Name (A–Z)' },
              { value: 'budget_asc', label: 'Lowest est. budget' },
            ]}
          />
        </div>
      </Card>

      {/* Results Area */}
      {loading ? (
        <LoadingState count={4} />
      ) : errorMsg ? (
        <ErrorState
          title="Unable to load destinations"
          description={errorMsg}
          onRetry={() => loadDestinations(filters)}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No destinations match your criteria"
          description={
            hasActiveFilters
              ? 'Try widening your budget, season, or search terms to view published destinations.'
              : 'No destinations have been published yet. Administrators can create and publish destinations from Admin Governance.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="soft" onClick={handleClearFilters}>
                Reset All Filters
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span>
              Showing {items.length} of {meta.total} published destination
              {meta.total === 1 ? '' : 's'}
            </span>
            <span>
              Page {meta.page} of {meta.totalPages}
            </span>
          </div>

          {viewMode === 'map' && (
            <Suspense fallback={<LoadingState count={2} />}>
              <DestinationMap
                destinations={items}
                heightClass="h-80 sm:h-96"
                onSelectDestination={(dest) => navigate(`${detailBasePath}/${dest.slug}`)}
              />
            </Suspense>
          )}

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((destination) => (
              <DestinationCard
                key={destination.id}
                destination={destination}
                detailBasePath={detailBasePath}
              />
            ))}
          </div>

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <Button
                variant="secondary"
                disabled={meta.page <= 1}
                onClick={() =>
                  setFilters((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
                }
              >
                Previous
              </Button>
              <span className="text-sm font-medium text-ink-primary px-2">
                Page {meta.page} / {meta.totalPages}
              </span>
              <Button
                variant="secondary"
                disabled={meta.page >= meta.totalPages}
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    page: Math.min(meta.totalPages, prev.page + 1),
                  }))
                }
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
