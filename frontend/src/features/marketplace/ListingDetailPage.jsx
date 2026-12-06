import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  CalendarCheck,
  Check,
  Clock,
  Info,
  MapPin,
  MessageSquare,
  Users,
  X,
} from 'lucide-react';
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
  TravelImage,
} from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';
import { AddToTripModal } from '@/features/trips/AddToTripModal';
import {
  CATEGORY_LABELS,
  PRICING_UNIT_LABELS,
  createListingBookingRequest,
  createListingInquiry,
  fetchMarketplaceListingBySlug,
} from './marketplace.api';
import { formatGroupCapacity, getEffectiveGroupBounds } from './marketplace.utils';

export function ListingDetailPage({ backTo = '/marketplace' }) {
  const { slug } = useParams();
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const isAuthenticated = status === 'authenticated' && Boolean(user);
  const isCustomer = isAuthenticated && user?.role === 'CUSTOMER';

  const [listing, setListing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Inquiry form state
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sendingInquiry, setSendingInquiry] = useState(false);
  const [inquiryFeedback, setInquiryFeedback] = useState({ type: '', text: '' });

  // Booking request form state
  const [bookingOpen, setBookingOpen] = useState(false);
  const [requestedDate, setRequestedDate] = useState('');
  const [requestedEndDate, setRequestedEndDate] = useState('');
  const [departureScheduleId, setDepartureScheduleId] = useState('');
  const [requestedGroupSize, setRequestedGroupSize] = useState('2');
  const [customerMessage, setCustomerMessage] = useState('');
  const [sendingBooking, setSendingBooking] = useState(false);
  const [bookingFeedback, setBookingFeedback] = useState({ type: '', text: '' });
  const [addToTripOpen, setAddToTripOpen] = useState(false);

  const loadListing = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchMarketplaceListingBySlug(slug);
      const item = res.data?.listing || res.data || null;
      setListing(item);
      if (item?.groupCapacity?.min) {
        setRequestedGroupSize(String(item.groupCapacity.min));
      }
      if (item?.packageDetails?.departureSchedules?.length > 0) {
        setDepartureScheduleId(item.packageDetails.departureSchedules[0].scheduleId || '');
      }
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load listing details.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadListing();
  }, [loadListing]);

  const handleInquirySubmit = async (e) => {
    e.preventDefault();
    if (!listing) return;
    setSendingInquiry(true);
    setInquiryFeedback({ type: '', text: '' });
    try {
      await createListingInquiry(listing.id, {
        subject: subject.trim(),
        message: message.trim(),
      });
      setSubject('');
      setMessage('');
      setInquiryOpen(false);
      setInquiryFeedback({
        type: 'success',
        text: 'Your inquiry has been sent to the provider. Track replies under My Inquiries.',
      });
    } catch (error) {
      setInquiryFeedback({
        type: 'error',
        text: error.message || 'Unable to send inquiry.',
      });
    } finally {
      setSendingInquiry(false);
    }
  };

  const handleBookingSubmit = async (e) => {
    e.preventDefault();
    if (!listing) return;
    setSendingBooking(true);
    setBookingFeedback({ type: '', text: '' });
    try {
      await createListingBookingRequest(listing.id, {
        ...(listing.packageDetails?.packageType === 'FIXED_DEPARTURE'
          ? { departureScheduleId }
          : { requestedDate, ...(requestedEndDate ? { requestedEndDate } : {}) }),
        requestedGroupSize: Number(requestedGroupSize),
        customerMessage: customerMessage.trim(),
      });
      setCustomerMessage('');
      setBookingOpen(false);
      setBookingFeedback({
        type: 'success',
        text: 'Booking request submitted (Status: PENDING). This request is awaiting provider response and does not process payment or confirm a reservation.',
      });
    } catch (error) {
      setBookingFeedback({
        type: 'error',
        text: error.message || 'Unable to submit booking request.',
      });
    } finally {
      setSendingBooking(false);
    }
  };

  if (loading) return <LoadingState count={4} />;
  if (errorMsg || !listing) {
    return (
      <ErrorState
        title="Service listing unavailable"
        description={errorMsg || 'This listing may have been unpublished or removed.'}
        onRetry={loadListing}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to={backTo}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-action-primary hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Marketplace</span>
      </Link>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-6">
          <TravelImage
            src={listing.coverImage?.url}
            alt={listing.coverImage?.altText || listing.title}
            caption={listing.coverImage?.caption}
            attribution={listing.coverImage?.attribution}
            license={listing.coverImage?.license}
            sourceType={listing.coverImage?.sourceType}
            aspect="video"
            priority
            showSourceBadge={Boolean(listing.coverImage?.url)}
            showCaptionBar={Boolean(listing.coverImage?.url)}
            className="rounded-panel border border-surface-border"
          />

          {listing.gallery?.length > 0 && (
            <div className="grid gap-3 grid-cols-2 sm:grid-cols-3">
              {listing.gallery.map((g, i) => (
                <TravelImage
                  key={`${g.publicId}-${i}`}
                  src={g.url}
                  alt={g.altText || `${listing.title} photo ${i + 1}`}
                  caption={g.caption}
                  aspect="video"
                  showCaptionBar={Boolean(g.caption)}
                  className="rounded-control border border-surface-border"
                />
              ))}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">
                {CATEGORY_LABELS[listing.category] || listing.category}
              </Badge>
              <Badge tone={listing.pricing?.pricingType === 'FIXED' ? 'success' : 'warning'}>
                {listing.pricing?.pricingType === 'FIXED' ? 'Fixed Pricing' : 'Estimated Pricing'}
              </Badge>
            </div>
            <h1 className="font-editorial text-3xl sm:text-4xl text-ink-primary">
              {listing.title}
            </h1>
            <p className="text-sm text-ink-secondary flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4 text-action-primary" />
                {listing.serviceLocation?.city}
                {listing.serviceLocation?.state ? `, ${listing.serviceLocation.state}` : ''},{' '}
                {listing.serviceLocation?.country}
              </span>
              {listing.serviceDuration?.value && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-4 w-4 text-action-primary" />
                  {listing.serviceDuration.value} {listing.serviceDuration.unit?.toLowerCase()}
                </span>
              )}
              {(() => {
                const capacityLabel = formatGroupCapacity(
                  listing.groupCapacity,
                  listing.packageDetails?.groupSize
                );
                if (!capacityLabel) return null;
                return (
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-4 w-4 text-action-primary" />
                    {capacityLabel}
                  </span>
                );
              })()}
            </p>
          </div>

          <Card radius="md">
            <CardHeader title="Service Overview" />
            <CardBody className="space-y-4 text-sm text-ink-primary leading-relaxed">
              <p className="font-medium text-ink-primary">{listing.shortDescription}</p>
              <p className="whitespace-pre-line text-ink-secondary">{listing.detailedDescription}</p>
              {listing.serviceLocation?.meetingPoint && (
                <p className="text-xs text-ink-secondary">
                  <strong>Meeting Point:</strong> {listing.serviceLocation.meetingPoint}
                </p>
              )}
            </CardBody>
          </Card>

          {listing.packageDetails && (
            <Card radius="md">
              <CardHeader
                title="Travel Package Details & Itinerary"
                action={
                  <Badge tone="sage">
                    {listing.packageDetails.packageType === 'FIXED_DEPARTURE'
                      ? 'Fixed Departure'
                      : 'Flexible Dates'}{' '}
                    • {listing.packageDetails.durationDays}D / {listing.packageDetails.durationNights}N
                  </Badge>
                }
              />
              <CardBody className="space-y-4 text-sm">
                {listing.packageDetails.packageType === 'FIXED_DEPARTURE' &&
                  listing.packageDetails.departureSchedules?.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                        Listed Departure Schedules
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {listing.packageDetails.departureSchedules.map((s) => (
                          <div
                            key={s.scheduleId}
                            className="rounded-control border border-surface-border bg-surface-bg p-3 text-xs"
                          >
                            <p className="font-semibold text-ink-primary">
                              {String(s.startDate).slice(0, 10)} → {String(s.endDate).slice(0, 10)}
                            </p>
                            <p className="text-ink-secondary">
                              Provider-declared capacity: {s.minGroupSize || 1}–{s.capacity} travelers
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {listing.packageDetails.packageType === 'FLEXIBLE' && (
                  <div className="rounded-control border border-surface-border bg-surface-bg p-3 text-xs text-ink-secondary">
                    <strong className="text-ink-primary">Flexible-Date Policy:</strong> Minimum{' '}
                    {listing.packageDetails.flexibleDatePolicy?.minAdvanceDays ?? 2} day(s) advance
                    notice. Requested dates are subject to provider review.
                    {listing.packageDetails.flexibleDatePolicy?.notes && (
                      <span> {listing.packageDetails.flexibleDatePolicy.notes}</span>
                    )}
                  </div>
                )}

                {listing.packageDetails.itinerary?.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                      Day-by-Day Package Itinerary
                    </p>
                    <div className="space-y-2.5">
                      {listing.packageDetails.itinerary.map((day) => (
                        <div
                          key={day.dayNumber}
                          className="rounded-control border border-surface-border bg-surface-bg p-3.5 space-y-2"
                        >
                          <p className="font-semibold text-ink-primary">
                            Day {day.dayNumber}: {day.title}
                          </p>
                          {day.description && (
                            <p className="text-xs text-ink-secondary">{day.description}</p>
                          )}
                          {day.activities?.length > 0 && (
                            <p className="text-xs text-ink-primary">
                              Activities: {day.activities.join(' • ')}
                            </p>
                          )}
                          {day.images?.length > 0 && (
                            <div className="grid gap-2 sm:grid-cols-2 pt-1">
                              {day.images.map((img, i) => (
                                <TravelImage
                                  key={`${img.publicId}-${i}`}
                                  src={img.url}
                                  alt={img.altText || `Day ${day.dayNumber} photo ${i + 1}`}
                                  caption={img.caption}
                                  showCaptionBar={Boolean(img.caption)}
                                  aspect="video"
                                  className="rounded-control border border-surface-border"
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(listing.packageDetails.accommodationImages?.length > 0 ||
                  listing.packageDetails.activityImages?.length > 0) && (
                  <div className="space-y-4 pt-3 border-t border-surface-border">
                    {listing.packageDetails.accommodationImages?.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                          Provider Accommodation Photos
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-3">
                          {listing.packageDetails.accommodationImages.map((img, i) => (
                            <TravelImage
                              key={`${img.publicId}-${i}`}
                              src={img.url}
                              alt={img.altText || `Accommodation photo ${i + 1}`}
                              caption={img.caption}
                              showCaptionBar={Boolean(img.caption)}
                              aspect="video"
                              className="rounded-control border border-surface-border"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {listing.packageDetails.activityImages?.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                          Provider Activity Photos
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-3">
                          {listing.packageDetails.activityImages.map((img, i) => (
                            <TravelImage
                              key={`${img.publicId}-${i}`}
                              src={img.url}
                              alt={img.altText || `Activity photo ${i + 1}`}
                              caption={img.caption}
                              showCaptionBar={Boolean(img.caption)}
                              aspect="video"
                              className="rounded-control border border-surface-border"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {(listing.packageDetails.accommodationDetails ||
                  listing.packageDetails.transportationDetails) && (
                  <div className="grid gap-3 sm:grid-cols-2 text-xs text-ink-secondary pt-2 border-t border-surface-border">
                    {listing.packageDetails.accommodationDetails && (
                      <p>
                        <strong className="text-ink-primary">Accommodation:</strong>{' '}
                        {listing.packageDetails.accommodationDetails}
                      </p>
                    )}
                    {listing.packageDetails.transportationDetails && (
                      <p>
                        <strong className="text-ink-primary">Transportation:</strong>{' '}
                        {listing.packageDetails.transportationDetails}
                      </p>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          {(listing.includedServices?.length > 0 || listing.excludedServices?.length > 0) && (
            <div className="grid gap-5 sm:grid-cols-2">
              <Card radius="md">
                <CardHeader title="What Is Included" />
                <CardBody>
                  {listing.includedServices?.length ? (
                    <ul className="space-y-2 text-sm">
                      {listing.includedServices.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-ink-primary">
                          <Check className="h-4 w-4 text-semantic-success shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-ink-secondary">No inclusions listed.</p>
                  )}
                </CardBody>
              </Card>

              <Card radius="md">
                <CardHeader title="Not Included" />
                <CardBody>
                  {listing.excludedServices?.length ? (
                    <ul className="space-y-2 text-sm">
                      {listing.excludedServices.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-ink-secondary">
                          <X className="h-4 w-4 text-semantic-error shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-ink-secondary">No exclusions listed.</p>
                  )}
                </CardBody>
              </Card>
            </div>
          )}

          {(listing.requirements?.length > 0 ||
            listing.importantInformation ||
            listing.cancellationInformation) && (
            <Card radius="md">
              <CardHeader title="Requirements & Policies" />
              <CardBody className="space-y-3 text-sm text-ink-secondary">
                {listing.requirements?.length > 0 && (
                  <div>
                    <p className="font-semibold text-ink-primary text-xs uppercase tracking-wide mb-1">
                      Traveler Requirements
                    </p>
                    <ul className="list-disc pl-5 space-y-1">
                      {listing.requirements.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {listing.importantInformation && (
                  <p>
                    <strong className="text-ink-primary">Important Information:</strong>{' '}
                    {listing.importantInformation}
                  </p>
                )}
                {listing.cancellationInformation && (
                  <p>
                    <strong className="text-ink-primary">Cancellation Policy:</strong>{' '}
                    {listing.cancellationInformation}
                  </p>
                )}
              </CardBody>
            </Card>
          )}
        </div>

        <aside className="lg:col-span-4 space-y-5">
          <Card radius="md" className="p-5 space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                {listing.pricing?.pricingType === 'FIXED' ? 'Fixed Service Rate' : 'Estimated Rate'}
              </p>
              <p className="font-editorial text-3xl text-ink-primary mt-1">
                {listing.pricing?.currency} {listing.pricing?.amount}{' '}
                <span className="text-sm font-sans font-normal text-ink-secondary">
                  {PRICING_UNIT_LABELS[listing.pricing?.unit] || ''}
                </span>
              </p>
              {listing.pricing?.description && (
                <p className="text-xs text-ink-secondary mt-1">{listing.pricing.description}</p>
              )}
            </div>

            <div className="rounded-control bg-surface-bg border border-surface-border p-3 text-xs text-ink-secondary flex items-start gap-2">
              <Info className="h-4 w-4 text-action-primary shrink-0 mt-0.5" />
              <span>
                Booking requests coordinate provider availability only. No online payment is
                collected and submitting or accepting a request is not a confirmed reservation.
              </span>
            </div>

            {inquiryFeedback.text && (
              <p
                className={`rounded-control px-3 py-2 text-xs font-medium ${
                  inquiryFeedback.type === 'success'
                    ? 'bg-semantic-success-bg text-semantic-success'
                    : 'bg-semantic-error-bg text-semantic-error'
                }`}
              >
                {inquiryFeedback.text}
              </p>
            )}

            {bookingFeedback.text && (
              <p
                className={`rounded-control px-3 py-2 text-xs font-medium ${
                  bookingFeedback.type === 'success'
                    ? 'bg-semantic-success-bg text-semantic-success'
                    : 'bg-semantic-error-bg text-semantic-error'
                }`}
              >
                {bookingFeedback.text}
              </p>
            )}

            {isCustomer ? (
              <div className="space-y-3">
                <Button
                  type="button"
                  variant="primary"
                  className="w-full"
                  leftIcon={<CalendarCheck className="h-4 w-4" />}
                  onClick={() => {
                    setBookingOpen((v) => !v);
                    setInquiryOpen(false);
                  }}
                >
                  Request Booking
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  leftIcon={<MessageSquare className="h-4 w-4" />}
                  onClick={() => {
                    setInquiryOpen((v) => !v);
                    setBookingOpen(false);
                  }}
                >
                  Ask Provider a Question
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={() => setAddToTripOpen(true)}
                >
                  Add to Trip Itinerary
                </Button>
                <AddToTripModal
                  open={addToTripOpen}
                  onClose={() => setAddToTripOpen(false)}
                  sourceType="LISTING"
                  item={listing}
                />

                {bookingOpen && (
                  <form
                    onSubmit={handleBookingSubmit}
                    className="space-y-3 pt-3 border-t border-surface-border"
                  >
                    {listing.packageDetails?.packageType === 'FIXED_DEPARTURE' &&
                    listing.packageDetails?.departureSchedules?.length > 0 ? (
                      <Select
                        label="Select Departure Schedule"
                        value={departureScheduleId}
                        onChange={(e) => setDepartureScheduleId(e.target.value)}
                        options={listing.packageDetails.departureSchedules.map((s) => ({
                          value: s.scheduleId,
                          label: `${String(s.startDate).slice(0, 10)} → ${String(s.endDate).slice(0, 10)} (cap ${s.capacity})`,
                        }))}
                      />
                    ) : (
                      <>
                        <Input
                          label="Requested Date"
                          type="date"
                          required
                          value={requestedDate}
                          onChange={(e) => setRequestedDate(e.target.value)}
                        />
                        {listing.packageDetails?.packageType === 'FLEXIBLE' && (
                          <Input
                            label="Requested End Date (optional)"
                            type="date"
                            value={requestedEndDate}
                            onChange={(e) => setRequestedEndDate(e.target.value)}
                          />
                        )}
                      </>
                    )}
                    {(() => {
                      const bounds = getEffectiveGroupBounds(
                        listing.groupCapacity,
                        listing.packageDetails?.groupSize
                      );
                      return (
                        <Input
                          label="Group Size"
                          type="number"
                          min={bounds.min ?? 1}
                          max={bounds.max ?? undefined}
                          required
                          value={requestedGroupSize}
                          onChange={(e) => setRequestedGroupSize(e.target.value)}
                        />
                      );
                    })()}
                    <Textarea
                      label="Notes for Provider (optional)"
                      rows={3}
                      value={customerMessage}
                      onChange={(e) => setCustomerMessage(e.target.value)}
                      placeholder="Preferred timing, accessibility needs, or pickup notes."
                    />
                    <Button type="submit" variant="primary" className="w-full" loading={sendingBooking}>
                      Submit Booking Request
                    </Button>
                  </form>
                )}

                {inquiryOpen && (
                  <form
                    onSubmit={handleInquirySubmit}
                    className="space-y-3 pt-3 border-t border-surface-border"
                  >
                    <Input
                      label="Inquiry Subject"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Question about timing or gear"
                    />
                    <Textarea
                      label="Your Message"
                      required
                      rows={3}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Ask the provider about logistics (min 10 characters)."
                    />
                    <Button type="submit" variant="primary" className="w-full" loading={sendingInquiry}>
                      Send Inquiry
                    </Button>
                  </form>
                )}
              </div>
            ) : !isAuthenticated ? (
              <div className="space-y-2">
                <Link to="/auth/login" className="block">
                  <Button variant="primary" className="w-full">
                    Sign In as Traveler to Request
                  </Button>
                </Link>
                <p className="text-xs text-ink-secondary text-center">
                  Sign in with a Customer account to send inquiries or booking requests.
                </p>
              </div>
            ) : (
              <p className="text-xs text-ink-secondary rounded-control bg-surface-bg p-3 border border-surface-border">
                Signed in as {user?.role}. Customer inquiry and booking request submission is
                available to Customer accounts.
              </p>
            )}
          </Card>

          {listing.seller && (
            <Card radius="md" className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  Verified Service Provider
                </p>
                {listing.seller.verified && (
                  <Badge tone="success">
                    <span className="inline-flex items-center gap-1">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-3">
                {listing.seller.logo?.url && (
                  <img
                    src={listing.seller.logo.url}
                    alt={listing.seller.businessName}
                    className="h-12 w-12 rounded-control object-cover border border-surface-border"
                  />
                )}
                <div>
                  <h3 className="font-semibold text-ink-primary">
                    {listing.seller.businessName}
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    {listing.seller.city}, {listing.seller.country}
                  </p>
                </div>
              </div>
              {listing.seller.businessDescription && (
                <p className="text-xs text-ink-secondary line-clamp-3">
                  {listing.seller.businessDescription}
                </p>
              )}
              <Link
                to={`/marketplace/sellers/${listing.seller.sellerId}`}
                className="inline-block text-xs font-semibold text-action-primary hover:underline"
              >
                View Provider Profile →
              </Link>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
