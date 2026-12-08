import { TopNav } from '@/ui/shell/TopNav';
import { SideNav } from '@/ui/shell/SideNav';
import { requireUser } from '@/auth/guard';
import { authContextFor } from '@/auth/session';
import { can } from '@/auth/permissions';
import { loadEnv } from '@/lib/env';

/**
 * Application shell.
 *
 * Authentication is required here, not only in the network guard, because the guard only checks
 * that a cookie exists. This is the point at which the session is actually resolved against the
 * database — so a revoked session, an expired one, or a deactivated user is turned away before any
 * child component renders.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const ctx = await authContextFor(user);
  const isAdmin = can(ctx, 'admin.access');

  let demoMode = true;
  try {
    demoMode = loadEnv().MODEL_PROVIDER === 'mock';
  } catch {
    demoMode = true;
  }

  return (
    <div className="min-h-dvh bg-bg">
      <TopNav userEmail={user.email} isAdmin={isAdmin} demoMode={demoMode} />
      <div className="mx-auto flex max-w-content gap-8 px-4 py-6">
        <aside className="hidden w-48 shrink-0 md:block">
          <SideNav isAdmin={isAdmin} />
        </aside>
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
