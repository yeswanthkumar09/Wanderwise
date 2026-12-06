import { useEffect, useState } from 'react';
import { Button, Input, Modal } from '@/components/ui';
import { DESTINATION_CATEGORIES } from '@/features/destinations/destinations.api';
import {
  TRAVEL_STYLE_OPTIONS,
  fetchMyTravelPreferences,
  updateMyTravelPreferences,
} from './recommendations.api';

export function TravelPreferencesModal({ open, onClose, onSaved }) {
  const [selectedCats, setSelectedCats] = useState([]);
  const [selectedStyles, setSelectedStyles] = useState([]);
  const [maxBudget, setMaxBudget] = useState('');
  const [minDays, setMinDays] = useState('');
  const [maxDays, setMaxDays] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    fetchMyTravelPreferences()
      .then((res) => {
        const p = res.data?.preferences || {};
        setSelectedCats(p.preferredCategories || []);
        setSelectedStyles(p.preferredTravelStyles || []);
        setMaxBudget(
          p.preferredBudget?.maxPerDay !== null && p.preferredBudget?.maxPerDay !== undefined
            ? String(p.preferredBudget.maxPerDay)
            : ''
        );
        setMinDays(p.preferredDurationDays?.min ? String(p.preferredDurationDays.min) : '');
        setMaxDays(p.preferredDurationDays?.max ? String(p.preferredDurationDays.max) : '');
      })
      .catch(() => {
        // Non-blocking
      });
  }, [open]);

  const toggleItem = (setter, value) => {
    setter((prev) => (prev.includes(value) ? prev.filter((x) => x !== value) : [...prev, value]));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    try {
      await updateMyTravelPreferences({
        preferredCategories: selectedCats,
        preferredTravelStyles: selectedStyles,
        preferredBudget: {
          maxPerDay: maxBudget ? Number(maxBudget) : null,
          currency: 'USD',
        },
        preferredDurationDays: {
          min: minDays ? Number(minDays) : null,
          max: maxDays ? Number(maxDays) : null,
        },
      });
      onSaved?.();
      onClose?.();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to save travel preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Your Travel Preferences" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="space-y-2">
          <p className="text-xs font-semibold text-ink-primary">Preferred Destination Categories</p>
          <div className="flex flex-wrap gap-1.5">
            {DESTINATION_CATEGORIES.map((cat) => {
              const active = selectedCats.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleItem(setSelectedCats, cat)}
                  className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-action-primary text-ink-inverse border-action-primary'
                      : 'bg-surface-soft text-ink-secondary border-border-subtle'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-ink-primary">Preferred Travel Styles</p>
          <div className="flex flex-wrap gap-1.5">
            {TRAVEL_STYLE_OPTIONS.map((st) => {
              const active = selectedStyles.includes(st);
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => toggleItem(setSelectedStyles, st)}
                  className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-action-primary text-ink-inverse border-action-primary'
                      : 'bg-surface-soft text-ink-secondary border-border-subtle'
                  }`}
                >
                  {st.replace(/_/g, ' ')}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Max Daily Budget (USD)"
            type="number"
            min="0"
            value={maxBudget}
            onChange={(e) => setMaxBudget(e.target.value)}
          />
          <Input
            label="Min Duration (Days)"
            type="number"
            min="1"
            max="90"
            value={minDays}
            onChange={(e) => setMinDays(e.target.value)}
          />
          <Input
            label="Max Duration (Days)"
            type="number"
            min="1"
            max="90"
            value={maxDays}
            onChange={(e) => setMaxDays(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Preferences'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
