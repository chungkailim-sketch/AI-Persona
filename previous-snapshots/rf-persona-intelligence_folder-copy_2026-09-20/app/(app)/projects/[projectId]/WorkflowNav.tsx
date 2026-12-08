import Link from 'next/link';
import { WORKFLOW_STEPS, type StepKey } from '@/ui/shell/steps';

/**
 * The five-step indicator, rendered above every step.
 *
 * Every step is reachable: the workflow has an order but it is not a wizard that traps you. A step
 * whose prerequisites are unmet says so on arrival rather than being unreachable, because a locked
 * control that gives no reason is the failure mode this project is trying to avoid.
 */
export function WorkflowNav({
  projectId,
  projectName,
  current,
}: {
  projectId: string;
  projectName: string;
  current: StepKey;
}) {
  const currentIndex = WORKFLOW_STEPS.find((s) => s.key === current)?.index ?? 1;

  return (
    <>
      {/* A breadcrumb is a different navigation from the step indicator, so it gets its own
          landmark rather than being folded into "Project workflow". */}
      <nav aria-label="Breadcrumb">
        <p className="text-sm text-ink-muted">
          <Link href="/projects" className="underline-offset-2 hover:underline">
            Projects
          </Link>{' '}
          <span aria-hidden className="text-ink-subtle">/</span> {projectName}
        </p>
      </nav>

      <nav aria-label="Project workflow">
        <ol className="mt-3 flex flex-wrap gap-1">
        {WORKFLOW_STEPS.map((s) => {
          const isCurrent = s.key === current;
          const done = s.index < currentIndex;
          return (
            <li key={s.key}>
              <Link
                href={`/projects/${projectId}/${s.href}`}
                aria-current={isCurrent ? 'step' : undefined}
                className={[
                  'flex items-center gap-2 rounded px-3 py-1.5 text-sm transition-colors duration-fast',
                  isCurrent
                    ? 'bg-brand text-brand-ink'
                    : done
                      ? 'bg-surface text-ink-muted hover:text-ink'
                      : 'text-ink-subtle hover:bg-surface hover:text-ink-muted',
                ].join(' ')}
              >
                <span
                  aria-hidden
                  className={[
                    'flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px]',
                    isCurrent ? 'bg-brand-ink/20' : 'bg-bg',
                  ].join(' ')}
                >
                  {s.index}
                </span>
                {s.label}
              </Link>
            </li>
          );
        })}
        </ol>
      </nav>
    </>
  );
}
