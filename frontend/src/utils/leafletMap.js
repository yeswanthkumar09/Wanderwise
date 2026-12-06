export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * Attaches canonical OpenStreetMap tile rendering, container resize invalidation,
 * and tile failure telemetry onto a Leaflet map instance.
 */
export function attachReliableOsmTiles(L, map, containerEl, { onTileStateChange } = {}) {
  let loadedCount = 0;
  let errorCount = 0;

  const emitState = () => {
    if (onTileStateChange) {
      onTileStateChange({
        loadedCount,
        errorCount,
        unavailable: errorCount > 0 && loadedCount === 0,
      });
    }
  };

  const tileLayer = L.tileLayer(OSM_TILE_URL, {
    attribution: OSM_ATTRIBUTION,
    maxZoom: 19,
  });

  tileLayer.on('tileload', () => {
    loadedCount += 1;
    emitState();
  });
  tileLayer.on('tileerror', () => {
    errorCount += 1;
    emitState();
  });
  tileLayer.addTo(map);

  const syncSize = () => {
    if (!map || !containerEl) return;
    if (containerEl.offsetParent !== null) {
      map.invalidateSize({ animate: false });
    }
  };

  const rafId = typeof window !== 'undefined' ? window.requestAnimationFrame(syncSize) : null;
  const timerId = typeof window !== 'undefined' ? window.setTimeout(syncSize, 200) : null;

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined' && containerEl) {
    resizeObserver = new ResizeObserver(() => syncSize());
    resizeObserver.observe(containerEl);
  }

  return () => {
    if (rafId !== null && typeof window !== 'undefined') window.cancelAnimationFrame(rafId);
    if (timerId !== null && typeof window !== 'undefined') window.clearTimeout(timerId);
    if (resizeObserver) resizeObserver.disconnect();
    tileLayer.off();
  };
}
