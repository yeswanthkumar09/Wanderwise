import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { Card } from '@/components/ui';
import { hasValidCoordinates } from '@/utils/coordinates';
import { attachReliableOsmTiles } from '@/utils/leafletMap';

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function createStopIcon(num) {
  return L.divIcon({
    className: 'ww-route-pin',
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#173F35;color:#F5F2E9;border:2px solid #F5F2E9;display:flex;align-items:center;justify-content:center;font-family:Manrope,sans-serif;font-weight:700;font-size:12px;">${num}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export function RouteMap({ stops = [], geometry = null, heightClass = 'h-72' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const [tileUnavailable, setTileUnavailable] = useState(false);

  const validStops = (stops || []).filter((s) => hasValidCoordinates(s?.lat, s?.lng));

  useEffect(() => {
    if (!containerRef.current || validStops.length === 0) return undefined;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    setTileUnavailable(false);
    const first = validStops[0];
    const map = L.map(containerRef.current, {
      center: [first.lat, first.lng],
      zoom: validStops.length === 1 ? 12 : 6,
      scrollWheelZoom: false,
    });

    const detachTiles = attachReliableOsmTiles(L, map, containerRef.current, {
      onTileStateChange: ({ unavailable }) => setTileUnavailable(unavailable),
    });

    const bounds = [];
    validStops.forEach((stop, idx) => {
      const marker = L.marker([stop.lat, stop.lng], { icon: createStopIcon(idx + 1) }).addTo(map);
      marker.bindPopup(`<strong>#${idx + 1} ${escapeHtml(stop.label || 'Stop')}</strong>`);
      bounds.push([stop.lat, stop.lng]);
    });

    if (geometry?.type === 'LineString' && Array.isArray(geometry.coordinates)) {
      const latLngs = geometry.coordinates.map(([lng, lat]) => [lat, lng]);
      L.polyline(latLngs, { color: '#C4622D', weight: 4, opacity: 0.85 }).addTo(map);
    }

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 13 });
    }

    mapRef.current = map;
    return () => {
      detachTiles();
      map.remove();
      mapRef.current = null;
    };
  }, [validStops, geometry]);

  if (validStops.length === 0) {
    return (
      <Card radius="md" className={`flex flex-col items-center justify-center p-6 border-dashed ${heightClass}`}>
        <MapPin className="h-6 w-6 text-ink-muted mb-2" />
        <p className="text-sm font-semibold text-ink-primary">No route coordinates available</p>
        <p className="text-xs text-ink-secondary mt-1">
          Add at least two stops with valid coordinates to preview a route on the map.
        </p>
      </Card>
    );
  }

  return (
    <div className={`relative rounded-card-md overflow-hidden border border-surface-border min-h-[260px] ${heightClass}`}>
      <div ref={containerRef} aria-label="Interactive route map" className="w-full h-full min-h-[260px] z-0" />
      {tileUnavailable && (
        <div
          role="status"
          className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-surface-card/95 p-5 text-center"
        >
          <MapPin className="h-5 w-5 text-action-primary mb-2" aria-hidden="true" />
          <p className="text-sm font-semibold text-ink-primary">Map tiles temporarily unavailable</p>
          <p className="text-xs text-ink-secondary mt-1 max-w-sm">
            {validStops.length} route stop{validStops.length === 1 ? '' : 's'} remain saved in sequence.
          </p>
        </div>
      )}
    </div>
  );
}
