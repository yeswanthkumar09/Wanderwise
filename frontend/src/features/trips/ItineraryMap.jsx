import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { Card } from '@/components/ui';
import { hasValidCoordinates } from '@/utils/coordinates';
import { attachReliableOsmTiles } from '@/utils/leafletMap';
import { cn } from '@/utils/cn';

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function createNumberedIcon(index, isSelected) {
  const bg = isSelected ? '#C4622D' : '#173F35';
  const size = isSelected ? 32 : 28;
  return L.divIcon({
    className: 'ww-itinerary-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:#F5F2E9;border:2.5px solid #F5F2E9;box-shadow:0 3px 10px rgba(23,63,53,0.35);display:flex;align-items:center;justify-content:center;font-family:Manrope,sans-serif;font-weight:700;font-size:12px;">${index}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -14],
  });
}

/**
 * Interactive Leaflet map for itinerary activities with numbered stop markers.
 * Never fabricates coordinates or route distances; degrades cleanly when coordinates are missing.
 */
export function ItineraryMap({
  activities = [],
  selectedActivityId = null,
  onSelectActivity = null,
  heightClass = 'h-72 sm:h-80',
  className = '',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(new Map());
  const [tileUnavailable, setTileUnavailable] = useState(false);

  const mappable = useMemo(
    () =>
      (activities || [])
        .map((act, idx) => ({ act, stopNumber: idx + 1 }))
        .filter(({ act }) => hasValidCoordinates(act?.coordinates?.lat, act?.coordinates?.lng)),
    [activities]
  );

  const unmapped = useMemo(
    () =>
      (activities || []).filter(
        (act) => !hasValidCoordinates(act?.coordinates?.lat, act?.coordinates?.lng)
      ),
    [activities]
  );

  const missingCount = unmapped.length;

  useEffect(() => {
    if (!containerRef.current || mappable.length === 0) return undefined;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }
    const markers = markersRef.current;
    markers.clear();
    setTileUnavailable(false);

    const first = mappable[0].act;
    const map = L.map(containerRef.current, {
      center: [first.coordinates.lat, first.coordinates.lng],
      zoom: mappable.length === 1 ? 13 : 5,
      scrollWheelZoom: false,
    });

    const detachTiles = attachReliableOsmTiles(L, map, containerRef.current, {
      onTileStateChange: ({ unavailable }) => setTileUnavailable(unavailable),
    });

    const bounds = [];
    for (const { act, stopNumber } of mappable) {
      const isSelected = selectedActivityId && String(act.id) === String(selectedActivityId);
      const marker = L.marker([act.coordinates.lat, act.coordinates.lng], {
        icon: createNumberedIcon(stopNumber, isSelected),
      }).addTo(map);

      marker.bindPopup(
        `<div style="font-family:Manrope,sans-serif;">
          <strong style="color:#173F35;font-size:13px;">#${stopNumber} ${escapeHtml(act.title)}</strong>
          ${act.startTime ? `<div style="color:#5B655E;font-size:11px;margin-top:2px;">${escapeHtml(act.startTime)}${act.endTime ? ` – ${escapeHtml(act.endTime)}` : ''}</div>` : ''}
          ${act.locationName ? `<div style="color:#78827B;font-size:12px;margin-top:2px;">${escapeHtml(act.locationName)}</div>` : ''}
        </div>`
      );

      if (onSelectActivity) {
        marker.on('click', () => onSelectActivity(act));
      }
      markersRef.current.set(String(act.id), { marker, stopNumber, act });
      bounds.push([act.coordinates.lat, act.coordinates.lng]);
    }

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
    }

    mapRef.current = map;

    return () => {
      detachTiles();
      markers.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [mappable, selectedActivityId, onSelectActivity]);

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
          No mappable coordinates for this selection
        </p>
        <p className="text-xs text-ink-secondary mt-1 max-w-sm">
          {unmapped.length > 0
            ? `${unmapped.length} scheduled ${unmapped.length === 1 ? 'activity does' : 'activities do'} not have verified coordinates (${unmapped
                .slice(0, 3)
                .map((a) => a.title)
                .join(', ')}${unmapped.length > 3 ? ', ...' : ''}).`
            : 'Add published destinations or supply coordinates on activities to plot stop markers on the map.'}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-2">
      <div
        className={cn(
          'relative rounded-card-md overflow-hidden border border-surface-border bg-surface-card min-h-[240px]',
          heightClass,
          className
        )}
      >
        <div
          ref={containerRef}
          aria-label="Interactive itinerary map"
          className="w-full h-full min-h-[240px] z-0"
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
            <p className="text-xs text-ink-secondary mt-1 max-w-sm">
              {mappable.length} verified stop{mappable.length === 1 ? '' : 's'} remain saved in your itinerary.
            </p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <span>
          Showing {mappable.length} {mappable.length === 1 ? 'stop' : 'stops'} in itinerary order.
        </span>
        {missingCount > 0 && (
          <span>
            {missingCount} {missingCount === 1 ? 'activity has' : 'activities have'} no coordinates
            and {missingCount === 1 ? 'is' : 'are'} omitted ({unmapped
              .slice(0, 3)
              .map((a) => a.title)
              .join(', ')}
            {unmapped.length > 3 ? ', ...' : ''}).
          </span>
        )}
      </div>
    </div>
  );
}
