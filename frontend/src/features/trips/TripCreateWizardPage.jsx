import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Save, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Select,
  Textarea,
} from '@/components/ui';
import { fetchPublicDestinations } from '@/features/destinations/destinations.api';
import {
  BUDGET_ALLOCATION_OPTIONS,
  SUPPORTED_CURRENCIES,
  TRAVEL_PACES,
  TRAVEL_STYLE_OPTIONS,
  TRIP_VISIBILITY_OPTIONS,
  createTrip,
} from './trips.api';

const STEPS = [
  { id: 1, title: 'Basic Info' },
  { id: 2, title: 'Travel Dates' },
  { id: 3, title: 'Travelers' },
  { id: 4, title: 'Budget' },
  { id: 5, title: 'Review & Create' },
];

export function TripCreateWizardPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [destinations, setDestinations] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [originLabel, setOriginLabel] = useState('');
  const [selectedDestinationIds, setSelectedDestinationIds] = useState([]);
  const [visibility, setVisibility] = useState('PRIVATE');

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [travelerCount, setTravelerCount] = useState('2');
  const [pace, setPace] = useState('BALANCED');
  const [styles, setStyles] = useState([]);
  const [accessibilityNotes, setAccessibilityNotes] = useState('');

  const [estimatedTotal, setEstimatedTotal] = useState('1500');
  const [currency, setCurrency] = useState('USD');
  const [allocationPreferences, setAllocationPreferences] = useState([]);

  useEffect(() => {
    let active = true;
    fetchPublicDestinations({ limit: 50 })
      .then((res) => {
        if (active) {
          setDestinations(res.data?.items || []);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const tripDurationDays = useMemo(() => {
    if (!startDate || !endDate) return 0;
    const s = new Date(`${startDate}T00:00:00Z`);
    const e = new Date(`${endDate}T00:00:00Z`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return -1;
    return Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  }, [startDate, endDate]);

  const toggleItem = (list, setList, value) => {
    setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  };

  const validateCurrentStep = () => {
    setErrorMsg('');
    if (step === 1 && title.trim().length < 2) {
      setErrorMsg('Please enter a trip title (at least 2 characters).');
      return false;
    }
    if (step === 2) {
      if (!startDate || !endDate) {
        setErrorMsg('Please choose both start and return dates, or save as a draft.');
        return false;
      }
      if (tripDurationDays <= 0) {
        setErrorMsg('Return date cannot precede departure date.');
        return false;
      }
    }
    if (step === 3) {
      const count = Number(travelerCount);
      if (!Number.isInteger(count) || count < 1 || count > 50) {
        setErrorMsg('Traveler count must be between 1 and 50.');
        return false;
      }
    }
    if (step === 4) {
      const amt = Number(estimatedTotal);
      if (Number.isNaN(amt) || amt < 0) {
        setErrorMsg('Estimated budget must be zero or positive.');
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => Math.min(5, s + 1));
  };

  const handleSubmit = async (asDraft = false) => {
    setErrorMsg('');
    if (title.trim().length < 2) {
      setErrorMsg('Please enter a trip title (at least 2 characters).');
      setStep(1);
      return;
    }
    if (!asDraft && (!startDate || !endDate || tripDurationDays <= 0)) {
      setErrorMsg('Valid departure and return dates are required to create a trip.');
      setStep(2);
      return;
    }
    if (startDate && endDate && tripDurationDays <= 0) {
      setErrorMsg('Return date cannot precede departure date.');
      setStep(2);
      return;
    }

    setSubmitting(true);
    try {
      const res = await createTrip({
        title: title.trim(),
        description: description.trim(),
        destinationIds: selectedDestinationIds,
        originLocation: { label: originLabel.trim() },
        startDate: startDate || null,
        endDate: endDate || null,
        travelerCount: Number(travelerCount) || 1,
        visibility,
        status: asDraft ? 'DRAFT' : 'PLANNING',
        budget: {
          estimatedTotal: Number(estimatedTotal) || 0,
          currency,
          allocationPreferences,
        },
        travelPreferences: {
          styles,
          pace,
          accessibilityNotes: accessibilityNotes.trim(),
        },
      });
      const createdId = res.data?.trip?.id;
      navigate(createdId ? `/customer/trips/${createdId}` : '/customer/trips');
    } catch (error) {
      setErrorMsg(error.message || 'Unable to create trip.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedDestinations = destinations.filter((d) =>
    selectedDestinationIds.includes(d.id)
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/customer/trips"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-action-primary hover:underline mb-2"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to My Trips</span>
          </Link>
          <h1 className="font-editorial text-3xl text-ink-primary">Plan a New Trip</h1>
        </div>
        <Button
          variant="secondary"
          leftIcon={<Save className="h-4 w-4" />}
          disabled={submitting}
          onClick={() => handleSubmit(true)}
        >
          Save as Draft
        </Button>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-5 gap-2">
        {STEPS.map((item) => {
          const active = item.id === step;
          const completed = item.id < step;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id <= step) setStep(item.id);
              }}
              className={`rounded-xl border px-3 py-2 text-left transition ${
                active
                  ? 'border-action-primary bg-action-primary/10 text-ink-primary'
                  : completed
                    ? 'border-emerald-500/40 bg-emerald-500/5 text-ink-primary'
                    : 'border-border-subtle bg-surface-soft text-ink-muted'
              }`}
            >
              <span className="block text-[11px] font-semibold">Step {item.id}</span>
              <span className="block text-xs font-medium truncate">{item.title}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        >
          {errorMsg}
        </div>
      )}

      <Card radius="md">
        <CardHeader title={`Step ${step}: ${STEPS[step - 1].title}`} />
        <CardBody className="space-y-5">
          {step === 1 && (
            <>
              <Input
                label="Trip Name"
                placeholder="e.g. Autumn in Kyoto & Osaka"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <Textarea
                label="Short Description"
                placeholder="What are you hoping to experience on this trip?"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Starting Location"
                  placeholder="e.g. San Francisco, USA"
                  value={originLabel}
                  onChange={(e) => setOriginLabel(e.target.value)}
                />
                <Select
                  label="Trip Visibility"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                >
                  {TRIP_VISIBILITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink-primary">
                  Published Destinations (optional, select one or more)
                </label>
                {destinations.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No published destinations loaded yet — you can add destinations later from Discover.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {destinations.map((dest) => {
                      const selected = selectedDestinationIds.includes(dest.id);
                      return (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() =>
                            toggleItem(selectedDestinationIds, setSelectedDestinationIds, dest.id)
                          }
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            selected
                              ? 'border-action-primary bg-action-primary text-white'
                              : 'border-border-subtle bg-surface-soft text-ink-secondary hover:text-ink-primary'
                          }`}
                        >
                          {dest.name} ({dest.country})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Departure Date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
                <Input
                  label="Return Date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
              {startDate && endDate && (
                <div className="rounded-xl border border-border-subtle bg-surface-soft p-4">
                  {tripDurationDays > 0 ? (
                    <p className="text-sm text-ink-primary font-medium">
                      Calculated Trip Duration:{' '}
                      <span className="font-semibold text-action-primary">
                        {tripDurationDays} {tripDurationDays === 1 ? 'day' : 'days'}
                      </span>{' '}
                      (Itinerary days will be generated automatically.)
                    </p>
                  ) : (
                    <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">
                      Return date cannot precede departure date.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Number of Travelers"
                  type="number"
                  min={1}
                  max={50}
                  value={travelerCount}
                  onChange={(e) => setTravelerCount(e.target.value)}
                />
                <Select label="Travel Pace" value={pace} onChange={(e) => setPace(e.target.value)}>
                  {TRAVEL_PACES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink-primary">
                  Travel Preferences
                </label>
                <div className="flex flex-wrap gap-2">
                  {TRAVEL_STYLE_OPTIONS.map((style) => {
                    const active = styles.includes(style);
                    return (
                      <button
                        key={style}
                        type="button"
                        onClick={() => toggleItem(styles, setStyles, style)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'border-action-primary bg-action-primary text-white'
                            : 'border-border-subtle bg-surface-soft text-ink-secondary'
                        }`}
                      >
                        {style}
                      </button>
                    );
                  })}
                </div>
              </div>
              <Textarea
                label="Accessibility Requirements (Optional)"
                placeholder="Any mobility, dietary, or sensory considerations..."
                rows={3}
                value={accessibilityNotes}
                onChange={(e) => setAccessibilityNotes(e.target.value)}
              />
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Estimated Total Budget"
                  type="number"
                  min={0}
                  step="1"
                  value={estimatedTotal}
                  onChange={(e) => setEstimatedTotal(e.target.value)}
                />
                <Select
                  label="Currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  {SUPPORTED_CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink-primary">
                  Budget Allocation Preferences (Optional)
                </label>
                <div className="flex flex-wrap gap-2">
                  {BUDGET_ALLOCATION_OPTIONS.map((opt) => {
                    const active = allocationPreferences.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          toggleItem(allocationPreferences, setAllocationPreferences, opt)
                        }
                        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'border-action-primary bg-action-primary text-white'
                            : 'border-border-subtle bg-surface-soft text-ink-secondary'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
              <p className="text-xs text-ink-muted">
                Note: Budget figures are planning estimates only — no payment processing or expense
                settlement occurs in this phase.
              </p>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border-subtle bg-surface-soft p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-editorial text-xl text-ink-primary">{title || 'Untitled Trip'}</h3>
                  <Badge tone="info">{visibility.replace('_', ' ')}</Badge>
                </div>
                {description && <p className="text-sm text-ink-secondary">{description}</p>}
                <dl className="grid gap-3 sm:grid-cols-2 text-sm pt-2 border-t border-border-subtle">
                  <div>
                    <dt className="text-xs text-ink-muted">Origin</dt>
                    <dd className="font-medium text-ink-primary">{originLabel || 'Not specified'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">Destinations</dt>
                    <dd className="font-medium text-ink-primary">
                      {selectedDestinations.length > 0
                        ? selectedDestinations.map((d) => d.name).join(', ')
                        : 'Flexible'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">Travel Dates</dt>
                    <dd className="font-medium text-ink-primary">
                      {startDate && endDate
                        ? `${startDate} to ${endDate} (${tripDurationDays} days)`
                        : 'Not set'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">Travelers & Pace</dt>
                    <dd className="font-medium text-ink-primary">
                      {travelerCount} traveler(s) • {pace}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">Estimated Budget</dt>
                    <dd className="font-medium text-ink-primary">
                      {currency} {Number(estimatedTotal || 0).toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-muted">Styles</dt>
                    <dd className="font-medium text-ink-primary">
                      {styles.length > 0 ? styles.join(', ') : 'None selected'}
                    </dd>
                  </div>
                </dl>
              </div>
              <div className="flex flex-wrap gap-2">
                {STEPS.slice(0, 4).map((s) => (
                  <Button
                    key={s.id}
                    size="sm"
                    variant="secondary"
                    onClick={() => setStep(s.id)}
                  >
                    Edit {s.title}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between pt-4 border-t border-border-subtle">
            <Button
              variant="secondary"
              disabled={step === 1 || submitting}
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
            >
              Back
            </Button>

            {step < 5 ? (
              <Button
                variant="primary"
                rightIcon={<ArrowRight className="h-4 w-4" />}
                onClick={handleNext}
              >
                Continue
              </Button>
            ) : (
              <Button
                variant="primary"
                leftIcon={submitting ? <Sparkles className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                disabled={submitting}
                onClick={() => handleSubmit(false)}
              >
                {submitting ? 'Creating Trip...' : 'Create Trip'}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
