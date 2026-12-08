import Link from 'next/link';
import { WORKFLOW_STEPS, type StepStates } from './steps';
import { cn } from '../cn';

/**
 * Five-step progress indicator (UX-02).
 * State is conveyed by text and shape as well as colour; a blocked step states why.
 */
export function StepIndicator({
  projectId,
  states,
  className,
}: {
  projectId: string;
  states: StepStates;
  className?: string;
}) {
  return (
    <nav aria-label="Workflow progress" className={cn('w-full', className)}>
      <ol className="flex flex-wrap items-stretch gap-1">
        {WORKFLOW_STEPS.map((step) => {
          const state = states[step.key];
          const interactive = state.status !== 'blocked';
          const label = `Step ${step.index}: ${step.label}`;
          const statusText =
            state.status === 'complete' ? 'Complete'
            : state.status === 'current' ? 'Current step'
            : state.status === 'warning' ? `Needs attention — ${state.reason}`
            : state.status === 'blocked' ? `Blocked — ${state.reason}`
            : 'Available';

          const body = (
            <span className="flex flex-col gap-0.5 px-3 py-2 text-left">
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className={cn(
                    'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-mono',
                    state.status === 'complete' && 'border-ok bg-ok-soft text-ok',
                    state.status === 'current' && 'border-brand bg-brand text-brand-ink',
                    state.status === 'warning' && 'border-warn bg-warn-soft text-warn',
                    state.status === 'blocked' && 'border-line bg-bg text-ink-subtle',
                    state.status === 'available' && 'border-line text-ink-muted',
                  )}
                >
                  {state.status === 'complete' ? '✓' : state.status === 'blocked' ? '–' : step.index}
                </span>
                <span className={cn('text-sm', state.status === 'current' ? 'font-semibold text-ink' : 'text-ink-muted')}>
                  {step.label}
                </span>
              </span>
              <span className="pl-7 text-[11px] text-ink-subtle">
                {state.status === 'blocked' || state.status === 'warning' ? state.reason : step.description}
              </span>
            </span>
          );

          return (
            <li key={step.key} className="min-w-[180px] flex-1">
              {interactive ? (
                <Link
                  href={`/projects/${projectId}/${step.href}`}
                  aria-current={state.status === 'current' ? 'step' : undefined}
                  className={cn(
                    'block rounded border bg-surface transition-colors duration-fast hover:border-brand',
                    state.status === 'current' ? 'border-brand' : 'border-line',
                  )}
                >
                  <span className="sr-only">{`${label} — ${statusText}`}</span>
                  <span aria-hidden>{body}</span>
                </Link>
              ) : (
                <div
                  aria-disabled="true"
                  className="block cursor-not-allowed rounded border border-dashed border-line bg-bg opacity-80"
                >
                  <span className="sr-only">{`${label} — ${statusText}`}</span>
                  <span aria-hidden>{body}</span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
