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
import {
  DESTINATION_CATEGORIES,
  DESTINATION_TYPES,
} from '@/features/destinations/destinations.api';
import {
  createAdminDestination,
  fetchAdminDestinationById,
  updateAdminDestination,
  uploadAdminDestinationImage,
} from '../admin.api';

const PROVENANCE_OPTIONS = [
  { value: 'ADMIN_ENTERED', label: 'Administrator Entered' },
  { value: 'VERIFIED', label: 'Verified Information' },
  { value: 'EXTERNALLY_SOURCED', label: 'Externally Sourced' },
  { value: 'ESTIMATED', label: 'Estimated Information' },
  { value: 'TEST_FIXTURE', label: 'Development Test Fixture' },
];

export function AdminDestinationFormPage({ mode = 'create' }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = mode === 'edit' && Boolean(id);

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [form, setForm] = useState({
    name: '',
    slug: '',
    shortDescription: '',
    detailedDescription: '',
    country: '',
    stateProvince: '',
    cityLocality: '',
    destinationType: 'CITY',
    categories: ['CULTURE'],
    bestTimeToVisitText: '',
    languagesText: '',
    timeZone: '',
    latitude: '',
    longitude: '',
    regionDescription: '',
    minPerDay: '',
    maxPerDay: '',
    currency: 'USD',
    budgetNote: '',
    minDays: '',
    maxDays: '',
    travelTipsText: '',
    provenanceClassification: 'ADMIN_ENTERED',
    sourceName: 'Wanderwise Editorial Desk',
    sourceUrl: '',
    status: 'DRAFT',
    featured: false,
    coverImage: null,
    gallery: [],
  });

  useEffect(() => {
    if (!isEdit) return undefined;
    let cancelled = false;
    setLoading(true);
    fetchAdminDestinationById(id)
      .then((res) => {
        if (cancelled) return;
        const d = res.data?.destination;
        if (!d) return;
        setForm({
          name: d.name || '',
          slug: d.slug || '',
          shortDescription: d.shortDescription || '',
          detailedDescription: d.detailedDescription || '',
          country: d.country || '',
          stateProvince: d.stateProvince || '',
          cityLocality: d.cityLocality || '',
          destinationType: d.destinationType || 'CITY',
          categories: d.categories || [],
          bestTimeToVisitText: (d.bestTimeToVisit || []).join(', '),
          languagesText: (d.languages || []).join(', '),
          timeZone: d.timeZone || '',
          latitude: d.latitude ?? '',
          longitude: d.longitude ?? '',
          regionDescription: d.regionDescription || '',
          minPerDay: d.indicativeBudget?.minPerDay ?? '',
          maxPerDay: d.indicativeBudget?.maxPerDay ?? '',
          currency: d.indicativeBudget?.currency || 'USD',
          budgetNote: d.indicativeBudget?.basisNote || '',
          minDays: d.typicalDurationDays?.min ?? '',
          maxDays: d.typicalDurationDays?.max ?? '',
          travelTipsText: (d.travelTips || []).join('\n'),
          provenanceClassification: d.provenance?.classification || 'ADMIN_ENTERED',
          sourceName: d.provenance?.sourceName || 'Wanderwise Editorial Desk',
          sourceUrl: d.provenance?.sourceUrl || '',
          status:
            d.status === 'PENDING_REVIEW' || d.status === 'DRAFT' ? d.status : 'DRAFT',
          featured: Boolean(d.featured),
          coverImage: d.coverImage || null,
          gallery: d.gallery || [],
        });
      })
      .catch((err) => {
        if (!cancelled) setErrorMsg(err.message || 'Unable to load destination.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEdit, id]);

  const toggleCategory = (cat) => {
    setForm((prev) => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat],
    }));
  };

  const handleUploadImage = async (file) => {
    const res = await uploadAdminDestinationImage(file, form.name || 'Destination cover', {
      sourceType: 'CURATED_PHOTOGRAPH',
    });
    return res.data?.media || null;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');

    const payload = {
      name: form.name.trim(),
      ...(form.slug.trim() ? { slug: form.slug.trim().toLowerCase() } : {}),
      shortDescription: form.shortDescription.trim(),
      detailedDescription: form.detailedDescription.trim(),
      country: form.country.trim(),
      stateProvince: form.stateProvince.trim(),
      cityLocality: form.cityLocality.trim(),
      destinationType: form.destinationType,
      categories: form.categories,
      bestTimeToVisit: form.bestTimeToVisitText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      languages: form.languagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      timeZone: form.timeZone.trim(),
      latitude: form.latitude === '' ? null : Number(form.latitude),
      longitude: form.longitude === '' ? null : Number(form.longitude),
      regionDescription: form.regionDescription.trim(),
      travelTips: form.travelTipsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      featured: Boolean(form.featured),
      provenance: {
        classification: form.provenanceClassification,
        sourceName: form.sourceName.trim() || 'Wanderwise Editorial Desk',
        sourceUrl: form.sourceUrl.trim(),
      },
    };

    if (form.minPerDay !== '' || form.maxPerDay !== '') {
      payload.indicativeBudget = {
        minPerDay: form.minPerDay === '' ? null : Number(form.minPerDay),
        maxPerDay: form.maxPerDay === '' ? null : Number(form.maxPerDay),
        currency: form.currency || 'USD',
        basisNote: form.budgetNote.trim(),
      };
    }

    if (form.minDays !== '' || form.maxDays !== '') {
      payload.typicalDurationDays = {
        min: form.minDays === '' ? null : Number(form.minDays),
        max: form.maxDays === '' ? null : Number(form.maxDays),
      };
    }

    if (form.coverImage?.publicId) {
      payload.coverImage = {
        publicId: form.coverImage.publicId,
        altText: form.coverImage.altText || `${payload.name} cover`,
        caption: form.coverImage.caption || '',
      };
    } else if (isEdit && form.coverImage === null) {
      payload.coverImage = null;
    }

    payload.gallery = (form.gallery || []).map((g, idx) => ({
      publicId: g.publicId,
      altText: g.altText || `${payload.name} photo ${idx + 1}`,
      caption: g.caption || '',
      order: idx,
    }));

    if (!isEdit) {
      payload.status = form.status;
    }

    setSubmitting(true);
    try {
      if (isEdit) {
        await updateAdminDestination(id, payload);
        navigate(`/admin/destinations/${id}/review`);
      } else {
        const res = await createAdminDestination(payload);
        const createdId = res.data?.destination?.id;
        navigate(createdId ? `/admin/destinations/${createdId}/review` : '/admin/destinations');
      }
    } catch (error) {
      const firstDetail = error.details?.[0]?.message;
      setErrorMsg(firstDetail ? `${error.message}: ${firstDetail}` : error.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState count={3} />;

  return (
    <div className="space-y-6 max-w-content">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/admin/destinations"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-action-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Destination Management</span>
        </Link>
        <Badge tone="sage">{isEdit ? 'Edit Destination' : 'New Destination'}</Badge>
      </div>

      <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary">
        {isEdit ? `Edit: ${form.name}` : 'Create Destination Record'}
      </h2>

      {errorMsg && <ErrorState title="Validation or save error" description={errorMsg} />}

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <Card radius="md">
          <CardHeader title="Basic Information" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Destination Name"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Kyoto"
            />
            <Input
              label="URL Slug (optional)"
              value={form.slug}
              onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
              placeholder="kyoto-japan"
              helperText="Lowercase kebab-case; auto-derived from name if left blank."
            />
            <Input
              label="Country"
              required
              value={form.country}
              onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
              placeholder="Japan"
            />
            <Input
              label="State / Province"
              value={form.stateProvince}
              onChange={(e) => setForm((p) => ({ ...p, stateProvince: e.target.value }))}
              placeholder="Kyoto Prefecture"
            />
            <Input
              label="City / Locality"
              value={form.cityLocality}
              onChange={(e) => setForm((p) => ({ ...p, cityLocality: e.target.value }))}
              placeholder="Kyoto"
            />
            <Select
              label="Destination Type"
              required
              value={form.destinationType}
              onChange={(e) => setForm((p) => ({ ...p, destinationType: e.target.value }))}
              options={DESTINATION_TYPES}
            />
            <div className="sm:col-span-2">
              <Textarea
                label="Short Description"
                required
                rows={2}
                value={form.shortDescription}
                onChange={(e) =>
                  setForm((p) => ({ ...p, shortDescription: e.target.value }))
                }
                placeholder="Concise summary (10–320 characters) shown on discovery cards."
              />
            </div>
            <div className="sm:col-span-2">
              <Textarea
                label="Detailed Editorial Overview"
                required
                rows={4}
                value={form.detailedDescription}
                onChange={(e) =>
                  setForm((p) => ({ ...p, detailedDescription: e.target.value }))
                }
                placeholder="Verified overview, context, and planning considerations (minimum 20 characters)."
              />
            </div>
            <div className="sm:col-span-2 space-y-2">
              <span className="text-sm font-medium text-ink-primary block">Categories</span>
              <div className="flex flex-wrap gap-2">
                {DESTINATION_CATEGORIES.map((cat) => {
                  const active = form.categories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-action-primary text-ink-inverse border-transparent'
                          : 'bg-surface-card text-ink-secondary border-surface-border hover:text-ink-primary'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>
          </CardBody>
        </Card>

        <Card radius="md">
          <CardHeader
            title="Geographic Coordinates & Travel Context"
            subtitle="Leave latitude/longitude empty if exact coordinates are unavailable"
          />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Latitude"
              type="number"
              step="any"
              value={form.latitude}
              onChange={(e) => setForm((p) => ({ ...p, latitude: e.target.value }))}
              placeholder="35.0116"
            />
            <Input
              label="Longitude"
              type="number"
              step="any"
              value={form.longitude}
              onChange={(e) => setForm((p) => ({ ...p, longitude: e.target.value }))}
              placeholder="135.7681"
            />
            <Input
              label="Best Time to Visit (comma-separated)"
              value={form.bestTimeToVisitText}
              onChange={(e) =>
                setForm((p) => ({ ...p, bestTimeToVisitText: e.target.value }))
              }
              placeholder="SPRING, AUTUMN"
            />
            <Input
              label="Languages (comma-separated)"
              value={form.languagesText}
              onChange={(e) => setForm((p) => ({ ...p, languagesText: e.target.value }))}
              placeholder="Japanese"
            />
            <Input
              label="Indicative Min Daily Budget"
              type="number"
              min={0}
              value={form.minPerDay}
              onChange={(e) => setForm((p) => ({ ...p, minPerDay: e.target.value }))}
              placeholder="90"
            />
            <Input
              label="Indicative Max Daily Budget"
              type="number"
              min={0}
              value={form.maxPerDay}
              onChange={(e) => setForm((p) => ({ ...p, maxPerDay: e.target.value }))}
              placeholder="220"
            />
            <Input
              label="Typical Min Days"
              type="number"
              min={1}
              value={form.minDays}
              onChange={(e) => setForm((p) => ({ ...p, minDays: e.target.value }))}
              placeholder="3"
            />
            <Input
              label="Typical Max Days"
              type="number"
              min={1}
              value={form.maxDays}
              onChange={(e) => setForm((p) => ({ ...p, maxDays: e.target.value }))}
              placeholder="5"
            />
            <div className="sm:col-span-2">
              <Textarea
                label="Travel Tips (one per line)"
                rows={3}
                value={form.travelTipsText}
                onChange={(e) => setForm((p) => ({ ...p, travelTipsText: e.target.value }))}
              />
            </div>
          </CardBody>
        </Card>

        <Card radius="md">
          <CardHeader
            title="Cover Media, Gallery & Provenance"
            subtitle="Uploads validate MIME/signature server-side and track alt text, captions, and attribution"
          />
          <CardBody className="space-y-6">
            <MediaGalleryManager
              label="Primary Cover Photograph (16:9)"
              single
              items={form.coverImage}
              onChange={(coverImage) => setForm((p) => ({ ...p, coverImage }))}
              onUploadFile={handleUploadImage}
            />

            <div className="pt-4 border-t border-surface-border">
              <MediaGalleryManager
                label="Destination Gallery Photographs (max 12)"
                items={form.gallery}
                onChange={(gallery) => setForm((p) => ({ ...p, gallery }))}
                onUploadFile={handleUploadImage}
                maxItems={12}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 pt-2 border-t border-surface-border">
              <Select
                label="Provenance Classification"
                value={form.provenanceClassification}
                onChange={(e) =>
                  setForm((p) => ({ ...p, provenanceClassification: e.target.value }))
                }
                options={PROVENANCE_OPTIONS}
              />
              <Input
                label="Data Source Name"
                value={form.sourceName}
                onChange={(e) => setForm((p) => ({ ...p, sourceName: e.target.value }))}
              />
              {!isEdit && (
                <Select
                  label="Initial Workflow Status"
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                  options={[
                    { value: 'DRAFT', label: 'Draft (private)' },
                    { value: 'PENDING_REVIEW', label: 'Pending Review' },
                  ]}
                />
              )}
            </div>
          </CardBody>
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" loading={submitting}>
            {isEdit ? 'Save Destination Changes' : 'Create Destination'}
          </Button>
          <Link to="/admin/destinations">
            <Button variant="secondary" size="lg">
              Cancel
            </Button>
          </Link>
        </div>
      </form>
    </div>
  );
}
