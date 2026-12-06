import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Compass,
  Landmark,
  MapPin,
  Mountain,
  Trees,
  Utensils,
  Waves,
} from 'lucide-react';
import { Badge, Card, CardBody, TravelImage } from '@/components/ui';

function getCategoryVisual(categories = []) {
  const first = String(categories[0] || '').toUpperCase();
  if (first === 'ALPINE' || first === 'ADVENTURE') {
    return { Icon: Mountain, gradient: 'from-emerald-900/20 via-action-secondary/45 to-surface-soft' };
  }
  if (first === 'COASTAL') {
    return { Icon: Waves, gradient: 'from-sky-900/20 via-action-secondary/40 to-surface-soft' };
  }
  if (first === 'CULTURE' || first === 'HERITAGE') {
    return { Icon: Landmark, gradient: 'from-amber-900/20 via-action-secondary/45 to-surface-soft' };
  }
  if (first === 'CULINARY') {
    return { Icon: Utensils, gradient: 'from-orange-900/20 via-action-secondary/45 to-surface-soft' };
  }
  if (first === 'NATURE' || first === 'WILDLIFE') {
    return { Icon: Trees, gradient: 'from-teal-900/20 via-action-secondary/45 to-surface-soft' };
  }
  return { Icon: Compass, gradient: 'from-action-primary/15 via-action-secondary/45 to-surface-soft' };
}

function formatLocation(destination) {
  return [destination.cityLocality, destination.stateProvince, destination.country]
    .filter(Boolean)
    .join(', ');
}

export function DestinationCard({ destination, detailBasePath = '/discover', actionSlot = null }) {
  const locationLabel = formatLocation(destination);
  const cover = destination.coverImage;
  const coverUrl = cover?.url || '';
  const { Icon: CatIcon, gradient } = getCategoryVisual(destination.categories);
  const budget = destination.indicativeBudget;
  const hasBudget =
    budget &&
    (typeof budget.minPerDay === 'number' || typeof budget.maxPerDay === 'number');
  const duration = destination.typicalDurationDays;
  const hasDuration =
    duration && (typeof duration.min === 'number' || typeof duration.max === 'number');

  return (
    <Card radius="md" padding="none" interactive className="flex flex-col overflow-hidden">
      <Link
        to={`${detailBasePath}/${destination.slug}`}
        className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action-primary group"
      >
        <TravelImage
          src={coverUrl}
          alt={cover?.altText || `${destination.name} cover`}
          sourceType={cover?.sourceType}
          fallbackTitle={destination.name}
          fallbackIcon={CatIcon}
          fallbackGradient={gradient}
          aspect="video"
          imgClassName="group-hover:scale-[1.02]"
          topLeftSlot={
            <>
              <Badge tone="neutral" className="bg-surface-elevated/95 backdrop-blur-sm">
                {destination.destinationType.replace(/_/g, ' ')}
              </Badge>
              {destination.featured && (
                <Badge tone="accent" className="bg-surface-elevated/95">
                  Featured
                </Badge>
              )}
            </>
          }
        />
      </Link>

      <CardBody className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-2.5">
          <div>
            <Link
              to={`${detailBasePath}/${destination.slug}`}
              className="font-editorial text-xl text-ink-primary hover:text-action-primary transition-colors line-clamp-1"
            >
              {destination.name}
            </Link>
            {locationLabel && (
              <p className="text-xs font-medium text-ink-secondary flex items-center gap-1 mt-0.5">
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{locationLabel}</span>
              </p>
            )}
          </div>

          <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2">
            {destination.shortDescription}
          </p>

          {Array.isArray(destination.categories) && destination.categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {destination.categories.slice(0, 3).map((cat) => (
                <Badge key={cat} tone="sage">
                  {cat}
                </Badge>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-surface-border flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
          <div className="flex flex-wrap items-center gap-3">
            {hasDuration && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {duration.min || duration.max}
                {duration.max && duration.max !== duration.min ? `–${duration.max}` : ''} days
              </span>
            )}
            {Array.isArray(destination.bestTimeToVisit) &&
              destination.bestTimeToVisit.length > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {destination.bestTimeToVisit.slice(0, 2).join(', ')}
                </span>
              )}
          </div>

          <div className="flex items-center gap-2">
            {hasBudget && (
              <span className="inline-flex items-center gap-1 font-semibold text-ink-primary">
                <span>
                  {budget.currency || 'USD'} {budget.minPerDay ?? '?'}–
                  {budget.maxPerDay ?? '?'}/day
                </span>
                <Badge tone="warning">Est.</Badge>
              </span>
            )}
            {actionSlot}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
