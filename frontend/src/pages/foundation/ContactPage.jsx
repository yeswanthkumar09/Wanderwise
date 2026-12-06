import { Link } from 'react-router-dom';
import { Briefcase, Compass, HelpCircle, Mail, MessageSquare } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';

export function ContactPage() {
  return (
    <div className="mx-auto max-w-wide px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <div className="max-w-2xl space-y-3">
        <Badge tone="sage">Support &amp; Partnerships</Badge>
        <h1 className="font-editorial text-3xl sm:text-4xl text-ink-primary">
          Connect with Wanderwise
        </h1>
        <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
          Whether you are planning a trip, inquiring about a marketplace listing, or onboarding as a
          verified local travel service provider, choose the right channel below.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <Card radius="md">
          <CardHeader
            title="Traveler Support"
            action={<HelpCircle className="h-5 w-5 text-action-primary" />}
          />
          <CardBody className="space-y-4 text-sm text-ink-secondary">
            <p>Questions about trips, itineraries, or account recovery? Sign in to access your workspace.</p>
            <Link to="/auth/login">
              <Button variant="secondary" size="sm">
                Sign In to Workspace
              </Button>
            </Link>
          </CardBody>
        </Card>

        <Card radius="md">
          <CardHeader
            title="Local Service Partners"
            action={<Briefcase className="h-5 w-5 text-action-primary" />}
          />
          <CardBody className="space-y-4 text-sm text-ink-secondary">
            <p>Offer tours, stays, or regional transport? Apply for a verified Seller account.</p>
            <Link to="/seller/register">
              <Button variant="primary" size="sm">
                Partner Registration
              </Button>
            </Link>
          </CardBody>
        </Card>

        <Card radius="md">
          <CardHeader
            title="Editorial & Listings"
            action={<Mail className="h-5 w-5 text-action-primary" />}
          />
          <CardBody className="space-y-4 text-sm text-ink-secondary">
            <p>Browse published destinations and moderated local experiences anytime.</p>
            <div className="flex flex-wrap gap-2">
              <Link to="/discover">
                <Button variant="soft" size="sm" leftIcon={<Compass className="h-3.5 w-3.5" />}>
                  Discover
                </Button>
              </Link>
              <Link to="/marketplace">
                <Button variant="soft" size="sm" leftIcon={<MessageSquare className="h-3.5 w-3.5" />}>
                  Marketplace
                </Button>
              </Link>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
