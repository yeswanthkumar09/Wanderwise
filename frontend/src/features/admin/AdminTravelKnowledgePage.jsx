import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Compass,
  ExternalLink,
  Eye,
  Flag,
  ImagePlus,
  Plus,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Select,
  Textarea,
  TravelImage,
  validateImageFileClient,
} from '@/components/ui';
import {
  fetchAdminMediaAssets,
  moderateAdminMediaAsset,
  uploadAdminDestinationImage,
} from './admin.api';
import {
  adminArchiveKnowledge,
  adminCreateActivity,
  adminCreateKnowledge,
  adminFetchActivities,
  adminFetchDestinationsList,
  adminListKnowledge,
  adminPublishKnowledge,
  adminRejectKnowledge,
  adminUpdateActivity,
} from '@/features/travelData/travelData.api';

const TABS = [
  { id: 'attractions', label: 'Attractions' },
  { id: 'guides', label: 'Travel Guides' },
  { id: 'budgets', label: 'Indicative Budgets' },
  { id: 'sample-itineraries', label: 'Sample Itineraries' },
  { id: 'activities', label: 'Activity Taxonomy' },
  { id: 'media', label: 'Image Governance' },
];

const MEDIA_VERIFICATION_TONE = {
  VERIFIED: 'sage',
  NEEDS_REVIEW: 'warning',
  UNVERIFIED: 'neutral',
  REJECTED: 'error',
};

const STATUS_TONE = {
  PUBLISHED: 'sage',
  DRAFT: 'neutral',
  PENDING_REVIEW: 'warning',
  REJECTED: 'error',
  ARCHIVED: 'neutral',
};

