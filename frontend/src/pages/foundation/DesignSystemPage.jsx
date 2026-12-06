import { useState } from 'react';
import { Compass, MapPin, Search, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Select,
  Textarea,
  ThemeToggle,
} from '@/components/ui';
import { WANDERWISE_TOKENS } from '@/styles/tokens';

const LIGHT_SWATCHES = [
  { name: 'Forest Green', hex: WANDERWISE_TOKENS.colors.light.forestGreen },
  { name: 'Pine Green', hex: WANDERWISE_TOKENS.colors.light.pineGreen },
  { name: 'Sage', hex: WANDERWISE_TOKENS.colors.light.sage },
  { name: 'Warm Ivory', hex: WANDERWISE_TOKENS.colors.light.warmIvory },
  { name: 'Warm Sand', hex: WANDERWISE_TOKENS.colors.light.warmSand },
  { name: 'Terracotta', hex: WANDERWISE_TOKENS.colors.light.terracotta },
  { name: 'Charcoal', hex: WANDERWISE_TOKENS.colors.light.charcoal },
  { name: 'Muted Gray Green', hex: WANDERWISE_TOKENS.colors.light.mutedGrayGreen },
  { name: 'Soft Border', hex: WANDERWISE_TOKENS.colors.light.softBorder },
];

const DARK_SWATCHES = [
  { name: 'Main Background', hex: WANDERWISE_TOKENS.colors.dark.mainBackground },
  { name: 'Sidebar', hex: WANDERWISE_TOKENS.colors.dark.sidebar },
  { name: 'Card', hex: WANDERWISE_TOKENS.colors.dark.card },
  { name: 'Elevated Card', hex: WANDERWISE_TOKENS.colors.dark.elevatedCard },
  { name: 'Primary Green', hex: WANDERWISE_TOKENS.colors.dark.primaryGreen },
  { name: 'Secondary Green', hex: WANDERWISE_TOKENS.colors.dark.secondaryGreen },
  { name: 'Primary Text', hex: WANDERWISE_TOKENS.colors.dark.primaryText },
  { name: 'Secondary Text', hex: WANDERWISE_TOKENS.colors.dark.secondaryText },
  { name: 'Accent', hex: WANDERWISE_TOKENS.colors.dark.accent },
];

const SEMANTIC_SWATCHES = [
  { name: 'Success', hex: WANDERWISE_TOKENS.colors.semantic.success, tone: 'success' },
  { name: 'Warning', hex: WANDERWISE_TOKENS.colors.semantic.warning, tone: 'warning' },
  { name: 'Error', hex: WANDERWISE_TOKENS.colors.semantic.error, tone: 'error' },
  { name: 'Information', hex: WANDERWISE_TOKENS.colors.semantic.info, tone: 'info' },
];

