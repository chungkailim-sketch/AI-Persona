/** GET /api/projects/:projectId/roundtables/:roundtableId/md — a roundtable as Markdown. Needs report.view. */
import { requireUserApi } from '@/auth/guard';
import { authContextFor } from '@/auth/session';
import { can } from '@/auth/permissions';
import { prisma } from '@/lib/prisma';
import { roundtableMarkdown } from '@/roundtable/markdown';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, ctx: { params: Promise<{ projectId: string; roundtableId: string }> }): Promise<Response> {
  const { projectId, roundtableId: id } = await ctx.params;
  let user;
  try {
    user = await requireUserApi();
  } catch {
    return Response.json({ error: 'Not signed in.' }, { status: 401 });
  }
  if (!can(await authContextFor(user, projectId), 'report.view', projectId)) return Response.json({ error: 'Not found.' }, { status: 404 });
  const rt = await prisma.roundtable.findFirst({ where: { id, projectId }, include: { answers: true, project: { select: { name: true } } } });
  if (!rt) return Response.json({ error: 'Not found.' }, { status: 404 });
  const personas = await prisma.persona.findMany({ where: { id: { in: rt.answers.map((a) => a.personaId) } }, select: { id: true, name: true } });
  const project = rt.project.name;
  const md = roundtableMarkdown(rt, project, new Map(personas.map((p) => [p.id, p.name])));
  const file = `${project.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '-') || 'project'}-roundtable-${id.slice(-6)}.md`;
  return new Response(md, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(file)}"; filename*=UTF-8''${encodeURIComponent(file)}`,
      'Cache-Control': 'private, no-store',
    },
  });
}
