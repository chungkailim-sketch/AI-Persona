'use client';

import { useActionState, useRef, useEffect } from 'react';
import { addUserAction, type AdminActionState } from './actions';
import type { AccessProject } from './ProjectAccess';

const initial: AdminActionState = {};
const label = (r: string) => r.toLowerCase().replace(/_/g, ' ');
const field = 'rounded border border-line bg-bg px-2 py-1.5 text-sm text-ink';

/** Add a person ahead of their first sign-in, with their role (and optionally a first project). */
export function AddUser({ assignableRoles, projects }: { assignableRoles: readonly string[]; projects?: AccessProject[] | undefined }) {
  const [state, action, pending] = useActionState(addUserAction, initial);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);

  return (
    <section aria-labelledby="add-user" className="mt-6 max-w-4xl rounded border border-line px-4 py-4">
      <h2 id="add-user" className="text-base text-ink">Add a user</h2>
      <p className="mt-1 text-xs text-ink-muted">
        The address must be on an approved domain. No email is sent now: they sign in with this address as usual, and the
        account becomes active at their first sign-in.
      </p>
      <form ref={form} action={action} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Email
          <input name="email" type="email" required autoComplete="off" placeholder="name@company.com" className={`${field} w-64`} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Name (optional)
          <input name="displayName" type="text" maxLength={120} className={`${field} w-48`} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          System role
          <select name="role" defaultValue={assignableRoles.includes('STANDARD_USER') ? 'STANDARD_USER' : assignableRoles[0]} className={field}>
            {assignableRoles.map((r) => (
              <option key={r} value={r}>{label(r)}</option>
            ))}
          </select>
        </label>
        {projects && projects.length > 0 && (
          <>
            <label className="flex flex-col gap-1 text-xs text-ink-muted">
              First project (optional)
              <select name="projectId" defaultValue="" className={`${field} max-w-[16rem]`}>
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-muted">
              Role on project
              <select name="projectRole" defaultValue="VIEWER" className={field}>
                <option value="VIEWER">Viewer</option>
                <option value="COLLABORATOR">Collaborator</option>
                <option value="OWNER">Owner</option>
              </select>
            </label>
          </>
        )}
        <button type="submit" disabled={pending} className="rounded bg-action px-3 py-1.5 text-sm text-action-ink disabled:opacity-50">
          {pending ? 'Adding…' : 'Add user'}
        </button>
      </form>
      {(state.error || state.ok) && (
        <p aria-live="polite" className={state.error ? 'mt-2 text-xs text-danger' : 'mt-2 text-xs text-ok'}>{state.error ?? state.ok}</p>
      )}
    </section>
  );
}
