import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import type { Route } from 'next';
import { requireUser } from '@/auth/guard';
import { authContextFor } from '@/auth/session';
import { can } from '@/auth/permissions';
import { prisma } from '@/lib/prisma';
import { availableMarkets, latestBrief, latestCast } from '@/roundtable/service';
import { proposeParameters } from '@/roundtable/parameters';
import type { CastProfile } from '@/roundtable/engine';
import { fmtDateTime } from '@/lib/time';
import { MarketHeader, PersonaCard, TierHeader } from '@/ui/report/PersonaCard';
import { WorkflowNav } from '../WorkflowNav';
import { DecisionGuidance } from '../DecisionGuidance';
import { RefreshWhileImporting } from '../data/RefreshWhileImporting';
import { BuildPersonasForm, RenamePersona } from './CastControls';
import { PanelBar, PanelProvider, PanelTick } from './PanelPicker';
import { onPanel, MIN_PANEL } from '@/roundtable/panel';
import { projectModules } from '@/modules/project';
import { Collapsible } from '@/ui/Collapsible';

export const metadata = { title: 'Personas · RF AI Persona Intelligence' };
export const dynamic = 'force-dynamic';

/**
 * Step 3 — personas built from every file uploaded in step 1, on the markets and parameters the user
 * chooses; each card opens the persona for an interview. The ticked, approved personas are the panel
 * the roundtable and the agent swarm debate both run on (step 4).
 * Cohort lists and population samples are in the Advanced persona tools.
 */
