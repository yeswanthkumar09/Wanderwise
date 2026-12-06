import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Compass,
  Landmark,
  MapPin,
  Mountain,
  Route,
  Search,
  Sparkles,
  Store,
  Utensils,
  Wallet,
  Waves,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardSkeleton,
  EmptyState,
  Input,
  TravelImage,
} from '@/components/ui';
import { DestinationCard } from '@/features/destinations/DestinationCard';
import { fetchPublicDestinations } from '@/features/destinations/destinations.api';

const QUICK_CATEGORIES = [
  { key: 'NATURE', label: 'Nature', icon: Compass },
  { key: 'ALPINE', label: 'Mountains', icon: Mountain },
  { key: 'COASTAL', label: 'Coastal', icon: Waves },
  { key: 'CULTURE', label: 'Culture', icon: Landmark },
  { key: 'CULINARY', label: 'Culinary', icon: Utensils },
  { key: 'ADVENTURE', label: 'Adventure', icon: Route },
];

const JOURNEY_STEPS = [
  {
    icon: Compass,
    title: 'Discover Verified Places',
    description:
      'Explore administrator-reviewed destinations with coordinates, seasonal guidance, and transparent estimated daily budgets.',
  },
  {
    icon: Route,
    title: 'Plan & Optimize Itineraries',
    description:
      'Organize day-by-day activities with time-conflict checks, multi-stop route optimization, and interactive maps.',
  },
  {
    icon: Wallet,
    title: 'Split Budgets & Ask AI Copilot',
    description:
      'Track shared expenses in exact currency precision and consult the tool-using AI Travel Copilot with confirmation safety.',
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [featured, setFeatured] = useState([]);
  const [loadingFeatured, setLoadingFeatured] = useState(true);

  useEffect(() => {
    let active = true;
    fetchPublicDestinations({ sort: 'featured', limit: 6 })
      .then((res) => {
        if (!active) return;
        setFeatured(res.data?.items || []);
      })
      .catch(() => {
        if (active) setFeatured([]);
      })
      .finally(() => {
        if (active) setLoadingFeatured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const trimmed = searchTerm.trim();
    navigate(trimmed ? `/discover?q=${encodeURIComponent(trimmed)}` : '/discover');
  };

  return (
    <div className="mx-auto max-w-wide px-4 sm:px-6 lg:px-8 py-10 sm:py-16 space-y-16">
      {/* Travel Hero */}
      <section className="grid gap-10 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-7 space-y-6">
          <Badge tone="sage">Smart Travel Planning &amp; Intelligence</Badge>

          <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.4rem] text-ink-primary leading-[1.06]">
            Plan thoughtful journeys, from discovery to every day on the road.
          </h1>

          <p className="text-base sm:text-lg text-ink-secondary leading-relaxed max-w-2xl">
            Discover curated destinations, build conflict-free itineraries, optimize routes,
            manage shared trip budgets, and plan alongside Wanderwise AI Copilot.
          </p>

          {/* Interactive Destination Search */}
          <form
            onSubmit={handleHeroSearch}
            className="flex flex-col sm:flex-row gap-2.5 max-w-xl pt-1"
          >
            <div className="flex-1">
              <Input
                aria-label="Search destinations"
                placeholder="Where would you like to travel? (e.g. Kyoto, Alpine, India)"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                leftAdornment={<Search className="h-4 w-4" />}
              />
            </div>
            <Button type="submit" size="lg" rightIcon={<ArrowRight className="h-4 w-4" />}>
              Explore Places
            </Button>
          </form>

          {/* Category Quick-Pills */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {QUICK_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              return (
                <Link
                  key={cat.key}
                  to={`/discover?category=${encodeURIComponent(cat.key)}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-surface-card px-3.5 py-1.5 text-xs font-medium text-ink-primary hover:border-action-primary hover:text-action-primary transition-colors"
                >
                  <Icon className="h-3.5 w-3.5 text-action-primary" aria-hidden="true" />
                  <span>{cat.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Visual Editorial Travel Hero Card */}
        <div className="lg:col-span-5">
          {(() => {
            const heroDest =
              featured.find((d) => d.coverImage?.url && d.country === 'India') ||
              featured.find((d) => d.coverImage?.url) ||
              null;
            return (
              <Card radius="lg" elevated className="overflow-hidden" padding="none">
                {heroDest?.coverImage?.url && (
                  <Link to={`/discover/${heroDest.slug}`} className="block relative group">
                    <TravelImage
                      src={heroDest.coverImage.url}
                      alt={heroDest.coverImage.altText || `${heroDest.name} photograph`}
                      sourceType={heroDest.coverImage.sourceType}
                      fallbackTitle={heroDest.name}
                      aspect="video"
                      priority
                      imgClassName="group-hover:scale-[1.02]"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-5 pb-3.5 pt-10 text-white">
                      <p className="text-[11px] uppercase tracking-[0.08em] text-white/85 font-semibold">
                        Featured Destination
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="font-editorial text-lg leading-tight">{heroDest.name}</p>
                        <span className="text-xs text-white/90 inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          {heroDest.stateProvince || heroDest.country}
                        </span>
                      </div>
                    </div>
                  </Link>
                )}
                <div className="bg-gradient-to-br from-action-primary via-action-primary to-[#1D3E35] p-6 sm:p-7 text-ink-inverse space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] opacity-90">
                      <Sparkles className="h-3.5 w-3.5" />
                      Grounded Travel Intelligence
                    </span>
                    <MapPin className="h-4 w-4 opacity-85" aria-hidden="true" />
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="font-editorial text-xl sm:text-2xl leading-snug">
                      Real coordinates, curated guides, and collaborative schedules.
                    </h2>
                    <p className="text-xs sm:text-sm opacity-90 leading-relaxed">
                      Explore place-verified destinations across India and beyond with authentic
                      photography and indicative daily budgets.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <Link
                      to="/discover"
                      className="rounded-control bg-black/25 hover:bg-black/35 border border-white/25 text-white transition-colors p-3 text-xs font-semibold flex items-center justify-between"
                    >
                      <span>Browse Directory</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      to="/auth/register"
                      className="rounded-control bg-surface-elevated hover:bg-surface-soft text-action-primary transition-colors p-3 text-xs font-semibold flex items-center justify-between shadow-soft"
                    >
                      <span>Start Free Trip</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })()}
        </div>
      </section>

      {/* Featured Published Destinations */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
              Curated Destinations
            </p>
            <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
              Featured places to inspire your next trip
            </h2>
          </div>
          <Link
            to="/discover"
            className="text-sm font-semibold text-action-primary hover:underline inline-flex items-center gap-1.5"
          >
            <span>View all destinations</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {loadingFeatured ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : featured.length === 0 ? (
          <EmptyState
            title="Published destinations coming soon"
            description="Administrators are curating destination guides. Browse the marketplace or create your account to start planning custom trips."
            action={
              <Link to="/marketplace">
                <Button variant="secondary">Explore Local Services</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((dest) => (
              <DestinationCard key={dest.id} destination={dest} detailBasePath="/discover" />
            ))}
          </div>
        )}
      </section>

      {/* How Wanderwise Works */}
      <section className="space-y-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            End-to-End Travel Workspace
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            Built for how travelers actually plan
          </h2>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {JOURNEY_STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <Card key={step.title} radius="md">
                <CardHeader
                  title={step.title}
                  action={
                    <div className="h-9 w-9 rounded-control bg-action-secondary/60 text-action-primary flex items-center justify-center">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                  }
                />
                <CardBody className="text-sm text-ink-secondary leading-relaxed">
                  {step.description}
                </CardBody>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Local Services Marketplace & Partner Onboarding */}
      <section className="grid gap-5 md:grid-cols-2">
        <Card radius="md" elevated>
          <CardBody className="p-6 space-y-4">
            <div className="flex items-center gap-2 text-action-primary font-semibold text-sm">
              <Store className="h-4 w-4" />
              <span>Travel Services Marketplace</span>
            </div>
            <h3 className="font-editorial text-2xl text-ink-primary">
              Connect with verified local guides, stays, and experiences
            </h3>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Browse moderated listings with transparent pricing and send direct inquiries or
              non-binding booking requests.
            </p>
            <Link to="/marketplace">
              <Button variant="secondary" rightIcon={<ArrowRight className="h-4 w-4" />}>
                Browse Marketplace
              </Button>
            </Link>
          </CardBody>
        </Card>

        <Card radius="md" elevated>
          <CardBody className="p-6 space-y-4">
            <div className="flex items-center gap-2 text-action-primary font-semibold text-sm">
              <Bot className="h-4 w-4" />
              <span>AI Travel Copilot</span>
            </div>
            <h3 className="font-editorial text-2xl text-ink-primary">
              Personalized trip recommendations with confirmation safety
            </h3>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Sign in to ask our context-aware AI Copilot to evaluate feasibility, analyze budgets,
              and propose itinerary optimizations.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Link to="/auth/register">
                <Button variant="primary" rightIcon={<ArrowRight className="h-4 w-4" />}>
                  Get Started Free
                </Button>
              </Link>
              <Link to="/seller/register">
                <Button variant="soft">Partner With Us</Button>
              </Link>
            </div>
          </CardBody>
        </Card>
      </section>
    </div>
  );
}
