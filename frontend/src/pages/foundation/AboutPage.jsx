import { Link } from 'react-router-dom';
import { ArrowRight, Compass, Route, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';

export function AboutPage() {
  return (
    <div className="mx-auto max-w-wide px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      <div className="max-w-3xl space-y-4">
        <Badge tone="sage">About Wanderwise</Badge>
        <h1 className="font-editorial text-3xl sm:text-5xl text-ink-primary leading-tight">
          Transparent, intelligent travel planning built around real journeys.
        </h1>
        <p className="text-base sm:text-lg text-ink-secondary leading-relaxed">
          Wanderwise brings together administrator-reviewed destination guides, multi-day
          collaborative itineraries, route &amp; feasibility intelligence, shared expense
          tracking, and an AI Travel Copilot grounded in verified platform data.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: Compass,
            title: 'Verified Discovery',
            body: 'Published destinations carry transparent provenance, seasonal context, and honest indicative daily budget ranges.',
          },
          {
            icon: Route,
            title: 'Itineraries & Routes',
            body: 'Plan day-by-day schedules with conflict detection, interactive maps, and multi-stop route optimization.',
          },
          {
            icon: Wallet,
            title: 'Shared Budgets',
            body: 'Track group expenses in minor-unit precision, split costs fairly, and record settlements cleanly.',
          },
          {
            icon: ShieldCheck,
            title: 'Safety by Design',
            body: 'Estimates are always labeled, and write actions proposed by the AI Copilot require explicit user confirmation.',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title} radius="md">
              <CardHeader
                title={item.title}
                action={<Icon className="h-5 w-5 text-action-primary" />}
              />
              <CardBody className="text-sm text-ink-secondary leading-relaxed">
                {item.body}
              </CardBody>
            </Card>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-3">
        <Link to="/discover">
          <Button variant="primary" rightIcon={<ArrowRight className="h-4 w-4" />}>
            Explore Destinations
          </Button>
        </Link>
        <Link to="/auth/register">
          <Button variant="secondary" leftIcon={<Sparkles className="h-4 w-4" />}>
            Create Traveler Account
          </Button>
        </Link>
      </div>
    </div>
  );
}