export function AdminTravelKnowledgePage() {
  const [activeTab, setActiveTab] = useState('attractions');
  const [items, setItems] = useState([]);
  const [destinations, setDestinations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [actionBusy, setActionBusy] = useState('');

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [formState, setFormState] = useState({
    destinationId: '',
    nameOrTitle: '',
    shortDescription: '',
    descriptionOrContent: '',
    category: 'HISTORICAL',
    budgetLevel: 'MODERATE',
    accommodationEstimate: '2000',
    foodEstimate: '800',
    localTransportEstimate: '600',
    durationDays: '2',
    durationNights: '1',
    dayTitle: 'Day 1 Overview',
    key: '',
    activityCategory: 'OUTDOOR',
    sourceName: 'Administrator Curated',
  });

  // Preview & Reject modals
  const [previewItem, setPreviewItem] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  // Image governance state
  const [mediaVerificationFilter, setMediaVerificationFilter] = useState('');
  const [mediaSourceFilter, setMediaSourceFilter] = useState('');
  const [mediaUploadOpen, setMediaUploadOpen] = useState(false);
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaForm, setMediaForm] = useState({
    destinationId: '',
    altText: '',
    caption: '',
    sourceType: 'CURATED_PHOTOGRAPH',
    sourceUrl: '',
    attribution: '',
    license: '',
  });
  const [rejectMediaTarget, setRejectMediaTarget] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [destRes, tabRes] = await Promise.all([
        adminFetchDestinationsList({ limit: 50 }),
        activeTab === 'activities'
          ? adminFetchActivities()
          : activeTab === 'media'
            ? fetchAdminMediaAssets({
                ...(mediaVerificationFilter ? { verificationStatus: mediaVerificationFilter } : {}),
                ...(mediaSourceFilter ? { sourceType: mediaSourceFilter } : {}),
                limit: 50,
              })
            : adminListKnowledge(activeTab, {
                ...(statusFilter ? { publicationStatus: statusFilter } : {}),
                limit: 50,
              }),
      ]);
      const destList = destRes.data?.items || [];
      setDestinations(destList);
      setItems(tabRes.data?.items || []);
      if (destList.length > 0) {
        setFormState((prev) => ({
          ...prev,
          destinationId: prev.destinationId || destList[0].id || destList[0]._id,
        }));
        setMediaForm((prev) => ({
          ...prev,
          destinationId: prev.destinationId || destList[0].id || destList[0]._id,
        }));
      }
    } catch (err) {
      setErrorMsg(err.message || 'Unable to load travel knowledge records.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, statusFilter, mediaVerificationFilter, mediaSourceFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleModerate = async (id, action) => {
    setActionBusy(id);
    setErrorMsg('');
    try {
      if (action === 'publish') await adminPublishKnowledge(activeTab, id);
      if (action === 'archive') await adminArchiveKnowledge(activeTab, id);
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || 'Moderation action failed.');
    } finally {
      setActionBusy('');
    }
  };

  const handleModerateMedia = async (assetId, verificationStatus, moderationReason = '') => {
    setActionBusy(assetId);
    setErrorMsg('');
    try {
      await moderateAdminMediaAsset(assetId, {
        verificationStatus,
        ...(moderationReason ? { moderationReason } : {}),
      });
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to update media verification status.');
    } finally {
      setActionBusy('');
    }
  };

  const handleRejectMediaSubmit = async (e) => {
    e.preventDefault();
    if (!rejectMediaTarget || rejectReason.trim().length < 5) return;
    await handleModerateMedia(rejectMediaTarget.assetId, 'REJECTED', rejectReason.trim());
    setRejectMediaTarget(null);
    setRejectReason('');
  };

  const handleMediaUploadSubmit = async (e) => {
    e.preventDefault();
    const validationErr = validateImageFileClient(mediaFile);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    setActionBusy('upload-media');
    setErrorMsg('');
    try {
      await uploadAdminDestinationImage(mediaFile, mediaForm.altText.trim(), {
        caption: mediaForm.caption.trim(),
        sourceType: mediaForm.sourceType,
        sourceUrl: mediaForm.sourceUrl.trim(),
        attribution: mediaForm.attribution.trim(),
        license: mediaForm.license.trim(),
        destinationId: mediaForm.destinationId || undefined,
      });
      setMediaUploadOpen(false);
      setMediaFile(null);
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || 'Image upload failed.');
    } finally {
      setActionBusy('');
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectTarget || rejectReason.trim().length < 5) return;
    setActionBusy(rejectTarget._id);
    try {
      await adminRejectKnowledge(activeTab, rejectTarget._id, rejectReason.trim());
      setRejectTarget(null);
      setRejectReason('');
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to reject record.');
    } finally {
      setActionBusy('');
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setActionBusy('create');
    setErrorMsg('');
    try {
      if (activeTab === 'activities') {
        await adminCreateActivity({
          key: formState.key.trim().toLowerCase(),
          name: formState.nameOrTitle.trim(),
          description: formState.shortDescription.trim(),
          category: formState.activityCategory,
        });
      } else if (activeTab === 'attractions') {
        await adminCreateKnowledge('attractions', {
          destinationId: formState.destinationId,
          name: formState.nameOrTitle.trim(),
          shortDescription: formState.shortDescription.trim(),
          description: formState.descriptionOrContent.trim(),
          category: formState.category,
          sourceMetadata: {
            sourceType: 'CURATED',
            sourceName: formState.sourceName.trim(),
            verificationStatus: 'UNVERIFIED',
          },
        });
      } else if (activeTab === 'guides') {
        await adminCreateKnowledge('guides', {
          destinationId: formState.destinationId,
          title: formState.nameOrTitle.trim(),
          category: 'BEFORE_YOU_TRAVEL',
          content: formState.descriptionOrContent.trim(),
          sourceMetadata: {
            sourceType: 'CURATED',
            sourceName: formState.sourceName.trim(),
            verificationStatus: 'UNVERIFIED',
          },
        });
      } else if (activeTab === 'budgets') {
        await adminCreateKnowledge('budgets', {
          destinationId: formState.destinationId,
          currency: 'INR',
          budgetLevel: formState.budgetLevel,
          accommodationEstimate: Number(formState.accommodationEstimate || 0),
          foodEstimate: Number(formState.foodEstimate || 0),
          localTransportEstimate: Number(formState.localTransportEstimate || 0),
          sourceMetadata: {
            sourceType: 'CURATED',
            sourceName: formState.sourceName.trim(),
            verificationStatus: 'UNVERIFIED',
          },
        });
      } else if (activeTab === 'sample-itineraries') {
        await adminCreateKnowledge('sample-itineraries', {
          destinationId: formState.destinationId,
          title: formState.nameOrTitle.trim(),
          description: formState.descriptionOrContent.trim(),
          durationDays: Number(formState.durationDays || 2),
          durationNights: Number(formState.durationNights || 1),
          days: [
            {
              dayNumber: 1,
              title: formState.dayTitle.trim() || 'Day 1 Overview',
              description: formState.shortDescription.trim(),
              activities: ['Local orientation walk'],
            },
          ],
          sourceMetadata: {
            sourceType: 'CURATED',
            sourceName: formState.sourceName.trim(),
            verificationStatus: 'UNVERIFIED',
          },
        });
      }
      setCreateOpen(false);
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to create record.');
    } finally {
      setActionBusy('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-border pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Travel Knowledge Governance
          </p>
          <h1 className="font-editorial text-3xl text-ink-primary">
            India-First Travel Knowledge Base
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Curate, inspect provenance, publish, reject, or archive attractions, guides, indicative
            budgets, sample itineraries, and activities.
          </p>
        </div>
        {activeTab === 'media' ? (
          <Button
            variant="primary"
            leftIcon={<ImagePlus className="h-4 w-4" />}
            onClick={() => setMediaUploadOpen(true)}
          >
            Upload Image Asset
          </Button>
        ) : (
          <Button
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setCreateOpen(true)}
          >
            Add {TABS.find((t) => t.id === activeTab)?.label.replace(/s$/, '') || 'Record'}
          </Button>
        )}
      </div>

      {/* Tabs & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => (
            <Button
              key={tab.id}
              size="sm"
              variant={activeTab === tab.id ? 'primary' : 'secondary'}
              onClick={() => {
                if (activeTab !== tab.id) {
                  setItems([]);
                  setLoading(true);
                  setActiveTab(tab.id);
                }
              }}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {activeTab === 'media' ? (
          <div className="flex flex-wrap gap-2">
            <div className="w-44">
              <Select
                aria-label="Filter by image verification status"
                value={mediaVerificationFilter}
                onChange={(e) => setMediaVerificationFilter(e.target.value)}
              >
                <option value="">All Verification</option>
                <option value="NEEDS_REVIEW">Needs Review</option>
                <option value="UNVERIFIED">Unverified</option>
                <option value="VERIFIED">Verified</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            </div>
            <div className="w-44">
              <Select
                aria-label="Filter by image source type"
                value={mediaSourceFilter}
                onChange={(e) => setMediaSourceFilter(e.target.value)}
              >
                <option value="">All Sources</option>
                <option value="CURATED_PHOTOGRAPH">Curated Photo</option>
                <option value="PROVIDER_UPLOAD">Provider Upload</option>
                <option value="AI_GENERATED">AI Generated</option>
              </Select>
            </div>
          </div>
        ) : activeTab !== 'activities' ? (
          <div className="w-48">
            <Select
              aria-label="Filter by publication status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PENDING_REVIEW">Pending Review</option>
              <option value="PUBLISHED">Published</option>
              <option value="REJECTED">Rejected</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
          </div>
        ) : null}
      </div>

      {errorMsg && <ErrorState title="Travel Knowledge Error" description={errorMsg} onRetry={loadData} />}

      {loading ? (
        <LoadingState count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No records found"
          description="Create a new curated entry or adjust the publication status filter."
        />
      ) : activeTab === 'media' ? (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((asset, idx) => (
            <Card
              key={asset.assetId || asset.publicId || asset._id || `media-${idx}`}
              radius="md"
              padding="none"
              className="overflow-hidden"
            >
              <TravelImage
                src={asset.url}
                alt={asset.altText || asset.publicId}
                caption={asset.caption}
                attribution={asset.attribution}
                license={asset.license}
                sourceType={asset.sourceType}
                showSourceBadge
                aspect="video"
              />
              <CardBody className="p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={MEDIA_VERIFICATION_TONE[asset.verificationStatus] || 'neutral'}>
                    {asset.verificationStatus}
                  </Badge>
                  <Badge tone="neutral">{asset.sourceType}</Badge>
                  {asset.destination?.name && <Badge tone="sage">{asset.destination.name}</Badge>}
                  {asset.attraction?.name && <Badge tone="info">{asset.attraction.name}</Badge>}
                </div>

                <div className="space-y-1">
                  <p className="font-semibold text-ink-primary">{asset.altText || 'No alt text'}</p>
                  {asset.caption && <p className="text-ink-secondary">{asset.caption}</p>}
                  <p className="text-ink-secondary">
                    Attribution: {asset.attribution || 'Missing'} · License: {asset.license || 'Missing'}
                  </p>
                  {asset.sourceUrl && /^https?:\/\//i.test(asset.sourceUrl) && (
                    <a
                      href={asset.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-action-primary hover:underline"
                    >
                      <span>Inspect original source</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {asset.moderationReason && (
                    <p className="text-semantic-error font-medium">
                      Moderation reason: {asset.moderationReason}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-surface-border">
                  {asset.verificationStatus !== 'VERIFIED' && (
                    <Button
                      size="sm"
                      variant="primary"
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      disabled={actionBusy === asset.assetId}
                      onClick={() => handleModerateMedia(asset.assetId, 'VERIFIED')}
                    >
                      Verify Photo
                    </Button>
                  )}
                  {asset.verificationStatus !== 'NEEDS_REVIEW' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<Flag className="h-3.5 w-3.5" />}
                      disabled={actionBusy === asset.assetId}
                      onClick={() => handleModerateMedia(asset.assetId, 'NEEDS_REVIEW')}
                    >
                      Flag Review
                    </Button>
                  )}
                  {asset.verificationStatus !== 'REJECTED' && (
                    <Button
                      size="sm"
                      variant="danger"
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      disabled={actionBusy === asset.assetId}
                      onClick={() => {
                        setRejectMediaTarget(asset);
                        setRejectReason('');
                      }}
                    >
                      Reject
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      ) : activeTab === 'activities' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((act, idx) => (
            <Card key={act._id || act.id || act.key || `act-${idx}`} radius="md">
              <CardHeader
                title={act.name}
                subtitle={`Key: ${act.key} • ${act.category}`}
                action={<Badge tone={act.isActive ? 'sage' : 'neutral'}>{act.isActive ? 'Active' : 'Inactive'}</Badge>}
              />
              <CardBody className="space-y-3 text-sm text-ink-secondary">
                <p>{act.description || 'No description.'}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await adminUpdateActivity(act._id, { isActive: !act.isActive });
                    loadData();
                  }}
                >
                  {act.isActive ? 'Deactivate' : 'Activate'}
                </Button>
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => {
            const title = item.name || item.title || `${item.budgetLevel} (${item.currency} ${item.dailyTotalEstimate}/day)`;
            const destLabel = item.destinationId?.name || 'Destination';
            const verStatus = item.sourceMetadata?.verificationStatus || 'UNVERIFIED';
            const previewImg = item.imageAssets?.[0] || item.coverImage || null;
            return (
              <Card key={item._id || item.id || item.slug || `item-${idx}`} radius="md">
                <CardBody className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    {previewImg?.url && (
                      <div className="w-28 shrink-0 hidden sm:block">
                        <TravelImage
                          src={previewImg.url}
                          alt={previewImg.altText || title}
                          aspect="video"
                          className="rounded-control border border-surface-border"
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={STATUS_TONE[item.publicationStatus] || 'neutral'}>
                          {item.publicationStatus}
                        </Badge>
                        <Badge tone={verStatus === 'VERIFIED' ? 'sage' : 'warning'}>
                          {verStatus}
                        </Badge>
                        <span className="text-xs text-ink-secondary">{destLabel}</span>
                        {item.imageAssets?.length > 0 && (
                          <Badge tone="neutral">{item.imageAssets.length} photo(s)</Badge>
                        )}
                      </div>
                      <h2 className="font-editorial text-xl text-ink-primary">{title}</h2>
                      <p className="text-xs text-ink-secondary">
                        Source: {item.sourceMetadata?.sourceName || 'Curated'} ({item.sourceMetadata?.sourceType || 'CURATED'})
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<Eye className="h-3.5 w-3.5" />}
                      onClick={() => setPreviewItem(item)}
                    >
                      Inspect
                    </Button>
                    {item.publicationStatus !== 'PUBLISHED' && (
                      <Button
                        size="sm"
                        variant="primary"
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                        disabled={actionBusy === item._id}
                        onClick={() => handleModerate(item._id, 'publish')}
                      >
                        Publish
                      </Button>
                    )}
                    {item.publicationStatus === 'PENDING_REVIEW' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<XCircle className="h-3.5 w-3.5" />}
                        onClick={() => setRejectTarget(item)}
                      >
                        Reject
                      </Button>
                    )}
                    {item.publicationStatus !== 'ARCHIVED' && (
                      <Button
                        size="sm"
                        variant="soft"
                        leftIcon={<Archive className="h-3.5 w-3.5" />}
                        disabled={actionBusy === item._id}
                        onClick={() => handleModerate(item._id, 'archive')}
                      >
                        Archive
                      </Button>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`Create ${TABS.find((t) => t.id === activeTab)?.label.replace(/s$/, '') || 'Record'}`}
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {activeTab !== 'activities' && (
            <Select
              label="Destination"
              value={formState.destinationId}
              onChange={(e) => setFormState((s) => ({ ...s, destinationId: e.target.value }))}
            >
              {destinations.map((d) => (
                <option key={d.id || d._id} value={d.id || d._id}>
                  {d.name} ({d.stateProvince || d.country})
                </option>
              ))}
            </Select>
          )}

          {activeTab === 'activities' && (
            <Input
              label="Activity Key (kebab-case)"
              value={formState.key}
              onChange={(e) => setFormState((s) => ({ ...s, key: e.target.value }))}
              placeholder="e.g. bird-watching"
              required
            />
          )}

          {activeTab !== 'budgets' && (
            <Input
              label={activeTab === 'attractions' || activeTab === 'activities' ? 'Name' : 'Title'}
              value={formState.nameOrTitle}
              onChange={(e) => setFormState((s) => ({ ...s, nameOrTitle: e.target.value }))}
              required
            />
          )}

          {(activeTab === 'attractions' || activeTab === 'activities' || activeTab === 'sample-itineraries') && (
            <Input
              label="Short Summary"
              value={formState.shortDescription}
              onChange={(e) => setFormState((s) => ({ ...s, shortDescription: e.target.value }))}
              required={activeTab === 'attractions'}
            />
          )}

          {activeTab === 'attractions' && (
            <Select
              label="Attraction Category"
              value={formState.category}
              onChange={(e) => setFormState((s) => ({ ...s, category: e.target.value }))}
            >
              {['NATURE', 'HISTORICAL', 'RELIGIOUS', 'CULTURAL', 'ADVENTURE', 'WILDLIFE', 'MUSEUM', 'VIEWPOINT', 'BEACH', 'OTHER'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          )}

          {(activeTab === 'attractions' || activeTab === 'guides' || activeTab === 'sample-itineraries') && (
            <Textarea
              label={activeTab === 'guides' ? 'Guide Content' : 'Detailed Description'}
              rows={4}
              value={formState.descriptionOrContent}
              onChange={(e) => setFormState((s) => ({ ...s, descriptionOrContent: e.target.value }))}
              required
            />
          )}

          {activeTab === 'budgets' && (
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Budget Level"
                value={formState.budgetLevel}
                onChange={(e) => setFormState((s) => ({ ...s, budgetLevel: e.target.value }))}
              >
                <option value="BUDGET">BUDGET</option>
                <option value="MODERATE">MODERATE</option>
                <option value="LUXURY">LUXURY</option>
              </Select>
              <Input
                label="Accommodation / day (INR)"
                type="number"
                value={formState.accommodationEstimate}
                onChange={(e) => setFormState((s) => ({ ...s, accommodationEstimate: e.target.value }))}
              />
              <Input
                label="Food / day (INR)"
                type="number"
                value={formState.foodEstimate}
                onChange={(e) => setFormState((s) => ({ ...s, foodEstimate: e.target.value }))}
              />
              <Input
                label="Local Transport / day (INR)"
                type="number"
                value={formState.localTransportEstimate}
                onChange={(e) => setFormState((s) => ({ ...s, localTransportEstimate: e.target.value }))}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={actionBusy === 'create'}>
              Save Draft
            </Button>
          </div>
        </form>
      </Modal>

      {/* Preview / Provenance Inspection Modal */}
      <Modal
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title="Record Preview & Provenance"
      >
        {previewItem && (
          <div className="space-y-3 text-sm">
            {(previewItem.coverImage?.url || previewItem.imageAssets?.[0]?.url) && (
              <TravelImage
                src={previewItem.coverImage?.url || previewItem.imageAssets?.[0]?.url}
                alt={
                  previewItem.coverImage?.altText ||
                  previewItem.imageAssets?.[0]?.altText ||
                  previewItem.name ||
                  previewItem.title
                }
                caption={previewItem.coverImage?.caption || previewItem.imageAssets?.[0]?.caption}
                attribution={
                  previewItem.coverImage?.attribution || previewItem.imageAssets?.[0]?.attribution
                }
                license={previewItem.coverImage?.license || previewItem.imageAssets?.[0]?.license}
                sourceType={
                  previewItem.coverImage?.sourceType || previewItem.imageAssets?.[0]?.sourceType
                }
                showCaptionBar
                showSourceBadge
                aspect="video"
                className="rounded-control border border-surface-border"
              />
            )}
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-action-primary" />
              <span className="font-semibold text-ink-primary">
                Verification: {previewItem.sourceMetadata?.verificationStatus || 'UNVERIFIED'}
              </span>
            </div>
            <p className="text-ink-secondary">
              Source: {previewItem.sourceMetadata?.sourceName || 'N/A'} (
              {previewItem.sourceMetadata?.sourceType || 'CURATED'})
            </p>
            {previewItem.content && <p className="text-ink-primary whitespace-pre-line">{previewItem.content}</p>}
            {previewItem.description && <p className="text-ink-primary whitespace-pre-line">{previewItem.description}</p>}
            {previewItem.estimationMethod && (
              <p className="text-ink-secondary flex items-center gap-1.5">
                <Compass className="h-4 w-4 text-action-primary" />
                {previewItem.estimationMethod}
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Media Asset Upload Modal */}
      <Modal
        open={mediaUploadOpen}
        onClose={() => setMediaUploadOpen(false)}
        title="Upload & Catalog Image Asset"
      >
        <form onSubmit={handleMediaUploadSubmit} className="space-y-4">
          <Select
            label="Associated Destination (optional)"
            value={mediaForm.destinationId}
            onChange={(e) => setMediaForm((m) => ({ ...m, destinationId: e.target.value }))}
          >
            <option value="">None specified</option>
            {destinations.map((d) => (
              <option key={d.id || d._id} value={d.id || d._id}>
                {d.name} ({d.stateProvince || d.country})
              </option>
            ))}
          </Select>
          <div>
            <label className="text-xs font-medium text-ink-primary block mb-1">
              Image File (JPEG, PNG, WebP up to 5 MB)
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
              required
              className="text-xs text-ink-secondary"
            />
          </div>
          <Input
            label="Alt Text"
            value={mediaForm.altText}
            onChange={(e) => setMediaForm((m) => ({ ...m, altText: e.target.value }))}
            required
          />
          <Input
            label="Caption"
            value={mediaForm.caption}
            onChange={(e) => setMediaForm((m) => ({ ...m, caption: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Source Type"
              value={mediaForm.sourceType}
              onChange={(e) => setMediaForm((m) => ({ ...m, sourceType: e.target.value }))}
            >
              <option value="CURATED_PHOTOGRAPH">Curated Photograph</option>
              <option value="PROVIDER_UPLOAD">Provider Upload</option>
              <option value="AI_GENERATED">AI Generated</option>
            </Select>
            <Input
              label="License"
              value={mediaForm.license}
              onChange={(e) => setMediaForm((m) => ({ ...m, license: e.target.value }))}
              placeholder="e.g. CC BY-SA 4.0"
            />
          </div>
          <Input
            label="Attribution / Creator"
            value={mediaForm.attribution}
            onChange={(e) => setMediaForm((m) => ({ ...m, attribution: e.target.value }))}
          />
          <Input
            label="Original Source URL"
            value={mediaForm.sourceUrl}
            onChange={(e) => setMediaForm((m) => ({ ...m, sourceUrl: e.target.value }))}
            placeholder="https://commons.wikimedia.org/..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMediaUploadOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={actionBusy === 'upload-media'}>
              Upload Asset
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reject Media Modal */}
      <Modal
        open={Boolean(rejectMediaTarget)}
        onClose={() => setRejectMediaTarget(null)}
        title="Reject Media Asset"
      >
        <form onSubmit={handleRejectMediaSubmit} className="space-y-4">
          <Textarea
            label="Moderation Rejection Reason (min 5 characters)"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRejectMediaTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Reject Image
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reject Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Knowledge Record"
      >
        <form onSubmit={handleRejectSubmit} className="space-y-4">
          <Textarea
            label="Rejection Reason (min 5 characters)"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Confirm Rejection
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
