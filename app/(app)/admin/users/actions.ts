'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { requireUserApi, AuthorizationError } from '@/auth/guard';
import { addUser, changeSystemRole, setUserStatus, isSystemRole, setProjectAccess, isProjectRole } from '@/server/admin';
import { clientIp } from '@/lib/request';

export interface AdminActionState {
  error?: string;
  ok?: string;
}

export async function changeRoleAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const actor = await requireUserApi();
  const userId = String(formData.get('userId') ?? '');
  const role = String(formData.get('role') ?? '');
  if (!userId || !isSystemRole(role)) return { error: 'Select a valid role.' };

  try {
    const h = await headers();
    await changeSystemRole(actor, userId, role, { ip: clientIp(h) });
    revalidatePath('/admin/users');
    return { ok: 'Role updated. That user’s existing sessions have been ended.' };
  } catch (e) {
    if (e instanceof AuthorizationError) {
      return {
        error:
          'You cannot assign that role. A role may only be granted to someone below your own ' +
          'level, and you cannot change your own role.',
      };
    }
    return { error: e instanceof Error ? e.message : 'That change could not be applied.' };
  }
}

export async function setStatusAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const actor = await requireUserApi();
  const userId = String(formData.get('userId') ?? '');
  const status = String(formData.get('status') ?? '');
  if (!userId || (status !== 'ACTIVE' && status !== 'DEACTIVATED')) {
    return { error: 'Invalid request.' };
  }

  try {
    const h = await headers();
    await setUserStatus(actor, userId, status, { ip: clientIp(h) });
    revalidatePath('/admin/users');
    return {
      ok:
        status === 'DEACTIVATED'
          ? 'Account deactivated and all its sessions ended.'
          : 'Account reactivated.',
    };
  } catch (e) {
    if (e instanceof AuthorizationError) {
      return { error: 'You cannot change that account.' };
    }
    return { error: e instanceof Error ? e.message : 'That change could not be applied.' };
  }
}

export async function setProjectAccessAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const actor = await requireUserApi();
  const userId = String(formData.get('userId') ?? '');
  const projectId = String(formData.get('projectId') ?? '');
  const raw = String(formData.get('role') ?? '');
  const role = raw === 'NONE' ? null : isProjectRole(raw) ? raw : undefined;
  if (!userId || !projectId || role === undefined) return { error: 'Choose a project role.' };

  try {
    const h = await headers();
    await setProjectAccess(actor, userId, projectId, role, { ip: clientIp(h) });
    revalidatePath('/admin/users');
    return { ok: role === null ? 'Access removed.' : `Access set to ${role.toLowerCase()}.` };
  } catch (e) {
    if (e instanceof AuthorizationError) return { error: 'Only a super administrator can change project access.' };
    return { error: e instanceof Error ? e.message : 'That change could not be applied.' };
  }
}

export async function addUserAction(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const actor = await requireUserApi();
  const email = String(formData.get('email') ?? '').trim();
  const displayName = String(formData.get('displayName') ?? '').trim();
  const role = String(formData.get('role') ?? '');
  const projectId = String(formData.get('projectId') ?? '');
  const projectRole = String(formData.get('projectRole') ?? '');
  if (!email) return { error: 'Enter an email address.' };
  if (!isSystemRole(role)) return { error: 'Choose a role.' };
  if (projectId && !isProjectRole(projectRole)) return { error: 'Choose a role on the project.' };

  try {
    const h = await headers();
    const user = await addUser(
      actor,
      { email, displayName, systemRole: role, projectId: projectId || null, projectRole: projectId && isProjectRole(projectRole) ? projectRole : null },
      { ip: clientIp(h) },
    );
    revalidatePath('/admin/users');
    return { ok: `${user.email} added. They can now sign in with that address; the account becomes active at their first sign-in.` };
  } catch (e) {
    if (e instanceof AuthorizationError) return { error: 'You cannot add a user with that role. You may only grant a role below your own.' };
    return { error: e instanceof Error ? e.message : 'That user could not be added.' };
  }
}