export default async function PersonasStepPage(props: PageProps<'/projects/[projectId]/personas'>) {
  const { projectId } = await props.params;
  const search = await props.searchParams;
  // The debate moved to the Roundtable step; older links to a debate here still land on it.
  if (typeof search.debate === 'string' || typeof search.edit === 'string') {
    const q = new URLSearchParams(Object.entries(search).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])));
    redirect(`/projects/${projectId}/simulate?${q.toString()}#debate` as Route);
  }
  const user = await requireUser(`/projects/${projectId}/personas`);
  const ctx = await authContextFor(user, projectId);
  if (!can(ctx, 'project.view', projectId)) notFound();
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { name: true } });
  if (!project) notFound();

  const [brief, cast, markets, parameters, fileCount] = await Promise.all([
    latestBrief(projectId),
    latestCast(projectId),
    availableMarkets(projectId),
    proposeParameters(projectId),
    prisma.projectDataset.count({ where: { projectId, dataset: { deletedAt: null } } }),
  ]);
  const modules = await projectModules(projectId);
  const canBuild = can(ctx, 'persona.create', projectId);
  const canApprove = can(ctx, 'persona.approve', projectId);
  const canEdit = can(ctx, 'persona.edit', projectId);
  const building = cast?.buildStatus === 'QUEUED' || cast?.buildStatus === 'RUNNING';
  const people = (cast?.personas ?? []).map((p) => ({ id: p.id, name: p.name, approval: p.versions[0]?.approval, onPanel: onPanel(p.versions[0]), profile: p.versions[0]?.profile as unknown as CastProfile | null }));
  const named = people.filter((p) => p.profile?.identity).length;
  // The panel: the personas ticked and approved. The roundtable and the debate both run on it.
  const panel = people.filter((p) => p.onPanel).map((p) => p.id);
  const approved = panel.length >= MIN_PANEL;
  const nextStep = modules.has('roundtable') ? { href: 'simulate', label: 'Next: Roundtable & debate →' } : { href: 'results', label: 'Next: Results →' };
  const castMarkets = [...new Set(people.map((p) => p.profile?.market).filter((m): m is string => Boolean(m)))];
  // Rows: one per parameter value (tier or segment), in the order the personas were built.
  const rows: { key: string; group: string; tier: number; label: string }[] = [];
  for (const p of people) {
    if (!p.profile) continue;
    const key = `${p.profile.group ?? ''}|${p.profile.tier}`;
    if (!rows.some((r) => r.key === key)) rows.push({ key, group: p.profile.group ?? '', tier: p.profile.tier, label: p.profile.tierLabel });
  }
  const params = (cast?.parameters ?? null) as { markets?: string[]; groups?: string[] } | null;
  const chosenMarkets = params?.markets ?? brief?.markets ?? [];
  const chosenParameters = params?.groups ?? parameters.filter((p) => p.recommended && p.kind === 'income').map((p) => p.name);


  return (
    <div className="flex flex-col gap-6">
      <WorkflowNav projectId={projectId} projectName={project.name} current="PERSONAS" />
      <RefreshWhileImporting active={building} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">Personas</h1>
          <p className="mt-1 max-w-prose text-sm text-ink-muted">
            Personas built from all the data uploaded in step 1, on the parameters you choose. Open a persona to interview it.
          </p>
        </div>
        <Link href={`/projects/${projectId}/advanced/personas` as Route} className="text-sm text-link underline-offset-2 hover:underline">
          Advanced persona tools →
        </Link>
      </header>

      {canBuild && !building && (
        <details className="panel" open={!cast}>
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-ink">{cast ? 'Rebuild the personas on other markets or parameters' : 'Build the personas'}</summary>
          <div className="border-t border-line px-4 py-4">
            {markets.length === 0 ? (
              <p className="text-sm text-ink-muted">No market was found in the data yet. <Link href={`/projects/${projectId}/data` as Route} className="text-link underline">Upload data in step 1.</Link></p>
            ) : (
              <BuildPersonasForm
                projectId={projectId}
                markets={markets}
                chosenMarkets={chosenMarkets.filter((m) => markets.includes(m))}
                parameters={parameters}
                chosenParameters={chosenParameters.filter((g) => parameters.some((p) => p.name === g))}
                label={cast ? 'Rebuild personas' : 'Build personas'}
                fileCount={fileCount}
              />
            )}
          </div>
        </details>
      )}

      {cast && building && (
        <section className="panel max-w-2xl px-5 py-4" aria-live="polite">
          <p className="text-sm font-semibold text-ink">Building the personas…</p>
          <p className="mt-1 text-sm text-ink-muted">{people.length === 0 ? 'Reading the survey tables.' : `${named} of ${people.length} personas written.`}</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-track">
            <div className="motion-progress h-full bg-brand-mark" style={{ width: `${people.length ? Math.round((named / people.length) * 100) : 5}%` }} />
          </div>
        </section>
      )}

      {cast?.buildStatus === 'FAILED' && (
        <p role="alert" className="max-w-2xl rounded border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">{cast.buildError ?? 'The personas could not be built.'}</p>
      )}

      {cast && !building && people.length > 0 && (
        <PanelProvider initial={panel.length ? panel : people.map((p) => p.id)} editable={canApprove}>
        <Collapsible title=<>{`${people.length} personas`}</>>
          <section aria-labelledby="personas-heading" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="w-full max-w-prose text-xs text-ink-muted">Tick the personas to take into the next step and approve them. The roundtable and the agent swarm debate both run on this same group.</p>
              <PanelBar projectId={projectId} cohortId={cast.id} total={people.length} saved={panel} />
              {cast.generationNote && <p className="w-full max-w-prose text-xs text-ink-subtle">{cast.generationNote}</p>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-separate border-spacing-2">
                <thead>
                  <tr>
                    <th scope="col" className="w-36" />
                    {castMarkets.map((m) => (
                      <th key={m} scope="col" className="p-0 font-normal"><MarketHeader market={m} /></th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, ri) => (
                    <tr key={row.key}>
                      <th scope="row" className="h-px p-0 align-top font-normal">
                        <TierHeader index={ri} group={row.group} label={row.label} />
                      </th>
                      {castMarkets.map((m) => {
                        const p = people.find((x) => x.profile?.market === m && `${x.profile.group ?? ''}|${x.profile.tier}` === row.key);
                        return (
                          <td key={m} className="align-top">
                            {p?.profile ? (
                              <div className="flex h-full flex-col gap-1">
                                <Link href={`/projects/${projectId}/personas/${p.id}` as Route} prefetch={false} className="block h-full rounded outline-offset-2 hover:bg-surface" aria-label={`Open ${p.name}`}>
                                  <PersonaCard name={p.name} profile={p.profile} compact footer={modules.has('interviews') ? <span className="text-xs font-semibold text-link">Open and interview →</span> : undefined} />
                                </Link>
                                <PanelTick personaId={p.id} name={p.name} />
                                {canEdit && p.approval !== 'APPROVED' && <RenamePersona projectId={projectId} personaId={p.id} name={p.name} />}
                              </div>
                            ) : (
                              <p className="rounded border border-dashed border-line p-3 text-xs text-ink-subtle">Not published for this market.</p>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DecisionGuidance projectId={projectId} checkpoint="CAST" subjectId={cast.id} canAsk={can(ctx, 'project.edit', projectId)} />
          </section>
        </Collapsible>
        </PanelProvider>
      )}

      {approved && (
        <div className="flex justify-end">
          <Link href={`/projects/${projectId}/${nextStep.href}` as Route} className="rounded-full bg-action px-6 py-2.5 text-[13px] font-medium tracking-wide text-action-ink hover:opacity-90">
            {nextStep.label}
          </Link>
        </div>
      )}
    </div>
  );
}
