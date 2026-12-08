import Link from 'next/link';
import { cn } from '../cn';
import { SignOutButton } from './SignOutButton';

export interface TopNavProps {
  userEmail?: string;
  isAdmin?: boolean;
  projectName?: string;
  saveState?: { label: string; savedAt?: string };
  /** Non-production integrations are declared in the chrome, not buried in docs. */
  demoMode?: boolean;
}

export function TopNav({ userEmail, isAdmin, projectName, saveState, demoMode }: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface">
      <div className="mx-auto flex h-14 max-w-content items-center gap-4 px-4">
        {/* Logo slot — replace with the approved asset. Brand owner validation required. */}
        <Link href="/dashboard" className="flex items-center gap-2 font-display text-[15px] font-semibold text-ink">
          <span aria-hidden className="inline-block h-5 w-5 rounded-sm bg-brand" />
          <span>Persona Intelligence</span>
        </Link>

        {projectName && (
          <>
            <span aria-hidden className="text-ink-subtle">/</span>
            <span className="truncate text-sm text-ink-muted">{projectName}</span>
          </>
        )}

        <div className="ml-auto flex items-center gap-3 text-xs">
          {demoMode && (
            <span className="rounded bg-warn-soft px-2 py-1 font-mono text-[11px] text-warn">
              Demonstration data
            </span>
          )}
          {saveState && (
            <span className="text-ink-subtle" aria-live="polite">
              {saveState.label}
              {saveState.savedAt ? ` · ${saveState.savedAt}` : ''}
            </span>
          )}
          <Link href="/methodology" className="text-ink-muted underline-offset-2 hover:underline">
            Methodology
          </Link>
          {isAdmin && (
            <Link href="/admin" className="text-ink-muted underline-offset-2 hover:underline">
              Admin
            </Link>
          )}
          {userEmail && (
            <>
              <span className={cn('font-mono text-[11px] text-ink-subtle')}>{userEmail}</span>
              <SignOutButton />
            </>
          )}
        </div>
      </div>
    </header>
  );
}
