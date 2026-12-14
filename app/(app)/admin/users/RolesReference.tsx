import {
  SYSTEM_ROLES,
  PROJECT_ROLES,
  systemRolePermissions,
  projectRolePermissions,
  type SystemRole,
  type ProjectRole,
} from '@/auth/permissions';

const SYSTEM_ROLE_SUMMARY: Record<SystemRole, string> = {
  SUPER_ADMIN: 'Everything on the platform, including who may see which project. Still needs project membership (or audited break-glass access) to read a project.',
  PLATFORM_ADMIN: 'Runs the platform: users and roles below their own, approved domains, models, prompts, flags, the job queue, usage and the audit log.',
  RESEARCH_ADMIN: 'Looks after research quality: presets, metrics, data retention and takedowns, and can see the job queue.',
  PRESET_MANAGER: 'Maintains the shared presets.',
  AUDITOR: 'Read-only oversight: the audit log, usage and spend, and the job queue.',
  SUPPORT: 'Helps users: can see the job queue.',
  STANDARD_USER: 'No administration. Works in the projects they are a member of, with the rights of their project role.',
};

const PROJECT_ROLE_SUMMARY: Record<ProjectRole, string> = {
  OWNER: 'Full control of the project, including its members, archiving and deleting datasets.',
  COLLABORATOR: 'Does the work: uploads data, builds and approves personas, runs simulations and exports reports.',
  VIEWER: 'Reads the project and its reports. Cannot change anything.',
};

const label = (r: string) => r.toLowerCase().replace(/_/g, ' ');

/** What each role can do, read from the permission matrix itself so it cannot drift from it. */
export function RolesReference() {
  return (
    <details className="mt-6 max-w-4xl rounded border border-line px-4 py-3">
      <summary className="cursor-pointer text-sm text-ink">What each role can do</summary>
      <p className="mt-3 text-xs text-ink-muted">
        A person has one <b>system role</b> for the platform and, separately, a <b>project role</b> on each project they belong to.
        Administration never grants project content by itself.
      </p>
      <h3 className="mt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-subtle">System roles, highest first</h3>
      <dl className="mt-2 divide-y divide-line">
        {SYSTEM_ROLES.map((r) => (
          <div key={r} className="py-2">
            <dt className="text-sm text-ink">{label(r)}</dt>
            <dd className="mt-0.5 text-xs text-ink-muted">{SYSTEM_ROLE_SUMMARY[r]}</dd>
            <dd className="mt-1 font-mono text-[10.5px] text-ink-subtle">{systemRolePermissions(r).join(' · ') || 'no platform permissions'}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-subtle">Project roles</h3>
      <dl className="mt-2 divide-y divide-line">
        {PROJECT_ROLES.map((r) => (
          <div key={r} className="py-2">
            <dt className="text-sm text-ink">{label(r)}</dt>
            <dd className="mt-0.5 text-xs text-ink-muted">{PROJECT_ROLE_SUMMARY[r]}</dd>
            <dd className="mt-1 font-mono text-[10.5px] text-ink-subtle">{projectRolePermissions(r).join(' · ')}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
