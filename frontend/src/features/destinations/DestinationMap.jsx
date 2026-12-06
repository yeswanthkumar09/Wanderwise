import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { Card } from '@/components/ui';
import { hasValidCoordinates } from '@/utils/coordinates';
import { attachReliableOsmTiles } from '@/utils/leafletMap';
import { cn } from '@/utils/cn';

export { hasValidCoordinates };

function createPinIcon() {
  return L.divIcon({
    className: 'ww-leaflet-pin',
    html: '<div style="width:26px;height:26px;border-radius:9999px;background:#173F35;border:3px solid #F5F2E9;box-shadow:0 3px 10px rgba(23,63,53,0.35);"></div>',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Reusable responsive Leaflet map supporting single destination pins or multi-destination discovery views.
 * Never fabricates coordinates; degrades cleanly when geographic data is absent or invalid.
 */
export function DestinationMap({
  destinations = [],
  heightClass = 'h-72 sm:h-80',
  zoom = 11,
  onSelectDestination = null,
  className = '',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const [tileUnavailable, setTileUnavailable] = useState(false);

  const mappable = useMemo(
    () => destinations.filter((d) => hasValidCoordinates(d?.latitude, d?.longitude)),
    [destinations]
  );

  useEffect(() => {
    if (!containerRef.current || mappable.length === 0) return undefined;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    setTileUnavailable(false);
    const first = mappable[0];
    const map = L.map(containerRef.current, {
      center: [first.latitude, first.longitude],
      zoom: mappable.length === 1 ? zoom : 4,
      scrollWheelZoom: false,
    });

    const detachTiles = attachReliableOsmTiles(L, map, containerRef.current, {
      onTileStateChange: ({ unavailable }) => setTileUnavailable(unavailable),
    });

    const icon = createPinIcon();
    const bounds = [];

    for (const item of mappable) {
      const marker = L.marker([item.latitude, item.longitude], { icon }).addTo(map);
      const locationText = [item.cityLocality, item.stateProvince, item.country]
        .filter(Boolean)
        .join(', ');
      marker.bindPopup(
        `<div style="font-family:Manrope,sans-serif;">
          <strong style="color:#173F35;font-size:13px;">${escapeHtml(item.name)}</strong>
          ${locationText ? `<div style="color:#78827B;font-size:12px;margin-top:2px;">${escapeHtml(locationText)}</div>` : ''}
        </div>`
      );
      if (onSelectDestination) {
        marker.on('click', () => onSelectDestination(item));
      }
      bounds.push([item.latitude, item.longitude]);
    }

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 11 });
    }

    mapRef.current = map;

    return () => {
      detachTiles();
      map.remove();
      mapRef.current = null;
    };
  }, [mappable, zoom, onSelectDestination]);

  if (mappable.length === 0) {
    return (
      <Card
        radius="md"
        className={cn(
          'flex flex-col items-center justify-center text-center p-6 border-dashed',
          heightClass,
          className
        )}
      >
        <div className="h-10 w-10 rounded-full bg-surface-soft text-ink-secondary flex items-center justify-center mb-3">
          <MapPin className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-ink-primary">
          Map coordinates unavailable
        </p>
        <p className="text-xs text-ink-secondary mt-1 max-w-sm">
          Geographic coordinates have not been verified for this selection, so no marker is
          plotted.
        </p>
      </Card>
    );
  }

  return (
    <div
      className={cn(
        'relative rounded-card-md overflow-hidden border border-surface-border bg-surface-card min-h-[260px]',
        heightClass,
        className
      )}
    >
      <div
        ref={containerRef}
        aria-label="Interactive destination map"
        className="w-full h-full min-h-[260px] z-0"
      />
      {tileUnavailable && (
        <div
          role="status"
          className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-surface-card/95 p-5 text-center"
        >
          <MapPin className="h-5 w-5 text-action-primary mb-2" aria-hidden="true" />
          <p className="text-sm font-semibold text-ink-primary">
            Map tiles temporarily unavailable
          </p>
          <p className="text-xs text-ink-secondary mt-1 max-w-md">
            Showing verified coordinates for {mappable[0]?.name} (
            {mappable[0]?.latitude.toFixed(4)}, {mappable[0]?.longitude.toFixed(4)}).
          </p>
        </div>
      )}
    </div>
  );
}
