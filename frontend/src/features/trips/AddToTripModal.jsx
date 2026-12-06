import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Modal, Select } from '@/components/ui';
import { addItineraryActivity, fetchMyTrips, fetchTripItinerary } from './trips.api';

export function AddToTripModal({ open, onClose, sourceType, item }) {
  const [trips, setTrips] = useState([]);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [days, setDays] = useState([]);
  const [selectedDayId, setSelectedDayId] = useState('');
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!open) return;
    setFeedback({ type: '', text: '' });
    setLoadingTrips(true);
    fetchMyTrips({ limit: 30 })
      .then((res) => {
        const editable = (res.data?.items || []).filter(
          (t) => (t.myRole === 'OWNER' || t.myRole === 'EDITOR') && t.status !== 'ARCHIVED'
        );
        setTrips(editable);
        if (editable.length > 0) {
          setSelectedTripId(editable[0].id);
        } else {
          setSelectedTripId('');
        }
      })
      .catch((err) => {
        setFeedback({ type: 'error', text: err.message || 'Unable to load your trips.' });
      })
      .finally(() => setLoadingTrips(false));
  }, [open]);

  useEffect(() => {
    if (!open || !selectedTripId) {
      setDays([]);
      setSelectedDayId('');
      return;
    }
    fetchTripItinerary(selectedTripId)
      .then((res) => {
        const dayList = res.data?.days || [];
        setDays(dayList);
        setSelectedDayId(dayList[0]?.id || '');
      })
      .catch(() => {
        setDays([]);
        setSelectedDayId('');
      });
  }, [open, selectedTripId]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!selectedTripId || !selectedDayId || !item) return;
    setSubmitting(true);
    setFeedback({ type: '', text: '' });

    try {
      const payload =
        sourceType === 'DESTINATION'
          ? {
              dayId: selectedDayId,
              title: item.name,
              activityType: 'DESTINATION',
              destinationId: item.id,
              locationName: [item.cityLocality, item.country].filter(Boolean).join(', '),
            }
          : {
              dayId: selectedDayId,
              title: item.title,
              activityType:
                item.category === 'ACCOMMODATION'
                  ? 'ACCOMMODATION'
                  : item.category === 'TRANSPORTATION_SERVICES'
                    ? 'TRANSPORTATION'
                    : item.category === 'GUIDED_TOURS'
                      ? 'GUIDED_TOUR'
                      : 'LOCAL_EXPERIENCE',
              listingId: item.id,
              estimatedCost: item.pricing?.amount ?? 0,
              currency: item.pricing?.currency || 'USD',
            };

      await addItineraryActivity(selectedTripId, payload);
      setFeedback({
        type: 'success',
        text:
          sourceType === 'LISTING'
            ? 'Added to trip itinerary for planning (not a confirmed booking).'
            : 'Destination added to your trip itinerary.',
      });
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Unable to add to trip.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={sourceType === 'DESTINATION' ? 'Add Destination to Trip' : 'Add Service to Trip Itinerary'}
    >
      {loadingTrips ? (
        <p className="text-sm text-ink-secondary">Loading your trips...</p>
      ) : trips.length === 0 ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-secondary">
            You do not have any active trips with edit permissions yet. Create a trip first to add
            items to your itinerary.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Link to="/customer/trips/new" onClick={onClose}>
              <Button variant="primary">Create a Trip</Button>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleAdd} className="space-y-4">
          <Select
            label="Select Trip"
            value={selectedTripId}
            onChange={(e) => setSelectedTripId(e.target.value)}
          >
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.tripCode})
              </option>
            ))}
          </Select>

          {days.length === 0 ? (
            <p className="text-xs text-amber-600">
              This trip has no itinerary days yet (set dates on the trip first).
            </p>
          ) : (
            <Select
              label="Select Itinerary Day"
              value={selectedDayId}
              onChange={(e) => setSelectedDayId(e.target.value)}
            >
              {days.map((d) => (
                <option key={d.id} value={d.id}>
                  Day {d.dayNumber} ({new Date(d.date).toLocaleDateString(undefined, { timeZone: 'UTC' })})
                </option>
              ))}
            </Select>
          )}

          {feedback.text && (
            <div
              className={`rounded-lg px-3 py-2 text-xs ${
                feedback.type === 'error'
                  ? 'bg-rose-500/10 text-rose-600'
                  : 'bg-emerald-500/10 text-emerald-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={submitting || !selectedDayId}
            >
              {submitting ? 'Adding...' : 'Add to Itinerary'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
