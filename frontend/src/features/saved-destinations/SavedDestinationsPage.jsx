import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookmarkMinus, Compass } from 'lucide-react';
import { Button, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { DestinationCard } from '@/features/destinations/DestinationCard';
import {
  fetchSavedDestinations,
  removeSavedDestination,
} from './savedDestinations.api';

export function SavedDestinationsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [removingId, setRemovingId] = useState(null);

  const loadSaved = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchSavedDestinations({ limit: 50 });
      setItems(res.data?.items || []);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load saved destinations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSaved();
  }, [loadSaved]);

  const handleRemove = async (destinationId) => {
    setRemovingId(destinationId);
    setErrorMsg('');
    try {
      await removeSavedDestination(destinationId);
      setItems((prev) =>
        prev.filter((entry) => entry.destination.id !== destinationId)
      );
    } catch (error) {
      setErrorMsg(error.message || 'Unable to remove saved destination.');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Customer Collection
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            Saved Destinations
          </h2>
        </div>
        <Link to="/customer/discover">
          <Button variant="secondary" leftIcon={<Compass className="h-4 w-4" />}>
            Browse Destinations
          </Button>
        </Link>
      </div>

      {errorMsg && (
        <ErrorState
          title="Saved destinations error"
          description={errorMsg}
          onRetry={loadSaved}
        />
      )}

      {loading ? (
        <LoadingState count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No saved destinations yet"
          description="Bookmark destinations while exploring Discover to compare seasons, travel essentials, and locations here."
          action={
            <Link to="/customer/discover">
              <Button variant="primary">Explore Destinations</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((entry) => (
            <DestinationCard
              key={entry.savedId}
              destination={entry.destination}
              detailBasePath="/customer/discover"
              actionSlot={
                <Button
                  variant="ghost"
                  className="h-9 px-2.5 text-xs text-semantic-error"
                  loading={removingId === entry.destination.id}
                  onClick={() => handleRemove(entry.destination.id)}
                  leftIcon={<BookmarkMinus className="h-3.5 w-3.5" />}
                >
                  Remove
                </Button>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
