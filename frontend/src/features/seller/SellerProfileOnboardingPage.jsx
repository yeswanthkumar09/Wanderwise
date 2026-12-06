import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FileText, Trash2, UploadCloud } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  Input,
  LoadingState,
  Select,
  Textarea,
} from '@/components/ui';
import { LISTING_CATEGORIES, CATEGORY_LABELS } from '@/features/marketplace/marketplace.api';
import {
  BUSINESS_TYPES,
  VERIFICATION_DOC_TYPES,
  deleteVerificationDocument,
  fetchSellerProfile,
  fetchSellerVerificationStatus,
  getVerificationDocumentAccess,
  updateSellerProfile,
  uploadSellerListingImage,
  uploadVerificationDocument,
} from './seller.api';

const STATUS_TONE = {
  VERIFIED: 'success',
  PENDING_VERIFICATION: 'warning',
  REJECTED: 'error',
  UNSUBMITTED: 'neutral',
};

export function SellerProfileOnboardingPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  const [profile, setProfile] = useState(null);
  const [statusSummary, setStatusSummary] = useState(null);
  const [form, setForm] = useState({
    businessName: '',
    businessDescription: '',
    businessType: 'TOUR_OPERATOR',
    contactEmail: '',
    contactPhone: '',
    website: '',
    businessAddress: '',
    country: '',
    state: '',
    city: '',
    serviceCategories: [],
    supportedRegionsText: '',
    languagesText: '',
    logo: null,
    coverImage: null,
  });

  const [docType, setDocType] = useState('BUSINESS_REGISTRATION');
  const [docNotes, setDocNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [profileRes, statusRes] = await Promise.all([
        fetchSellerProfile(),
        fetchSellerVerificationStatus(),
      ]);
      const p = profileRes.data?.profile || profileRes.data;
      setProfile(p);
      setStatusSummary(statusRes.data);
      setForm({
        businessName: p.businessName || '',
        businessDescription: p.businessDescription || '',
        businessType: p.businessType || 'TOUR_OPERATOR',
        contactEmail: p.contactEmail || '',
        contactPhone: p.contactPhone || '',
        website: p.website || '',
        businessAddress: p.businessAddress || '',
        country: p.country || '',
        state: p.state || '',
        city: p.city || '',
        serviceCategories: p.serviceCategories || [],
        supportedRegionsText: (p.supportedRegions || []).join(', '),
        languagesText: (p.languages || []).join(', '),
        logo: p.logo || null,
        coverImage: p.coverImage || null,
      });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load seller business profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleCategory = (cat) => {
    setForm((prev) => {
      const exists = prev.serviceCategories.includes(cat);
      return {
        ...prev,
        serviceCategories: exists
          ? prev.serviceCategories.filter((c) => c !== cat)
          : [...prev.serviceCategories, cat],
      };
    });
  };

  const handleSaveProfile = async (submitForVerification = false) => {
    setSaving(true);
    setErrorMsg('');
    setBannerMsg('');
    try {
      const payload = {
        businessName: form.businessName.trim(),
        businessDescription: form.businessDescription.trim(),
        businessType: form.businessType,
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        website: form.website.trim(),
        businessAddress: form.businessAddress.trim(),
        country: form.country.trim(),
        state: form.state.trim(),
        city: form.city.trim(),
        serviceCategories: form.serviceCategories,
        supportedRegions: form.supportedRegionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        languages: form.languagesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        logo: form.logo
          ? { publicId: form.logo.publicId, altText: form.logo.altText || form.businessName }
          : null,
        coverImage: form.coverImage
          ? {
              publicId: form.coverImage.publicId,
              altText: form.coverImage.altText || form.businessName,
            }
          : null,
        submitForVerification,
      };
      const res = await updateSellerProfile(payload);
      setProfile(res.data?.profile || res.data);
      setBannerMsg(
        submitForVerification
          ? 'Business profile saved and submitted for administrator verification review.'
          : 'Business profile saved.'
      );
      await loadData();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to update seller profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleBrandImageUpload = async (file, field) => {
    if (!file) return;
    setUploadingLogo(true);
    setErrorMsg('');
    try {
      const res = await uploadSellerListingImage(file, form.businessName || 'Seller media');
      const media = res.data?.media || res.data;
      setForm((prev) => ({
        ...prev,
        [field]: {
          publicId: media.publicId,
          url: media.url,
          altText: form.businessName || file.name,
        },
      }));
    } catch (error) {
      setErrorMsg(error.message || 'Unable to upload image.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleUploadDoc = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg('Please select a PDF or image verification document to upload.');
      return;
    }
    setUploadingDoc(true);
    setErrorMsg('');
    setBannerMsg('');
    try {
      await uploadVerificationDocument(selectedFile, docType, docNotes.trim());
      setSelectedFile(null);
      setDocNotes('');
      setBannerMsg('Verification document uploaded securely.');
      await loadData();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to upload verification document.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDeleteDoc = async (docId) => {
    setErrorMsg('');
    setBannerMsg('');
    try {
      await deleteVerificationDocument(docId);
      setBannerMsg('Verification document removed.');
      await loadData();
    } catch (error) {
      setErrorMsg(error.message || 'Unable to delete verification document.');
    }
  };

  const handleViewDocAccess = async (docId) => {
    setErrorMsg('');
    try {
      const res = await getVerificationDocumentAccess(docId);
      const url = res.data?.accessUrl;
      if (url && typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (error) {
      setErrorMsg(error.message || 'Unable to generate secure document preview.');
    }
  };

  if (loading) return <LoadingState count={3} />;
  if (errorMsg && !profile) {
    return (
      <ErrorState
        title="Seller profile unavailable"
        description={errorMsg}
        onRetry={loadData}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Provider Onboarding & Compliance
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary">
              Business Profile & Verification
            </h2>
            <Badge tone={STATUS_TONE[profile?.verificationStatus] || 'neutral'}>
              {profile?.verificationStatus || 'UNSUBMITTED'}
            </Badge>
          </div>
        </div>
      </div>

      {bannerMsg && (
        <p className="rounded-control bg-semantic-success-bg text-semantic-success px-4 py-3 text-sm font-medium">
          {bannerMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="rounded-control bg-semantic-error-bg text-semantic-error px-4 py-3 text-sm font-medium">
          {errorMsg}
        </p>
      )}

      {statusSummary?.rejectionReason && (
        <Card radius="md" className="border-semantic-error/40 bg-semantic-error-bg/40 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-semantic-error">
            Latest Rejection Note
          </p>
          <p className="text-sm text-ink-primary mt-1">{statusSummary.rejectionReason}</p>
        </Card>
      )}

      <Card radius="md">
        <CardHeader
          title="Business Identity & Service Coverage"
          subtitle="Complete all required details. Submit for verification once your profile and documents are ready."
        />
        <CardBody className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Business Name"
              required
              value={form.businessName}
              onChange={(e) => setForm((f) => ({ ...f, businessName: e.target.value }))}
            />
            <Select
              label="Business Type"
              required
              value={form.businessType}
              onChange={(e) => setForm((f) => ({ ...f, businessType: e.target.value }))}
              options={BUSINESS_TYPES}
            />
            <Input
              label="Business Contact Email"
              type="email"
              required
              value={form.contactEmail}
              onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))}
            />
            <Input
              label="Contact Phone"
              value={form.contactPhone}
              onChange={(e) => setForm((f) => ({ ...f, contactPhone: e.target.value }))}
              placeholder="+1 555 200 1000"
            />
            <Input
              label="Country"
              required
              value={form.country}
              onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
            />
            <Input
              label="City"
              required
              value={form.city}
              onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
            />
            <Input
              label="State / Region"
              value={form.state}
              onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
            />
            <Input
              label="Website"
              value={form.website}
              onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
              placeholder="https://example.com"
            />
          </div>

          <Input
            label="Business Street Address"
            value={form.businessAddress}
            onChange={(e) => setForm((f) => ({ ...f, businessAddress: e.target.value }))}
          />

          <Textarea
            label="Business Description"
            required
            rows={4}
            value={form.businessDescription}
            onChange={(e) => setForm((f) => ({ ...f, businessDescription: e.target.value }))}
            placeholder="Describe your travel expertise, licensing, safety standards, and local operations (min 10 characters)."
          />

          <div className="space-y-2">
            <span className="text-sm font-medium text-ink-primary block">
              Service Categories Offered
            </span>
            <div className="flex flex-wrap gap-2">
              {LISTING_CATEGORIES.map((cat) => {
                const active = form.serviceCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className={`rounded-pill px-3 py-1.5 text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-action-primary text-ink-inverse border-action-primary'
                        : 'bg-surface-bg text-ink-secondary border-surface-border hover:text-ink-primary'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Supported Regions (comma-separated)"
              value={form.supportedRegionsText}
              onChange={(e) => setForm((f) => ({ ...f, supportedRegionsText: e.target.value }))}
              placeholder="Kyoto, Kansai, Nara"
            />
            <Input
              label="Languages Spoken (comma-separated)"
              value={form.languagesText}
              onChange={(e) => setForm((f) => ({ ...f, languagesText: e.target.value }))}
              placeholder="English, Japanese"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="text-sm font-medium text-ink-primary block">
                Provider Logo (optional)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingLogo}
                onChange={(e) => handleBrandImageUpload(e.target.files?.[0], 'logo')}
                className="text-xs text-ink-secondary"
              />
              {form.logo?.url && (
                <img
                  src={form.logo.url}
                  alt={form.logo.altText || 'Business logo'}
                  className="h-16 w-16 rounded-control object-cover border border-surface-border"
                />
              )}
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-ink-primary block">
                Brand Cover Image (optional)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingLogo}
                onChange={(e) => handleBrandImageUpload(e.target.files?.[0], 'coverImage')}
                className="text-xs text-ink-secondary"
              />
              {form.coverImage?.url && (
                <img
                  src={form.coverImage.url}
                  alt={form.coverImage.altText || 'Cover preview'}
                  className="h-16 w-32 rounded-control object-cover border border-surface-border"
                />
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              loading={saving}
              onClick={() => handleSaveProfile(false)}
            >
              Save Business Profile
            </Button>
            {profile?.verificationStatus !== 'VERIFIED' && (
              <Button
                type="button"
                variant="primary"
                loading={saving}
                onClick={() => handleSaveProfile(true)}
              >
                Save & Submit for Verification
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      <Card radius="md">
        <CardHeader
          title="Private Verification Documents"
          subtitle="Documents are stored privately (never exposed on public pages) and accessible only to you and reviewing administrators. Accepted: PDF, JPEG, PNG, WebP up to 5 MB."
        />
        <CardBody className="space-y-5">
          <form onSubmit={handleUploadDoc} className="grid gap-4 md:grid-cols-12 md:items-end">
            <div className="md:col-span-4">
              <Select
                label="Document Type"
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                options={VERIFICATION_DOC_TYPES}
              />
            </div>
            <div className="md:col-span-4">
              <Input
                label="Reviewer Note (optional)"
                value={docNotes}
                onChange={(e) => setDocNotes(e.target.value)}
                placeholder="e.g. 2026 Municipal Operator License"
              />
            </div>
            <div className="md:col-span-4 space-y-1.5">
              <label className="text-sm font-medium text-ink-primary block">
                Select Document File
              </label>
              <input
                type="file"
                accept=".pdf,image/jpeg,image/png,image/webp"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="text-xs text-ink-secondary w-full"
              />
            </div>
            <div className="md:col-span-12">
              <Button
                type="submit"
                variant="primary"
                loading={uploadingDoc}
                leftIcon={<UploadCloud className="h-4 w-4" />}
              >
                Upload Verification Document
              </Button>
            </div>
          </form>

          {profile?.submittedDocuments?.length ? (
            <div className="divide-y divide-surface-border border-t border-surface-border pt-2">
              {profile.submittedDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div className="flex items-start gap-2.5">
                    <FileText className="h-4 w-4 text-action-primary shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium text-ink-primary">
                        {doc.originalFilename} ·{' '}
                        <span className="text-xs text-ink-secondary">{doc.documentType}</span>
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {(doc.bytes / 1024).toFixed(1)} KB · Uploaded{' '}
                        {new Date(doc.uploadedAt).toLocaleString()}
                        {doc.notes ? ` · ${doc.notes}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                      onClick={() => handleViewDocAccess(doc.id)}
                    >
                      Secure Access
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => handleDeleteDoc(doc.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-ink-secondary">
              No verification documents uploaded yet.
            </p>
          )}

          {statusSummary?.history?.length > 0 && (
            <div className="border-t border-surface-border pt-4 space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Verification Decision History
              </h4>
              <ul className="space-y-2">
                {statusSummary.history.map((entry, idx) => (
                  <li
                    key={idx}
                    className="rounded-control bg-surface-bg border border-surface-border p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <Badge tone={entry.decision === 'VERIFIED' ? 'success' : 'error'}>
                        {entry.decision}
                      </Badge>
                      <span className="text-ink-primary">{entry.reason}</span>
                    </div>
                    <span className="text-ink-secondary">
                      {new Date(entry.reviewedAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
