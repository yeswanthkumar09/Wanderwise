import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Globe, Languages, MapPin } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  LoadingState,
} from '@/components/ui';
import { CATEGORY_LABELS, fetchPublicSellerProfile } from './marketplace.api';

export function PublicSellerProfilePage() {
  const { sellerId } = useParams();
  const [seller, setSeller] = useState(null);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadSeller = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const profileRes = await fetchPublicSellerProfile(sellerId);
      const payload = profileRes.data || {};
      setSeller(payload.seller || payload || null);
      setListings(payload.listings || []);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to load provider profile.');
    } finally {
      setLoading(false);
    }
  }, [sellerId]);

  useEffect(() => {
    loadSeller();
  }, [loadSeller]);

  if (loading) return <LoadingState count={3} />;
  if (errorMsg || !seller) {
    return (
      <ErrorState
        title="Provider profile unavailable"
        description={errorMsg || 'This provider is not currently verified or active.'}
        onRetry={loadSeller}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to="/marketplace"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-action-primary hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Marketplace</span>
      </Link>

      <Card radius="md" className="overflow-hidden p-0">
        {seller.coverImage?.url && (
          <img
            src={seller.coverImage.url}
            alt={seller.businessName}
            className="h-48 w-full object-cover border-b border-surface-border"
          />
        )}
        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {seller.logo?.url && (
                <img
                  src={seller.logo.url}
                  alt={seller.businessName}
                  className="h-16 w-16 rounded-control object-cover border border-surface-border"
                />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-editorial text-2xl sm:text-3xl text-ink-primary">
                    {seller.businessName}
                  </h1>
                  {seller.verified && (
                    <Badge tone="success">
                      <span className="inline-flex items-center gap-1">
                        <BadgeCheck className="h-3.5 w-3.5" />
                        Verified Provider
                      </span>
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-ink-secondary flex items-center gap-1 mt-1">
                  <MapPin className="h-3.5 w-3.5 text-action-primary" />
                  <span>
                    {seller.city}
                    {seller.state ? `, ${seller.state}` : ''}, {seller.country}
                  </span>
                </p>
              </div>
            </div>

            {seller.website && (
              <a
                href={seller.website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-action-primary hover:underline"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Provider Website</span>
              </a>
            )}
          </div>

          <p className="text-sm text-ink-secondary leading-relaxed">{seller.businessDescription}</p>

          <div className="flex flex-wrap gap-4 text-xs text-ink-secondary pt-2 border-t border-surface-border">
            {seller.supportedRegions?.length > 0 && (
              <span>
                <strong>Regions:</strong> {seller.supportedRegions.join(', ')}
              </span>
            )}
            {seller.languages?.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <Languages className="h-3.5 w-3.5" />
                {seller.languages.join(', ')}
              </span>
            )}
          </div>
        </div>
      </Card>

      <Card radius="md">
        <CardHeader title={`Published Services by ${seller.businessName}`} />
        <CardBody>
          {listings.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {listings.map((item) => (
                <Card key={item.id} radius="md" className="p-4 flex flex-col justify-between gap-3">
                  <div>
                    <Badge tone="neutral">
                      {CATEGORY_LABELS[item.category] || item.category}
                    </Badge>
                    <h2 className="font-semibold text-ink-primary mt-2">{item.title}</h2>
                    <p className="text-xs text-ink-secondary mt-1 line-clamp-2">
                      {item.shortDescription}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-surface-border">
                    <span className="text-sm font-bold text-ink-primary">
                      {item.pricing?.currency} {item.pricing?.amount}
                    </span>
                    <Link to={`/marketplace/${item.slug}`}>
                      <Button variant="secondary">Inspect</Button>
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <p className="text-sm text-ink-secondary">No published listings currently available.</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