export function DesignSystemPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailSuccess, setEmailSuccess] = useState('');
  const [viewState, setViewState] = useState('empty');

  const handleValidateSample = (event) => {
    event.preventDefault();
    if (!email.includes('@')) {
      setEmailError('Please enter a valid email address.');
      setEmailSuccess('');
      return;
    }
    setEmailError('');
    setEmailSuccess('Format verified locally (no network call in foundation phase).');
  };

  return (
    <div className="mx-auto max-w-wide px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-surface-border pb-8">
        <div className="space-y-3 max-w-2xl">
          <Badge tone="accent">Design System Demonstration</Badge>
          <h1 className="font-editorial text-3xl sm:text-4xl text-ink-primary">
            Wanderwise Visual Identity &amp; Component Foundations
          </h1>
          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
            Centralized tokens, editorial serif + humanist sans typography, accessible
            controls, semantic status states, and persistent Light / Dark / System theming.
          </p>
        </div>
        <div className="flex flex-col items-start md:items-end gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Active Theme Mode
          </span>
          <ThemeToggle />
        </div>
      </div>

      {/* Color Palettes */}
      <section className="space-y-6">
        <h2 className="font-editorial text-2xl text-ink-primary">Color Tokens</h2>

        <div className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            Light Palette
          </h3>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
            {LIGHT_SWATCHES.map((swatch) => (
              <Card key={swatch.name} radius="sm" padding="sm" className="space-y-2.5">
                <div
                  className="h-12 w-full rounded-[10px] border border-surface-border"
                  style={{ backgroundColor: swatch.hex }}
                />
                <div>
                  <p className="text-xs font-semibold text-ink-primary">{swatch.name}</p>
                  <p className="text-xs font-mono text-ink-secondary">{swatch.hex}</p>
                </div>
              </Card>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            Dark Palette
          </h3>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
            {DARK_SWATCHES.map((swatch) => (
              <Card key={swatch.name} radius="sm" padding="sm" className="space-y-2.5">
                <div
                  className="h-12 w-full rounded-[10px] border border-surface-border"
                  style={{ backgroundColor: swatch.hex }}
                />
                <div>
                  <p className="text-xs font-semibold text-ink-primary">{swatch.name}</p>
                  <p className="text-xs font-mono text-ink-secondary">{swatch.hex}</p>
                </div>
              </Card>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            Semantic Status Tokens
          </h3>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            {SEMANTIC_SWATCHES.map((swatch) => (
              <Card key={swatch.name} radius="sm" padding="sm" className="space-y-2.5">
                <div
                  className="h-10 w-full rounded-[10px]"
                  style={{ backgroundColor: swatch.hex }}
                />
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-ink-primary">{swatch.name}</p>
                    <p className="text-xs font-mono text-ink-secondary">{swatch.hex}</p>
                  </div>
                  <Badge tone={swatch.tone}>{swatch.name}</Badge>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Typography */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl text-ink-primary">Typography Scale</h2>
        <Card radius="md" className="space-y-5">
          <div className="border-b border-surface-border pb-4">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
              DM Serif Display — Editorial &amp; Destination Headings
            </span>
            <p className="font-editorial text-3xl sm:text-4xl text-ink-primary mt-1">
              Kyoto Autumn Ridge &amp; Inland Sea Traverse
            </p>
          </div>
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
              Manrope — Interfaces, Navigation, Forms &amp; Tables
            </span>
            <p className="text-base text-ink-primary">
              Body Copy (15px–16px): Designed for scannable itinerary days, budget estimates,
              and collaborative decision-making across desktop and mobile viewports.
            </p>
            <p className="text-xs text-ink-secondary">
              Caption / Helper (12px–13px): Estimated figures are always labeled distinctly
              from confirmed bookings.
            </p>
          </div>
        </Card>
      </section>

      {/* Buttons & Inputs */}
      <section className="grid gap-6 lg:grid-cols-2">
        <Card radius="md">
          <CardHeader
            title="Button Variants"
            subtitle="12px radius, 44-48px height, visible focus indicators"
          />
          <CardBody className="space-y-5">
            <div className="flex flex-wrap gap-3">
              <Button variant="primary">Primary Action</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="soft">Soft Sage</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="ghost">Ghost</Button>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button size="lg" leftIcon={<Compass className="h-4 w-4" />}>
                Large 48px Button
              </Button>
              <Button loading>Saving</Button>
              <Button disabled>Disabled</Button>
            </div>
          </CardBody>
          <CardFooter>
            <span className="text-xs text-ink-secondary">
              Accessible Modal Demonstration
            </span>
            <Button variant="secondary" onClick={() => setModalOpen(true)}>
              Open Sample Modal
            </Button>
          </CardFooter>
        </Card>

        <Card radius="md">
          <CardHeader
            title="Form Controls & Validation"
            subtitle="12px radius, explicit labels, helper text, and error feedback"
          />
          <CardBody>
            <form onSubmit={handleValidateSample} className="space-y-4" noValidate>
              <Input
                label="Destination Search"
                placeholder="Search regions, towns, or climates"
                leftAdornment={<Search className="h-4 w-4" />}
                helperText="Uses centralized input styling and keyboard focus rings."
              />

              <Input
                label="Notification Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="traveler@example.com"
                error={emailError}
                success={emailSuccess}
              />

              <Select
                label="Travel Pace Preference"
                defaultValue="balanced"
                options={[
                  { value: 'relaxed', label: 'Relaxed (1-2 anchors per day)' },
                  { value: 'balanced', label: 'Balanced (2-3 anchors per day)' },
                  { value: 'immersive', label: 'Immersive (full-day exploration)' },
                ]}
              />

              <Textarea
                label="Trip Notes"
                rows={3}
                placeholder="Capture dietary notes, mobility constraints, or seasonal goals..."
              />

              <Button type="submit" variant="primary">
                Test Client Validation
              </Button>
            </form>
          </CardBody>
        </Card>
      </section>

      {/* Cards & Honest Data Rules */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl text-ink-primary">
          Card Foundations &amp; State Feedback
        </h2>
        <div className="grid gap-5 md:grid-cols-3">
          <Card radius="sm" interactive>
            <CardHeader
              title="Destination Card Pattern"
              subtitle="Clean metadata without fabricated ratings"
              action={<Badge tone="sage">Verified Guide</Badge>}
            />
            <CardBody className="space-y-2 text-ink-secondary">
              <p className="flex items-center gap-1.5 text-ink-primary font-medium">
                <MapPin className="h-4 w-4 text-action-primary" />
                Region &amp; Seasonality Only
              </p>
              <p>
                Destination cards omit synthetic star scores or invented review counts until
                backed by real verified user records.
              </p>
            </CardBody>
          </Card>

          <Card radius="md" interactive>
            <CardHeader
              title="Budget Estimate Pattern"
              subtitle="Transparent pricing distinction"
              action={<Badge tone="warning">Estimated</Badge>}
            />
            <CardBody className="text-ink-secondary">
              Unverified travel costs are always flagged as estimates so travelers never
              confuse projections with live provider quotes.
            </CardBody>
          </Card>

          <Card radius="lg" interactive>
            <CardHeader
              title="Copilot Suggestion Pattern"
              subtitle="Distinguishes AI proposals from facts"
              action={
                <Badge tone="info">
                  <Sparkles className="h-3 w-3" />
                  Suggestion
                </Badge>
              }
            />
            <CardBody className="text-ink-secondary">
              AI-generated route ideas carry clear provenance badges separate from
              confirmed schedule items.
            </CardBody>
          </Card>
        </div>
      </section>

      {/* Loading / Empty / Error Switcher */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-editorial text-2xl text-ink-primary">
            Standardized Page States
          </h2>
          <div className="flex items-center gap-2">
            {['empty', 'loading', 'error'].map((mode) => (
              <Button
                key={mode}
                variant={viewState === mode ? 'primary' : 'secondary'}
                onClick={() => setViewState(mode)}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)} State
              </Button>
            ))}
          </div>
        </div>

        {viewState === 'loading' && <LoadingState count={2} />}
        {viewState === 'empty' && (
          <EmptyState
            title="No trips planned yet"
            description="When trip modules are connected in later phases, travelers will create and manage itineraries from this standardized empty state."
            action={<Button variant="soft">Primary Empty-State Action</Button>}
          />
        )}
        {viewState === 'error' && (
          <ErrorState
            title="Unable to reach destination service"
            description="Standardized error presentation with accessible retry control."
            onRetry={() => setViewState('loading')}
          />
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Accessible Modal Foundation"
        description="Supports Escape key dismissal, backdrop click, and clear action hierarchy."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setModalOpen(false)}>
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-ink-secondary leading-relaxed">
          Modals in Wanderwise use rounded 22px corners, soft elevation shadows, and
          consistent header, scrollable body, and footer slots.
        </p>
      </Modal>
    </div>
  );
}
