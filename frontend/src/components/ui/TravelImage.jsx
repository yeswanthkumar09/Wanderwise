import { useEffect, useState } from 'react';
import { Compass, ImageOff, Sparkles } from 'lucide-react';
import { cn } from '@/utils/cn';

const ASPECT_CLASSES = {
  video: 'aspect-video',
  card: 'aspect-[16/10]',
  wide: 'aspect-[21/9]',
  portrait: 'aspect-[4/5]',
  square: 'aspect-square',
  auto: '',
};

/**
 * Reusable responsive travel photograph container with skeleton loading,
 * honest missing/broken fallback, lazy loading defaults, and optional caption/attribution.
 */
export function TravelImage({
  src = '',
  alt = '',
  caption = '',
  attribution = '',
  license = '',
  sourceType = '',
  fallbackTitle = '',
  fallbackIcon: FallbackIcon = Compass,
  fallbackGradient = 'from-action-primary/15 via-action-secondary/45 to-surface-soft',
  aspect = 'video',
  priority = false,
  className = '',
  imgClassName = '',
  showSourceBadge = false,
  showCaptionBar = false,
  topLeftSlot = null,
}) {
  const [status, setStatus] = useState(src ? 'loading' : 'empty');

  useEffect(() => {
    setStatus(src ? 'loading' : 'empty');
  }, [src]);

  const isFailed = status === 'error' || !src;
  const aspectCls = ASPECT_CLASSES[aspect] ?? ASPECT_CLASSES.video;

  return (
    <figure className={cn('overflow-hidden', className)}>
      <div className={cn('relative w-full bg-surface-soft overflow-hidden', aspectCls)}>
        {!isFailed ? (
          <>
            {status === 'loading' && (
              <div
                aria-hidden="true"
                className="absolute inset-0 animate-pulse bg-gradient-to-br from-surface-soft via-surface-bg to-surface-soft"
              />
            )}
            <img
              src={src}
              alt={alt || fallbackTitle || 'Travel destination'}
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={priority ? 'high' : undefined}
              onLoad={() => setStatus('loaded')}
              onError={() => setStatus('error')}
              className={cn(
                'relative w-full h-full object-cover transition-transform duration-slow',
                imgClassName
              )}
            />
          </>
        ) : (
          <div
            className={cn(
              'w-full h-full flex flex-col items-center justify-center bg-gradient-to-br text-action-primary px-4 text-center',
              fallbackGradient
            )}
          >
            <div className="h-11 w-11 rounded-full bg-surface-elevated/90 flex items-center justify-center mb-2 shadow-soft">
              {status === 'error' ? (
                <ImageOff className="h-5 w-5 text-ink-secondary" aria-hidden="true" />
              ) : (
                <FallbackIcon className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            {fallbackTitle && (
              <span className="font-editorial text-base sm:text-lg text-ink-primary line-clamp-1">
                {fallbackTitle}
              </span>
            )}
            {(status === 'error' || !fallbackTitle) && (
              <span
                className={cn(
                  fallbackTitle
                    ? 'text-xs text-ink-secondary mt-0.5'
                    : 'font-editorial text-base sm:text-lg text-ink-primary line-clamp-1'
                )}
              >
                {status === 'error' ? 'Image unavailable' : 'Photograph unavailable'}
              </span>
            )}
          </div>
        )}

        {topLeftSlot && (
          <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-1.5">{topLeftSlot}</div>
        )}

        {showSourceBadge && !isFailed && sourceType && (
          <div className="absolute bottom-2.5 right-2.5 z-10">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/70 text-white px-2.5 py-0.5 text-[10px] font-medium backdrop-blur-sm">
              {sourceType === 'AI_GENERATED' && <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />}
              {sourceType === 'AI_GENERATED'
                ? 'Generated visual'
                : sourceType === 'CURATED_PHOTOGRAPH'
                  ? 'Curated photo'
                  : 'Provider photo'}
            </span>
          </div>
        )}
      </div>

      {showCaptionBar && !isFailed && (caption || attribution || license) && (
        <figcaption className="px-3 py-2 text-[11px] leading-snug text-ink-secondary bg-surface-card border-t border-surface-border space-y-0.5">
          {caption && <p className="text-ink-primary">{caption}</p>}
          {(attribution || license) && (
            <p className="text-ink-muted">
              {attribution ? `Credit: ${attribution}` : ''}
              {attribution && license ? ' · ' : ''}
              {license ? `License: ${license}` : ''}
            </p>
          )}
        </figcaption>
      )}
    </figure>
  );
}
