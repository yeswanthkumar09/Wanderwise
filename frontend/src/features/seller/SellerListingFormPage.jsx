import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  Input,
  LoadingState,
  MediaGalleryManager,
  Select,
  Textarea,
} from '@/components/ui';
import { fetchPublicDestinations } from '@/features/destinations/destinations.api';
import {
  CATEGORY_LABELS,
  LISTING_CATEGORIES,
  PRICING_TYPES,
  PRICING_UNITS,
} from '@/features/marketplace/marketplace.api';
import {
  createSellerListing,
  fetchSellerListingById,
  submitSellerListing,
  updateSellerListing,
  uploadSellerListingImage,
} from './seller.api';
import { DEFAULT_PACKAGE_DETAILS, TravelPackageSection } from './TravelPackageSection';

export function SellerListingFormPage({ mode = 'create' }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = mode === 'edit' && Boolean(id);

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [destinations, setDestinations] = useState([]);
  const [existingStatus, setExistingStatus] = useState('DRAFT');
  const [reviewHistory, setReviewHistory] = useState([]);

  const [form, setForm] = useState({
    title: '',
    slug: '',
    shortDescription: '',
    detailedDescription: '',
    category: 'GUIDED_TOURS',
    subcategory: '',
    country: '',
    state: '',
    city: '',
    meetingPoint: '',
    destinationId: '',
    durationValue: '',
    durationUnit: 'HOURS',
    minCapacity: '1',
    maxCapacity: '',
    includedText: '',
    excludedText: '',
    requirementsText: '',
    importantInformation: '',
    cancellationInformation: '',
    priceAmount: '',
    currency: 'USD',
    pricingUnit: 'PER_PERSON',
    pricingType: 'ESTIMATED',
    pricingDescription: '',
    coverImage: null,
    gallery: [],
    packageDetails: DEFAULT_PACKAGE_DETAILS,
  });

  useEffect(() => {
    fetchPublicDestinations({ limit: 50 })
      .then((res) => setDestinations(res.data?.items || []))
      .catch(() => setDestinations([]));
  }, []);

  useEffect(() => {
    if (!isEdit) return undefined;
    let cancelled = false;
    setLoading(true);
    fetchSellerListingById(id)
      .then((res) => {
        if (cancelled) return;
        const l = res.data?.listing || res.data;
        setExistingStatus(l.status);
        setReviewHistory(l.reviewHistory || []);
        setForm({
          title: l.title || '',
          slug: l.slug || '',
          shortDescription: l.shortDescription || '',
          detailedDescription: l.detailedDescription || '',
          category: l.category || 'GUIDED_TOURS',
          subcategory: l.subcategory || '',
          country: l.serviceLocation?.country || '',
          state: l.serviceLocation?.state || '',
          city: l.serviceLocation?.city || '',
          meetingPoint: l.serviceLocation?.meetingPoint || '',
          destinationId: l.destinationId || '',
          durationValue: l.serviceDuration?.value ? String(l.serviceDuration.value) : '',
          durationUnit: l.serviceDuration?.unit || 'HOURS',
          minCapacity: l.groupCapacity?.min ? String(l.groupCapacity.min) : '1',
          maxCapacity: l.groupCapacity?.max ? String(l.groupCapacity.max) : '',
          includedText: (l.includedServices || []).join('\n'),
          excludedText: (l.excludedServices || []).join('\n'),
          requirementsText: (l.requirements || []).join('\n'),
          importantInformation: l.importantInformation || '',
          cancellationInformation: l.cancellationInformation || '',
          priceAmount: l.pricing?.amount !== undefined ? String(l.pricing.amount) : '',
          currency: l.pricing?.currency || 'USD',
          pricingUnit: l.pricing?.unit || 'PER_PERSON',
          pricingType: l.pricing?.pricingType || 'ESTIMATED',
          pricingDescription: l.pricing?.description || '',
          coverImage: l.coverImage || null,
          gallery: l.gallery || [],
          packageDetails: l.packageDetails || DEFAULT_PACKAGE_DETAILS,
        });
      })
      .catch((error) => {
        if (!cancelled) setErrorMsg(error.message || 'Unable to load listing.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, isEdit]);

  const handleUploadListingPhoto = async (file) => {
    const res = await uploadSellerListingImage(file, form.title || 'Service listing photo');
    return res.data?.media || res.data || null;
  };

  const buildPayload = () => {
    const parseLines = (text) =>
      text
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s.length >= 2);

    const payload = {
      title: form.title.trim(),
      ...(form.slug.trim() ? { slug: form.slug.trim().toLowerCase() } : {}),
      shortDescription: form.shortDescription.trim(),
      detailedDescription: form.detailedDescription.trim(),
      category: form.category,
      subcategory: form.subcategory.trim(),
      serviceLocation: {
        country: form.country.trim(),
        state: form.state.trim(),
        city: form.city.trim(),
        meetingPoint: form.meetingPoint.trim(),
      },
      destinationId: form.destinationId || null,
      serviceDuration: {
        value: form.durationValue ? Number(form.durationValue) : null,
        unit: form.durationUnit,
      },
      groupCapacity: {
        min: form.minCapacity ? Number(form.minCapacity) : 1,
        max: form.maxCapacity ? Number(form.maxCapacity) : null,
      },
      includedServices: parseLines(form.includedText),
      excludedServices: parseLines(form.excludedText),
      requirements: parseLines(form.requirementsText),
      importantInformation: form.importantInformation.trim(),
      cancellationInformation: form.cancellationInformation.trim(),
      pricing: {
        amount: Number(form.priceAmount),
        currency: form.currency.trim().toUpperCase(),
        unit: form.pricingUnit,
        pricingType: form.pricingType,
        description: form.pricingDescription.trim(),
      },
      coverImage: form.coverImage
        ? {
            publicId: form.coverImage.publicId,
            altText: form.coverImage.altText || form.title.trim(),
            caption: form.coverImage.caption || '',
          }
        : null,
      gallery: form.gallery.map((g, idx) => ({
        publicId: g.publicId,
        altText: g.altText || form.title.trim(),
        caption: g.caption || '',
        order: idx,
      })),
      ...(form.category === 'TRAVEL_PACKAGES'
        ? {
            packageDetails: {
              ...form.packageDetails,
              accommodationImages: (form.packageDetails?.accommodationImages || []).map((g, idx) => ({
                publicId: g.publicId,
                altText: g.altText || `${form.title.trim()} accommodation`,
                caption: g.caption || '',
                order: idx,
              })),
              activityImages: (form.packageDetails?.activityImages || []).map((g, idx) => ({
                publicId: g.publicId,
                altText: g.altText || `${form.title.trim()} activity`,
                caption: g.caption || '',
                order: idx,
              })),
              itinerary: (form.packageDetails?.itinerary || []).map((d, idx) => ({
                ...d,
                dayNumber: idx + 1,
                activities: (d.activities || []).map((a) => a.trim()).filter(Boolean),
                images: (d.images || []).map((g, gIdx) => ({
                  publicId: g.publicId,
                  altText: g.altText || `Day ${idx + 1} activity photo`,
                  caption: g.caption || '',
                  order: gIdx,
                })),
              })),
              departureSchedules:
                form.packageDetails?.packageType === 'FIXED_DEPARTURE'
                  ? (form.packageDetails?.departureSchedules || [])
                      .filter((s) => s.startDate && s.endDate)
                      .map((s) => ({
                        ...(s.scheduleId ? { scheduleId: s.scheduleId } : {}),
                        startDate: s.startDate,
                        endDate: s.endDate,
                        capacity: Number(s.capacity || 1),
                        minGroupSize: Number(s.minGroupSize || 1),
                        notes: s.notes || '',
                      }))
                  : [],
              groupSize: {
                min: form.minCapacity ? Number(form.minCapacity) : 1,
                max: form.maxCapacity ? Number(form.maxCapacity) : null,
              },
              pricingDetails: {
                amount: Number(form.priceAmount || 0),
                currency: form.currency.trim().toUpperCase(),
                unit: form.pricingUnit,
                isIndicative: form.pricingType === 'ESTIMATED',
              },
            },
          }
        : { packageDetails: null }),
    };
    return payload;
  };

  const handleSave = async (andSubmit = false) => {
    setSubmitting(true);
    setErrorMsg('');
    try {
      const payload = buildPayload();
      let saved;
      if (isEdit) {
        const res = await updateSellerListing(id, payload);
        saved = res.data?.listing || res.data;
      } else {
        const res = await createSellerListing(payload);
        saved = res.data?.listing || res.data;
      }
      if (andSubmit && saved?.id && (saved.status === 'DRAFT' || saved.status === 'REJECTED')) {
        await submitSellerListing(saved.id);
      }
      navigate('/seller/listings');
    } catch (error) {
      setErrorMsg(error.message || 'Unable to save service listing.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState count={3} />;
  if (errorMsg && isEdit && !form.title) {
    return (
      <ErrorState
        title="Unable to load service listing"
        description={errorMsg}
        onRetry={() => navigate('/seller/listings')}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/seller/listings"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-action-primary hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to My Listings</span>
          </Link>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary">
              {isEdit ? 'Edit Service Listing' : 'Create Service Listing'}
            </h2>
            {isEdit && <Badge tone="neutral">{existingStatus}</Badge>}
          </div>
        </div>
      </div>

      {isEdit && existingStatus === 'PUBLISHED' && (
        <p className="rounded-control bg-semantic-warning-bg text-semantic-warning px-4 py-3 text-xs font-medium">
          Notice: Material edits (title, description, category, location, duration, capacity,
          inclusions/exclusions, cancellation policy, or pricing) to a published listing return it to
          PENDING_REVIEW for administrator re-moderation.
        </p>
      )}

      {errorMsg && (
        <p role="alert" className="rounded-control bg-semantic-error-bg text-semantic-error px-4 py-3 text-sm font-medium">
          {errorMsg}
        </p>
      )}

      <Card radius="md">
        <CardHeader
          title="Service Details & Scope"
          subtitle="Provide transparent, accurate details without exaggerated claims or unverified guarantees."
        />
        <CardBody className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Listing Title"
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Kyoto Dawn Bamboo & Tea Walk"
            />
            <Select
              label="Category"
              required
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              options={LISTING_CATEGORIES.map((cat) => ({
                value: cat,
                label: CATEGORY_LABELS[cat],
              }))}
            />
            <Input
              label="URL Slug (optional)"
              value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
              placeholder="auto-generated-from-title"
            />
            <Select
              label="Related Published Destination (optional)"
              value={form.destinationId}
              onChange={(e) => setForm((f) => ({ ...f, destinationId: e.target.value }))}
              options={[
                { value: '', label: 'None linked' },
                ...destinations.map((d) => ({ value: d.id, label: `${d.name} (${d.country})` })),
              ]}
            />
          </div>

          <Input
            label="Short Summary"
            required
            value={form.shortDescription}
            onChange={(e) => setForm((f) => ({ ...f, shortDescription: e.target.value }))}
            placeholder="Concise overview shown on marketplace discovery cards (min 10 characters)"
          />

          <Textarea
            label="Detailed Description"
            required
            rows={5}
            value={form.detailedDescription}
            onChange={(e) => setForm((f) => ({ ...f, detailedDescription: e.target.value }))}
            placeholder="Full itinerary flow, provider qualifications, pacing, and expectations (min 20 characters)"
          />

          <div className="grid gap-4 sm:grid-cols-4">
            <Input
              label="Country"
              required
              value={form.country}
              onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
            />
            <Input
              label="State / Region"
              value={form.state}
              onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
            />
            <Input
              label="City"
              required
              value={form.city}
              onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
            />
            <Input
              label="Meeting Point"
              value={form.meetingPoint}
              onChange={(e) => setForm((f) => ({ ...f, meetingPoint: e.target.value }))}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <Input
              label="Duration Value"
              type="number"
              min="1"
              value={form.durationValue}
              onChange={(e) => setForm((f) => ({ ...f, durationValue: e.target.value }))}
              placeholder="3"
            />
            <Select
              label="Duration Unit"
              value={form.durationUnit}
              onChange={(e) => setForm((f) => ({ ...f, durationUnit: e.target.value }))}
              options={[
                { value: 'HOURS', label: 'Hours' },
                { value: 'DAYS', label: 'Days' },
              ]}
            />
            <Input
              label="Min Travelers"
              type="number"
              min="1"
              value={form.minCapacity}
              onChange={(e) => setForm((f) => ({ ...f, minCapacity: e.target.value }))}
            />
            <Input
              label="Max Travelers"
              type="number"
              min="1"
              value={form.maxCapacity}
              onChange={(e) => setForm((f) => ({ ...f, maxCapacity: e.target.value }))}
              placeholder="12"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-5">
            <Input
              label="Price Amount"
              type="number"
              min="0"
              step="0.01"
              required
              value={form.priceAmount}
              onChange={(e) => setForm((f) => ({ ...f, priceAmount: e.target.value }))}
            />
            <Input
              label="Currency (ISO-3)"
              required
              value={form.currency}
              onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))}
              maxLength={3}
            />
            <Select
              label="Pricing Unit"
              value={form.pricingUnit}
              onChange={(e) => setForm((f) => ({ ...f, pricingUnit: e.target.value }))}
              options={PRICING_UNITS.map((u) => ({ value: u, label: u.replace('_', ' ') }))}
            />
            <Select
              label="Pricing Basis"
              value={form.pricingType}
              onChange={(e) => setForm((f) => ({ ...f, pricingType: e.target.value }))}
              options={PRICING_TYPES.map((t) => ({
                value: t,
                label: t === 'ESTIMATED' ? 'Estimated (Indicative)' : 'Fixed Rate',
              }))}
            />
            <Input
              label="Pricing Note"
              value={form.pricingDescription}
              onChange={(e) => setForm((f) => ({ ...f, pricingDescription: e.target.value }))}
              placeholder="Includes guide fee"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Textarea
              label="Included Services (one per line)"
              rows={3}
              value={form.includedText}
              onChange={(e) => setForm((f) => ({ ...f, includedText: e.target.value }))}
            />
            <Textarea
              label="Excluded Services (one per line)"
              rows={3}
              value={form.excludedText}
              onChange={(e) => setForm((f) => ({ ...f, excludedText: e.target.value }))}
            />
            <Textarea
              label="Traveler Requirements (one per line)"
              rows={3}
              value={form.requirementsText}
              onChange={(e) => setForm((f) => ({ ...f, requirementsText: e.target.value }))}
            />
          </div>

          {form.category === 'TRAVEL_PACKAGES' && (
            <TravelPackageSection
              value={form.packageDetails}
              onChange={(nextPkg) => setForm((f) => ({ ...f, packageDetails: nextPkg }))}
              onUploadImage={handleUploadListingPhoto}
            />
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Textarea
              label="Important Information"
              rows={2}
              value={form.importantInformation}
              onChange={(e) => setForm((f) => ({ ...f, importantInformation: e.target.value }))}
            />
            <Textarea
              label="Cancellation Information"
              rows={2}
              value={form.cancellationInformation}
              onChange={(e) => setForm((f) => ({ ...f, cancellationInformation: e.target.value }))}
            />
          </div>

          <div className="space-y-6 border-t border-surface-border pt-5">
            <MediaGalleryManager
              label="Listing Cover Photograph (16:9)"
              single
              items={form.coverImage}
              onChange={(coverImage) => setForm((f) => ({ ...f, coverImage }))}
              onUploadFile={handleUploadListingPhoto}
              helperText="Upload a real photograph representing this service (JPEG, PNG, WebP up to 5 MB)."
            />

            <div className="pt-4 border-t border-surface-border">
              <MediaGalleryManager
                label="Listing Gallery Photographs (max 12)"
                items={form.gallery}
                onChange={(gallery) => setForm((f) => ({ ...f, gallery }))}
                onUploadFile={handleUploadListingPhoto}
                maxItems={12}
                helperText="Preview, add alt text/captions, reorder, or remove gallery photos before submission."
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              loading={submitting}
              onClick={() => handleSave(false)}
            >
              {isEdit ? 'Save Changes' : 'Save Draft'}
            </Button>
            {(!isEdit || existingStatus === 'DRAFT' || existingStatus === 'REJECTED') && (
              <Button
                type="button"
                variant="primary"
                loading={submitting}
                onClick={() => handleSave(true)}
              >
                {isEdit ? 'Save & Submit for Review' : 'Create & Submit for Review'}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      {reviewHistory.length > 0 && (
        <Card radius="md">
          <CardHeader title="Moderation History" />
          <CardBody>
            <ul className="space-y-2 text-xs">
              {reviewHistory.map((h, i) => (
                <li
                  key={i}
                  className="rounded-control border border-surface-border bg-surface-bg p-3 flex flex-wrap justify-between gap-2"
                >
                  <div>
                    <span className="font-semibold text-ink-primary">{h.action}</span>{' '}
                    <span className="text-ink-secondary">
                      ({h.fromStatus} → {h.toStatus})
                    </span>
                    {h.reason && <p className="text-ink-primary mt-0.5">{h.reason}</p>}
                  </div>
                  <span className="text-ink-secondary">{new Date(h.at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
