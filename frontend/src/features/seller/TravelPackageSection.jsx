import { ArrowDown, ArrowUp, Calendar, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Input, MediaGalleryManager, Select, Textarea } from '@/components/ui';

export const DEFAULT_PACKAGE_DETAILS = {
  packageType: 'FIXED_DEPARTURE',
  durationDays: 3,
  durationNights: 2,
  travelStyle: 'HERITAGE',
  activityCategories: [],
  itinerary: [
    {
      dayNumber: 1,
      title: 'Arrival & Orientation',
      description: '',
      activities: ['Check-in and welcome briefing'],
      suggestedDuration: 'Half day',
      location: '',
      providerNotes: '',
    },
  ],
  departureSchedules: [
    {
      scheduleId: '',
      startDate: '',
      endDate: '',
      capacity: 12,
      minGroupSize: 2,
      notes: '',
    },
  ],
  flexibleDatePolicy: {
    minAdvanceDays: 3,
    notes: '',
  },
  accommodationDetails: '',
  transportationDetails: '',
  accommodationImages: [],
  activityImages: [],
};

export function TravelPackageSection({ value, onChange, onUploadImage }) {
  const pkg = value || DEFAULT_PACKAGE_DETAILS;
  const update = (patch) => onChange({ ...pkg, ...patch });

  const updateDay = (idx, patch) => {
    const next = pkg.itinerary.map((d, i) => (i === idx ? { ...d, ...patch } : d));
    update({ itinerary: next });
  };

  const addDay = () => {
    const nextNum = pkg.itinerary.length + 1;
    update({
      itinerary: [
        ...pkg.itinerary,
        {
          dayNumber: nextNum,
          title: `Day ${nextNum} Plan`,
          description: '',
          activities: [],
          suggestedDuration: '',
          location: '',
          providerNotes: '',
        },
      ],
    });
  };

  const removeDay = (idx) => {
    const next = pkg.itinerary
      .filter((_, i) => i !== idx)
      .map((d, i) => ({ ...d, dayNumber: i + 1 }));
    update({ itinerary: next });
  };

  const moveDay = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= pkg.itinerary.length) return;
    const copy = [...pkg.itinerary];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    update({ itinerary: copy.map((d, i) => ({ ...d, dayNumber: i + 1 })) });
  };

  const addActivityToDay = (dayIdx) => {
    const day = pkg.itinerary[dayIdx];
    updateDay(dayIdx, { activities: [...(day.activities || []), ''] });
  };

  const updateActivityInDay = (dayIdx, actIdx, text) => {
    const day = pkg.itinerary[dayIdx];
    const nextActs = (day.activities || []).map((a, i) => (i === actIdx ? text : a));
    updateDay(dayIdx, { activities: nextActs });
  };

  const removeActivityFromDay = (dayIdx, actIdx) => {
    const day = pkg.itinerary[dayIdx];
    updateDay(dayIdx, { activities: (day.activities || []).filter((_, i) => i !== actIdx) });
  };

  const addSchedule = () => {
    update({
      departureSchedules: [
        ...(pkg.departureSchedules || []),
        { startDate: '', endDate: '', capacity: 12, minGroupSize: 2, notes: '' },
      ],
    });
  };

  const updateSchedule = (idx, patch) => {
    const next = (pkg.departureSchedules || []).map((s, i) => (i === idx ? { ...s, ...patch } : s));
    update({ departureSchedules: next });
  };

  const removeSchedule = (idx) => {
    update({
      departureSchedules: (pkg.departureSchedules || []).filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="space-y-6 rounded-card-md border border-action-primary/25 bg-surface-soft/50 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-editorial text-xl text-ink-primary">Travel Package Configuration</h3>
          <p className="text-xs text-ink-secondary">
            Configure fixed-departure or flexible-date schedules, day-wise itinerary, and logistics.
          </p>
        </div>
        <Badge tone="sage">
          {pkg.packageType === 'FIXED_DEPARTURE' ? 'Fixed Departure' : 'Flexible Dates'}
        </Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Select
          label="Package Type"
          value={pkg.packageType}
          onChange={(e) => update({ packageType: e.target.value })}
        >
          <option value="FIXED_DEPARTURE">Fixed Departure</option>
          <option value="FLEXIBLE">Flexible Dates</option>
        </Select>
        <Input
          label="Duration (Days)"
          type="number"
          min={1}
          max={90}
          value={String(pkg.durationDays)}
          onChange={(e) => update({ durationDays: Number(e.target.value || 1) })}
        />
        <Input
          label="Duration (Nights)"
          type="number"
          min={0}
          max={90}
          value={String(pkg.durationNights)}
          onChange={(e) => update({ durationNights: Number(e.target.value || 0) })}
        />
        <Input
          label="Travel Style"
          value={pkg.travelStyle || ''}
          onChange={(e) => update({ travelStyle: e.target.value })}
          placeholder="e.g. HERITAGE, ALPINE"
        />
      </div>

      {/* Departure Schedule OR Flexible Policy */}
      {pkg.packageType === 'FIXED_DEPARTURE' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-ink-primary flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-action-primary" />
              Departure Schedules
            </h4>
            <Button type="button" size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={addSchedule}>
              Add Departure
            </Button>
          </div>
          {(pkg.departureSchedules || []).map((sched, idx) => (
            <div
              key={idx}
              className="grid gap-3 sm:grid-cols-5 items-end rounded-control border border-surface-border bg-surface-card p-3"
            >
              <Input
                label="Start Date"
                type="date"
                value={sched.startDate ? String(sched.startDate).slice(0, 10) : ''}
                onChange={(e) => updateSchedule(idx, { startDate: e.target.value })}
              />
              <Input
                label="End Date"
                type="date"
                value={sched.endDate ? String(sched.endDate).slice(0, 10) : ''}
                onChange={(e) => updateSchedule(idx, { endDate: e.target.value })}
              />
              <Input
                label="Declared Capacity"
                type="number"
                min={1}
                value={String(sched.capacity ?? 12)}
                onChange={(e) => updateSchedule(idx, { capacity: Number(e.target.value || 1) })}
              />
              <Input
                label="Min Group Size"
                type="number"
                min={1}
                value={String(sched.minGroupSize ?? 1)}
                onChange={(e) => updateSchedule(idx, { minGroupSize: Number(e.target.value || 1) })}
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                disabled={(pkg.departureSchedules || []).length <= 1}
                onClick={() => removeSchedule(idx)}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 rounded-control border border-surface-border bg-surface-card p-4">
          <Input
            label="Minimum Advance Notice (Days)"
            type="number"
            min={0}
            max={365}
            value={String(pkg.flexibleDatePolicy?.minAdvanceDays ?? 2)}
            onChange={(e) =>
              update({
                flexibleDatePolicy: {
                  ...(pkg.flexibleDatePolicy || {}),
                  minAdvanceDays: Number(e.target.value || 0),
                },
              })
            }
          />
          <Input
            label="Flexible Date Policy Notes"
            value={pkg.flexibleDatePolicy?.notes || ''}
            onChange={(e) =>
              update({
                flexibleDatePolicy: {
                  ...(pkg.flexibleDatePolicy || {}),
                  notes: e.target.value,
                },
              })
            }
            placeholder="e.g. Subject to seasonal trail conditions"
          />
        </div>
      )}

      {/* Day-wise Package Itinerary Builder */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-ink-primary">Day-Wise Package Itinerary</h4>
          <Button type="button" size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={addDay}>
            Add Day
          </Button>
        </div>

        {(pkg.itinerary || []).map((day, dIdx) => (
          <div
            key={dIdx}
            className="rounded-control border border-surface-border bg-surface-card p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.06em] text-action-primary">
                Day {day.dayNumber}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="soft"
                  aria-label={`Move day ${day.dayNumber} up`}
                  disabled={dIdx === 0}
                  onClick={() => moveDay(dIdx, -1)}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="soft"
                  aria-label={`Move day ${day.dayNumber} down`}
                  disabled={dIdx === pkg.itinerary.length - 1}
                  onClick={() => moveDay(dIdx, 1)}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={pkg.itinerary.length <= 1}
                  onClick={() => removeDay(dIdx)}
                >
                  Remove Day
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Day Title"
                value={day.title}
                onChange={(e) => updateDay(dIdx, { title: e.target.value })}
                placeholder="e.g. Arrival & Heritage Walk"
              />
              <Input
                label="Location (optional)"
                value={day.location || ''}
                onChange={(e) => updateDay(dIdx, { location: e.target.value })}
                placeholder="e.g. Jaipur Walled City"
              />
              <Input
                label="Suggested Duration"
                value={day.suggestedDuration || ''}
                onChange={(e) => updateDay(dIdx, { suggestedDuration: e.target.value })}
                placeholder="e.g. Full day"
              />
            </div>

            <Textarea
              label="Day Description"
              rows={2}
              value={day.description || ''}
              onChange={(e) => updateDay(dIdx, { description: e.target.value })}
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-secondary">Custom Package Activities</span>
                <Button
                  type="button"
                  size="sm"
                  variant="soft"
                  leftIcon={<Plus className="h-3 w-3" />}
                  onClick={() => addActivityToDay(dIdx)}
                >
                  Add Activity
                </Button>
              </div>
              {(day.activities || []).map((act, aIdx) => (
                <div key={aIdx} className="flex items-center gap-2">
                  <div className="flex-1">
                    <Input
                      aria-label={`Day ${day.dayNumber} activity ${aIdx + 1}`}
                      value={act}
                      onChange={(e) => updateActivityInDay(dIdx, aIdx, e.target.value)}
                      placeholder="Activity description"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => removeActivityFromDay(dIdx, aIdx)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>

            {onUploadImage && (
              <div className="pt-2 border-t border-surface-border">
                <MediaGalleryManager
                  label={`Day ${day.dayNumber} Photographs (optional, max 6)`}
                  items={day.images || []}
                  onChange={(images) => updateDay(dIdx, { images })}
                  onUploadFile={onUploadImage}
                  maxItems={6}
                  helperText="Real photos for this itinerary day's route, stops, or scenery."
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Accommodation & Transportation */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Textarea
          label="Accommodation Details"
          rows={3}
          value={pkg.accommodationDetails || ''}
          onChange={(e) => update({ accommodationDetails: e.target.value })}
          placeholder="Describe included stays (e.g. 2 nights twin-sharing heritage guesthouse)."
        />
        <Textarea
          label="Transportation Details"
          rows={3}
          value={pkg.transportationDetails || ''}
          onChange={(e) => update({ transportationDetails: e.target.value })}
          placeholder="Describe local transfers and vehicle type."
        />
      </div>

      {onUploadImage && (
        <div className="grid gap-6 sm:grid-cols-2 pt-3 border-t border-surface-border">
          <MediaGalleryManager
            label="Accommodation Photos (actual property only)"
            items={pkg.accommodationImages || []}
            onChange={(accommodationImages) => update({ accommodationImages })}
            onUploadFile={onUploadImage}
            maxItems={6}
            helperText="Upload genuine photos of the included stays (never generated visuals)."
          />
          <MediaGalleryManager
            label="Activity Photos (max 6)"
            items={pkg.activityImages || []}
            onChange={(activityImages) => update({ activityImages })}
            onUploadFile={onUploadImage}
            maxItems={6}
            helperText="Upload real activity or excursion photographs."
          />
        </div>
      )}
    </div>
  );
}
