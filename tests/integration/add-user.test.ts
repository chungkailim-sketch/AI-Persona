// @vitest-environment node
/**
 * Administrators add people before their first sign-in: only with a role below their own, only on
 * an approved domain, never twice, optionally with a first project (super administrators), audited.
 */
process.env.DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgresql://postgres@localhost:55432/rfpi_test?host=/tmp';
process.env.SESSION_SECRET = 'test-session-secret-at-least-32-characters-long';
process.env.IP_HASH_PEPPER = 'test-pepper';

import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { db, resetDatabase, seedUser } from './helpers';
import type { SessionUser } from '../../src/auth/session';
import { createProject } from '../../src/server/projects';
import { addUser } from '../../src/server/admin';
import { AuthorizationError } from '../../src/auth/guard';

const asUser = (u: { id: string; email: string; systemRole: string }): SessionUser =>
  ({ userId: u.id, email: u.email, systemRole: u.systemRole, sessionId: `s-${u.id}` }) as unknown as SessionUser;

describe('adding a user', () => {
  beforeEach(async () => {
    await resetDatabase();
    await db.approvedDomain.create({ data: { domain: 'example.com', active: true } });
  });
  afterAll(async () => { await db.$disconnect(); });

  it('creates an invited account with the chosen role and audits it', async () => {
    const admin = await seedUser('admin@example.com', 'PLATFORM_ADMIN');
    const added = await addUser(asUser(admin), { email: '  New.Person@Example.com ', displayName: 'New Person', systemRole: 'AUDITOR' });
    const row = await db.user.findUniqueOrThrow({ where: { id: added.id } });
    expect(row).toMatchObject({ email: 'new.person@example.com', displayName: 'New Person', systemRole: 'AUDITOR', status: 'INVITED' });
    const audit = await db.auditEvent.findFirstOrThrow({ where: { action: 'user.created', targetId: added.id } });
    expect(audit.actorUserId).toBe(admin.id);
  });

  it('refuses a role at or above your own, and anyone without user management', async () => {
    const admin = await seedUser('admin@example.com', 'PLATFORM_ADMIN');
    const auditor = await seedUser('auditor@example.com', 'AUDITOR');
    await expect(addUser(asUser(admin), { email: 'a@example.com', systemRole: 'PLATFORM_ADMIN' })).rejects.toBeInstanceOf(AuthorizationError);
    await expect(addUser(asUser(admin), { email: 'b@example.com', systemRole: 'SUPER_ADMIN' })).rejects.toBeInstanceOf(AuthorizationError);
    await expect(addUser(asUser(auditor), { email: 'c@example.com', systemRole: 'STANDARD_USER' })).rejects.toBeInstanceOf(AuthorizationError);
    expect(await db.user.count()).toBe(2);
  });

  it('refuses an unapproved domain, a bad address and an existing account', async () => {
    const admin = await seedUser('admin@example.com', 'PLATFORM_ADMIN');
    await expect(addUser(asUser(admin), { email: 'x@elsewhere.org', systemRole: 'STANDARD_USER' })).rejects.toThrow(/not an approved domain/);
    await expect(addUser(asUser(admin), { email: 'not-an-email', systemRole: 'STANDARD_USER' })).rejects.toThrow(/valid email/);
    await expect(addUser(asUser(admin), { email: 'ADMIN@example.com', systemRole: 'STANDARD_USER' })).rejects.toThrow(/already has an account/);
  });

  it('gives a first project only when a super administrator adds the person', async () => {
    const root = await seedUser('root@example.com', 'SUPER_ADMIN');
    const admin = await seedUser('admin@example.com', 'PLATFORM_ADMIN');
    const { id: projectId } = await createProject(asUser(root), { name: 'Client study' });
    const added = await addUser(asUser(root), { email: 'p@example.com', systemRole: 'STANDARD_USER', projectId, projectRole: 'COLLABORATOR' });
    expect((await db.projectMember.findFirstOrThrow({ where: { userId: added.id, projectId } })).role).toBe('COLLABORATOR');
    await expect(addUser(asUser(admin), { email: 'q@example.com', systemRole: 'STANDARD_USER', projectId, projectRole: 'VIEWER' })).rejects.toBeInstanceOf(AuthorizationError);
    expect(await db.user.findUnique({ where: { email: 'q@example.com' } })).toBeNull();
  });
});
