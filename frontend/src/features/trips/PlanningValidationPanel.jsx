import { AlertTriangle, CheckCircle2, Info, RefreshCw, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';

/**
 * Displays deterministic itinerary validation results (Errors, Warnings, Info)
 * without blocking users from saving realistic/work-in-progress plans.
 */
export function PlanningValidationPanel({
  validation,
  onRevalidate = null,
  validating = false,
}) {
  const errors = validation?.errors || [];
  const warnings = validation?.warnings || [];
  const info = validation?.info || [];
  const totalIssues = errors.length + warnings.length + info.length;

  return (
    <Card radius="md">
      <CardHeader
        title="Planning Intelligence"
        subtitle="Deterministic schedule, budget, and map readiness checks"
        action={
          onRevalidate ? (
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${validating ? 'animate-spin' : ''}`} />}
              onClick={onRevalidate}
              disabled={validating}
            >
              {validating ? 'Checking...' : 'Check Plan'}
            </Button>
          ) : null
        }
      />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Badge tone={errors.length > 0 ? 'danger' : 'sage'}>
            {errors.length} {errors.length === 1 ? 'Error' : 'Errors'}
          </Badge>
          <Badge tone={warnings.length > 0 ? 'accent' : 'neutral'}>
            {warnings.length} {warnings.length === 1 ? 'Warning' : 'Warnings'}
          </Badge>
          <Badge tone="info">
            {info.length} {info.length === 1 ? 'Observation' : 'Observations'}
          </Badge>
        </div>

        {totalIssues === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>No scheduling conflicts, budget overruns, or missing coordinates detected.</span>
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {errors.map((item, idx) => (
              <div
                key={`err-${item.code}-${idx}`}
                className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-300"
              >
                <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{item.message}</span>
              </div>
            ))}
            {warnings.map((item, idx) => (
              <div
                key={`warn-${item.code}-${idx}`}
                className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{item.message}</span>
              </div>
            ))}
            {info.map((item, idx) => (
              <div
                key={`info-${item.code}-${idx}`}
                className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-soft px-3 py-2 text-xs text-ink-secondary"
              >
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-action-primary" />
                <span>{item.message}</span>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
