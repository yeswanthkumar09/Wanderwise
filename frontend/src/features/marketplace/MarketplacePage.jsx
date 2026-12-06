import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Clock, MapPin, Scale, Search, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardSkeleton,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  TravelImage,
} from '@/components/ui';
import {
  CATEGORY_LABELS,
  LISTING_CATEGORIES,
  PRICING_UNIT_LABELS,
  fetchMarketplaceListings,
} from './marketplace.api';
import { formatGroupCapacity } from './marketplace.utils';

export function MarketplacePage({ basePath = '/marketplace' }) {
  const [q, setQ] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState('');
  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxDuration, setMaxDuration] = useState('');
  const [packageType, setPackageType] = useState('');
  const [groupSize, setGroupSize] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [compareIds, setCompareIds] = useState([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [countriesFacet, setCountriesFacet] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadListings = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchMarketplaceListings({
        page,
        limit: 12,
        q: searchTerm,
        category,
        country,
        city,
        minPrice,
        maxPrice,
        maxDuration,
        packageType,
        groupSize,
        sort,
      });
      setItems(res.data?.items || []);
      setCountriesFacet(res.data?.facets?.countries || []);
      setMeta(res.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load marketplace listings.');
    } finally {
      setLoading(false);
    }
  }, [page, searchTerm, category, country, city, minPrice, maxPrice, maxDuration, packageType, groupSize, sort]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const handleReset = () => {
    setQ('');
    setSearchTerm('');
    setCategory('');
    setCountry('');
    setCity('');
    setMinPrice('');
    setMaxPrice('');
    setMaxDuration('');
    setPackageType('');
    setGroupSize('');
    setSort('newest');
    setPage(1);
  };

  const toggleCompare = (id) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };
  const compareItems = items.filter((it) => compareIds.includes(it.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Verified Local Providers
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl text-ink-primary mt-1">
            Travel Services Marketplace
          </h1>
          <p className="text-sm text-ink-secondary mt-1.5 max-w-2xl">
            Browse curated tours, transport, accommodations, and local experiences submitted by
            verified Wanderwise providers and moderated for accuracy.
          </p>
        </div>
        <Badge tone="neutral">{meta.total ?? items.length} published services</Badge>
      </div>

      <Card radius="md" className="p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTerm(q.trim());
            setPage(1);
          }}
          className="grid gap-3 md:grid-cols-12 md:items-end"
        >
          <div className="md:col-span-5">
            <Input
              label="Search Services"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search title, city, country, or experience..."
              leftAdornment={<Search className="h-4 w-4" />}
            />
          </div>
          <div className="md:col-span-3">
            <Select
              label="Category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All categories' },
                ...LISTING_CATEGORIES.map((cat) => ({
                  value: cat,
                  label: CATEGORY_LABELS[cat],
                })),
              ]}
            />
          </div>
          <div className="md:col-span-2">
            <Select
              label="Country"
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All countries' },
                ...countriesFacet.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
          <div className="md:col-span-2 flex gap-2">
            <Button type="submit" variant="primary" className="w-full">
              Apply
            </Button>
          </div>
        </form>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end pt-1 border-t border-surface-border">
          <Select
            label="Package Type"
            value={packageType}
            onChange={(e) => {
              setPackageType(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All types' },
              { value: 'FIXED_DEPARTURE', label: 'Fixed Departure' },
              { value: 'FLEXIBLE', label: 'Flexible Dates' },
            ]}
          />
          <Input
            label="City"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
            placeholder="e.g. Kyoto"
          />
          <Input
            label="Min Price"
            type="number"
            min="0"
            value={minPrice}
            onChange={(e) => {
              setMinPrice(e.target.value);
              setPage(1);
            }}
            placeholder="0"
          />
          <Input
            label="Max Price"
            type="number"
            min="0"
            value={maxPrice}
            onChange={(e) => {
              setMaxPrice(e.target.value);
              setPage(1);
            }}
            placeholder="500"
          />
          <Input
            label="Max Duration (units)"
            type="number"
            min="1"
            value={maxDuration}
            onChange={(e) => {
              setMaxDuration(e.target.value);
              setPage(1);
            }}
            placeholder="e.g. 8"
          />
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <Select
                label="Sort By"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: 'newest', label: 'Newest' },
                  { value: 'price_asc', label: 'Price: Low to High' },
                  { value: 'price_desc', label: 'Price: High to Low' },
                  { value: 'title_asc', label: 'Title (A–Z)' },
                ]}
              />
            </div>
            <Button type="button" variant="secondary" onClick={handleReset}>
              Reset
            </Button>
          </div>
        </div>
      </Card>

      {compareIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-action-primary/30 bg-action-secondary/20 px-4 py-3 text-sm">
          <span className="font-medium text-ink-primary">
            {compareIds.length} {compareIds.length === 1 ? 'listing' : 'listings'} selected for comparison (max 3)
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              leftIcon={<Scale className="h-3.5 w-3.5" />}
              disabled={compareIds.length < 2}
              onClick={() => setCompareOpen(true)}
            >
              Compare ({compareIds.length})
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setCompareIds([])}>
              Clear
            </Button>
          </div>
        </div>
      )}

      {errorMsg && (
        <ErrorState
          title="Marketplace unavailable"
          description={errorMsg}
          onRetry={loadListings}
        />
      )}

      {loading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No marketplace services match your filters"
          description="Try clearing search keywords or expanding your price and location filters."
          action={
            <Button variant="secondary" onClick={handleReset}>
              Clear All Filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <Card
                key={item.id}
                radius="md"
                className="flex flex-col justify-between overflow-hidden p-0"
              >
                <div>
                  <Link to={`${basePath}/${item.slug}`} className="block">
                    <TravelImage
                      src={item.coverImage?.url}
                      alt={item.coverImage?.altText || item.title}
                      sourceType={item.coverImage?.sourceType}
                      fallbackTitle={CATEGORY_LABELS[item.category] || item.category}
                      aspect="video"
                      showSourceBadge={Boolean(item.coverImage?.url)}
                      className="border-b border-surface-border"
                    />
                  </Link>

                  <div className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge tone="neutral">
                        {CATEGORY_LABELS[item.category] || item.category}
                      </Badge>
                      <div className="flex items-center gap-1.5">
                        {item.packageDetails?.packageType && (
                          <Badge tone="sage">
                            {item.packageDetails.packageType === 'FIXED_DEPARTURE'
                              ? 'Fixed Departure'
                              : 'Flexible'}
                          </Badge>
                        )}
                        <Badge tone={item.pricing?.pricingType === 'FIXED' ? 'success' : 'warning'}>
                          {item.pricing?.pricingType === 'FIXED' ? 'Fixed Rate' : 'Estimated'}
                        </Badge>
                      </div>
                    </div>

                    <div>
                      <h2 className="font-editorial text-xl text-ink-primary">
                        <Link
                          to={`${basePath}/${item.slug}`}
                          className="hover:text-action-primary transition-colors"
                        >
                          {item.title}
                        </Link>
                      </h2>
                      <p className="text-xs text-ink-secondary flex items-center gap-1 mt-1">
                        <MapPin className="h-3.5 w-3.5 text-action-primary" />
                        <span>
                          {item.serviceLocation?.city}, {item.serviceLocation?.country}
                        </span>
                      </p>
                    </div>

                    <p className="text-sm text-ink-secondary line-clamp-2">
                      {item.shortDescription}
                    </p>

                    <div className="flex flex-wrap gap-3 text-xs text-ink-secondary pt-1">
                      {item.serviceDuration?.value && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {item.serviceDuration.value} {item.serviceDuration.unit?.toLowerCase()}
                        </span>
                      )}
                      {(() => {
                        const capacityLabel = formatGroupCapacity(
                          item.groupCapacity,
                          item.packageDetails?.groupSize
                        );
                        if (!capacityLabel) return null;
                        return (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" />
                            {capacityLabel}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={compareIds.includes(item.id)}
                          onChange={() => toggleCompare(item.id)}
                          className="rounded border-surface-border"
                        />
                        <span>Compare</span>
                      </label>
                      {item.packageDetails?.durationDays && (
                        <span className="text-xs font-medium text-ink-primary">
                          {item.packageDetails.durationDays}D / {item.packageDetails.durationNights}N
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-5 py-4 border-t border-surface-border bg-surface-bg/50 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-ink-primary">
                      {item.pricing?.currency} {item.pricing?.amount}{' '}
                      <span className="text-xs font-normal text-ink-secondary">
                        {PRICING_UNIT_LABELS[item.pricing?.unit] || ''}
                      </span>
                    </p>
                    {item.seller?.businessName && (
                      <p className="text-xs text-ink-secondary inline-flex items-center gap-1">
                        <BadgeCheck className="h-3.5 w-3.5 text-semantic-success" />
                        <span>{item.seller.businessName}</span>
                      </p>
                    )}
                  </div>
                  <Link to={`${basePath}/${item.slug}`}>
                    <Button variant="primary">View Details</Button>
                  </Link>
                </div>
              </Card>
            ))}
          </div>

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-sm text-ink-secondary">
                Page {meta.page} of {meta.totalPages}
              </span>
              <Button
                variant="secondary"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Compare Selected Packages & Services"
      >
        {compareItems.length < 2 ? (
          <p className="text-sm text-ink-secondary">Select at least 2 listings to compare.</p>
        ) : (
          <div className="space-y-4 overflow-x-auto">
            {new Set(compareItems.map((i) => i.pricing?.unit)).size > 1 && (
              <p className="rounded-control bg-semantic-warning-bg text-semantic-warning px-3 py-2 text-xs">
                Note: Selected items use different pricing units (for example per person vs per group). Compare totals accordingly.
              </p>
            )}
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-surface-border">
                  <th className="py-2 pr-3 text-ink-secondary font-semibold">Attribute</th>
                  {compareItems.map((c) => (
                    <th key={c.id} className="py-2 px-3 text-ink-primary font-semibold">
                      {c.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                <tr>
                  <td className="py-2 pr-3 text-ink-secondary">Location</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className="py-2 px-3">
                      {c.serviceLocation?.city}, {c.serviceLocation?.country}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 text-ink-secondary">Package Type</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className="py-2 px-3">
                      {c.packageDetails?.packageType || 'Standard Service'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 text-ink-secondary">Duration</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className="py-2 px-3">
                      {c.packageDetails?.durationDays
                        ? `${c.packageDetails.durationDays}D / ${c.packageDetails.durationNights}N`
                        : c.serviceDuration?.value
                          ? `${c.serviceDuration.value} ${c.serviceDuration.unit?.toLowerCase()}`
                          : 'N/A'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 text-ink-secondary">Pricing</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className="py-2 px-3 font-semibold text-ink-primary">
                      {c.pricing?.currency} {c.pricing?.amount}{' '}
                      <span className="font-normal text-ink-secondary">
                        ({PRICING_UNIT_LABELS[c.pricing?.unit] || c.pricing?.unit})
                      </span>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 text-ink-secondary">Group Size</td>
                  {compareItems.map((c) => (
                    <td key={c.id} className="py-2 px-3">
                      {formatGroupCapacity(c.groupCapacity, c.packageDetails?.groupSize, {
                        fallbackText: 'Not specified by provider',
                      })}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
