import { requireUser } from '@/auth/guard';
import { authContextFor } from '@/auth/session';
import { SYSTEM_ROLES, can, canAssignSystemRole } from '@/auth/permissions';
import { listUsers, listProjectAccess } from '@/server/admin';
import { UserRow } from './UserRow';
import { AddUser } from './AddUser';
import { RolesReference } from './RolesReference';
import { fmtDate } from '@/lib/time';

export const metadata = { title: 'Users · Administration' };
export const dynamic = 'force-dynamic';

export default async function AdminUsersPage() {
  const actor = await requireUser('/admin/users');
  const ctx = await authContextFor(actor);
  const [users, access] = await Promise.all([listUsers(actor), listProjectAccess(actor)]);
  const rolesOf = (userId: string) => Object.fromEntries((access?.members ?? []).filter((m) => m.userId === userId).map((m) => [m.projectId, m.role]));
  const canManage = can(ctx, 'admin.users.manage');

  // Which roles this actor may grant. The server re-checks on submit; this only decides what to
  // offer, so that the interface does not present a control that would then be refused.
  const assignable = SYSTEM_ROLES.filter((r) => canAssignSystemRole(ctx, r));

  return (
    <>
      <h1 className="text-2xl">Users and roles</h1>
      <p className="mt-2 max-w-prose text-sm text-ink-muted">
        You may only grant a role below your own, and you cannot change your own role or
        deactivate your own account. Changing a role or deactivating an account ends that user’s
        existing sessions immediately.
      </p>
      {access && (
        <p className="mt-2 max-w-prose text-sm text-ink-muted">
          As a super administrator you can also open <b>Project access</b> on a user to give them a role on specific projects, or take it away.
        </p>
      )}
      {!canManage && (
        <p className="mt-4 max-w-prose border-t border-line px-4 py-3 text-sm text-ink-muted">
          You can view this list but not change it — your role carries <code>audit.view</code>{' '}
          without <code>admin.users.manage</code>.
        </p>
      )}

      {canManage && assignable.length > 0 && <AddUser assignableRoles={assignable} projects={access?.projects.filter((p) => p.status !== 'ARCHIVED')} />}
      <RolesReference />

      <h2 className="mt-8 text-base text-ink">People ({users.length})</h2>
      <ul className="mt-2 flex max-w-4xl flex-col gap-2">
        {users.map((u) => (
          <UserRow
            key={u.id}
            id={u.id}
            email={u.email}
            displayName={u.displayName}
            systemRole={u.systemRole}
            status={u.status}
            lastLoginAt={u.lastLoginAt ? fmtDate(u.lastLoginAt) : null}
            projectCount={u._count.memberships}
            assignableRoles={assignable}
            isSelf={u.id === actor.userId}
            canManage={canManage}
            access={access ? { projects: access.projects, roles: rolesOf(u.id) } : undefined}
          />
        ))}
      </ul>
    </>
  );
}
