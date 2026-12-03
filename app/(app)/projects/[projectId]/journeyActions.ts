'use server';

/**
 * Server actions for the simplified journey: brief, cast, roundtable and market inputs.
 *
 * Each repeats authentication and authorization — a server action is reachable at a public URL
 * whatever component calls it.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Route } from 'next';
import { cookies } from 'next/headers';
import { requireUserApi, AuthorizationError } from '@/auth/guard';
import { LANG_COOKIE, parseLang } from '@/ui/i18n/translate';
import { EvidenceRefused } from '@/model/context';
import { ApprovalRefused } from '@/server/personas';
import {
  approveCast,
  saveCastSelection,
  requestTranslation,
  rerunRoundtable,
  deleteRoundtable,
  JourneyRefused,
  renameCastPersona,
  requestCast,
  requestRoundtable,
  saveMarketInputs,
  saveStudyBrief,
} from '@/roundtable/service';
import { PILLARS } from '@/roundtable/marketIndex';
import { CHECKPOINTS, requestGuidance, type Checkpoint } from '@/decision/checkpoints';
import type { FormState } from './actions';

function toState(e: unknown): FormState {
  if (e instanceof AuthorizationError) return { error: 'You do not have permission to do that in this project.' };
  if (e instanceof JourneyRefused || e instanceof ApprovalRefused) return { problems: e.problems };
  if (e instanceof EvidenceRefused) return { error: e.message };
  console.error('[journey action] unexpected failure', e);
  return { error: 'That could not be completed. The failure has been recorded.' };
}

async function lang() {
  return parseLang((await cookies()).get(LANG_COOKIE)?.value);
}

function refresh(projectId: string) {
  for (const step of ['brief', 'personas', 'simulate', 'results']) revalidatePath(`/projects/${projectId}/${step}`);
}

export async function saveStudyBriefAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    await saveStudyBrief(user, projectId, {
      context: String(formData.get('context') ?? ''),
      markets: formData.getAll('markets').map(String),
      question: String(formData.get('question') ?? ''),
      categories: String(formData.get('categories') ?? '').split('\n'),
      audience: String(formData.get('audience') ?? ''),
    });
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: 'Brief saved.' };
}

export async function buildCastAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    await requestCast(user, projectId, await lang(), { markets: formData.getAll('markets').map(String), groups: formData.getAll('groups').map(String) });
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: 'Building the cast. This page updates as it progresses.' };
}

export async function approveCastAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    await approveCast(user, projectId, String(formData.get('cohortId') ?? ''));
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: 'Cast approved.' };
}

export async function saveCastSelectionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  let selected = 0;
  try {
    const user = await requireUserApi();
    ({ selected } = await saveCastSelection(user, projectId, String(formData.get('cohortId') ?? ''), formData.getAll('personaIds').map(String)));
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: `${selected} personas approved for the roundtable and debate.` };
}

export async function renamePersonaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    await renameCastPersona(user, projectId, String(formData.get('personaId') ?? ''), String(formData.get('name') ?? ''));
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: 'Saved.' };
}

export async function startRoundtableAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    // An edited roundtable carries its own question and categories; otherwise the brief's are used.
    const categories = formData.has('categories') ? String(formData.get('categories') ?? '').split('\n') : null;
    await requestRoundtable(user, projectId, await lang(), formData.get('mode') === 'all' ? 'all' : 'auto', String(formData.get('hypothesis') ?? ''), {
      question: formData.has('question') ? String(formData.get('question') ?? '') : null,
      categories,
    });
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: 'The roundtable has started. This page updates as personas answer.' };
}

export async function saveMarketInputsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    const markets = formData.getAll('market').map(String);
    const num = (v: FormDataEntryValue | null) => {
      const s = String(v ?? '').trim();
      return s === '' ? null : Number(s);
    };
    const rows = markets.map((market, i) => ({
      market,
      source: String(formData.getAll('source')[i] ?? ''),
      ...Object.fromEntries(PILLARS.map((p) => [p, num(formData.getAll(p)[i] ?? null)])),
    }));
    await saveMarketInputs(user, projectId, rows);
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: 'Market inputs saved.' };
}

export async function guidanceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const checkpoint = String(formData.get('checkpoint') ?? '') as Checkpoint;
  try {
    if (!(CHECKPOINTS as readonly string[]).includes(checkpoint)) return { error: 'Invalid request.' };
    const user = await requireUserApi();
    const r = await requestGuidance(user, projectId, checkpoint, String(formData.get('subjectId') ?? '') || undefined);
    if (r.status === 'FAILED') return { error: r.error ?? 'Decision guidance could not be produced.' };
  } catch (e) {
    return toState(e);
  }
  for (const step of ['data', 'brief', 'personas', 'simulate', 'results']) revalidatePath(`/projects/${projectId}/${step}`);
  return {};
}

export async function askPersonaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const personaId = String(formData.get('personaId') ?? '');
  try {
    const user = await requireUserApi();
    const { askPersona } = await import('@/roundtable/interview');
    const chat = await askPersona(user, projectId, personaId, String(formData.get('question') ?? ''), await lang());
    if (!chat.ok) return { error: 'The persona could not answer that just now. Try again, or rephrase the question.' };
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/projects/${projectId}/personas/${personaId}`);
  return { ok: 'Answered.' };
}

export async function requestPlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    const { requestPlan } = await import('@/advice/planner');
    await requestPlan(user, projectId, { question: String(formData.get('question') ?? ''), industry: String(formData.get('industry') ?? '') || undefined, language: await lang() });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/projects/${projectId}/results`);
  return { ok: 'Writing the plan. It appears below in a minute or two.' };
}

/** Delete or re-run one written plan from the list of plans. */
export async function managePlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const planId = String(formData.get('recordId') ?? '');
  const op = String(formData.get('op') ?? '');
  let target: string;
  try {
    const user = await requireUserApi();
    const planner = await import('@/advice/planner');
    if (op === 'delete') {
      await planner.deletePlan(user, projectId, planId);
      target = `/projects/${projectId}/results#plans`;
    } else if (op === 'rerun') {
      const r = await planner.rerunPlan(user, projectId, planId, await lang());
      target = `/projects/${projectId}/results?plan=${r.adviceId}#plans`;
    } else return { error: 'Invalid request.' };
  } catch (e) {
    return toState(e);
  }
  redirect(target as Route);
}

/** Add a written plan or creative brief to the report deck, or take it out. */
export async function toggleInReportAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const on = formData.get('on') === '1';
  try {
    const user = await requireUserApi();
    const { setInReport } = await import('@/report/reportExtras');
    await setInReport(user, projectId, String(formData.get('adviceId') ?? ''), on);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/projects/${projectId}/results`);
  revalidatePath(`/projects/${projectId}/report`);
  return { ok: on ? 'Added to the report preview.' : 'Removed from the report preview.' };
}

/** Upload (or replace) the client brand template for the report deck, with an optional logo. */
export async function saveBrandTemplateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    const { saveBrandTemplate } = await import('@/report/brandService');
    const { BrandTemplateRefused } = await import('@/report/brandTheme');
    const file = (k: string) => {
      const f = formData.get(k);
      return f instanceof File && f.size > 0 ? f : null;
    };
    const t = file('template');
    const l = file('logo');
    try {
      const saved = await saveBrandTemplate(
        user,
        projectId,
        t ? { name: t.name, bytes: Buffer.from(await t.arrayBuffer()) } : null,
        l ? { name: l.name, bytes: Buffer.from(await l.arrayBuffer()) } : null,
      );
      revalidatePath(`/projects/${projectId}/results`);
      revalidatePath(`/projects/${projectId}/report`);
      return { ok: `Brand template applied: ${saved.name}.` };
    } catch (e) {
      if (e instanceof BrandTemplateRefused) return { problems: [e.message] };
      throw e;
    }
  } catch (e) {
    return toState(e);
  }
}

export async function clearBrandTemplateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    const { clearBrandTemplate } = await import('@/report/brandService');
    await clearBrandTemplate(user, projectId);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/projects/${projectId}/results`);
  revalidatePath(`/projects/${projectId}/report`);
  return { ok: 'Back to the Ruder Finn design.' };
}

export async function saveModulesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    const { saveProjectModules } = await import('@/modules/project');
    await saveProjectModules(user, projectId, String(formData.get('useCase') ?? ''), formData.getAll('modules').map(String));
  } catch (e) {
    return toState(e);
  }
  for (const step of ['data', 'brief', 'personas', 'simulate', 'results']) revalidatePath(`/projects/${projectId}/${step}`);
  return { ok: 'Set-up saved.' };
}

export async function importBriefAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose a file to upload.' };
  try {
    const user = await requireUserApi();
    const { requestBriefImport } = await import('@/advice/briefImport');
    await requestBriefImport(user, projectId, { name: file.name, type: file.type, bytes: Buffer.from(await file.arrayBuffer()) }, await lang());
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: 'Reading the brief. The form below fills in when it is done, usually within a minute.' };
}

export async function importGeoAuditAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose a file to upload.' };
  try {
    const user = await requireUserApi();
    const { requestGeoAudit } = await import('@/geo/audit');
    await requestGeoAudit(user, projectId, { name: file.name, type: file.type, bytes: Buffer.from(await file.arrayBuffer()) }, await lang());
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/projects/${projectId}/brief`);
  return { ok: 'Reading the GEO audit. Its findings and strategy appear below in a minute or two.' };
}

export async function manageGeoAuditAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const auditId = String(formData.get('auditId') ?? '');
  const op = String(formData.get('op') ?? '');
  try {
    const user = await requireUserApi();
    const geo = await import('@/geo/audit');
    if (op === 'delete') await geo.deleteGeoAudit(user, projectId, auditId);
    else if (op === 'reread') await geo.rereadGeoAudit(user, projectId, auditId, await lang());
    else return { error: 'Invalid request.' };
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/projects/${projectId}/brief`);
  revalidatePath(`/projects/${projectId}/results`);
  return { ok: op === 'delete' ? 'GEO audit deleted.' : 'Reading the GEO audit again.' };
}

export async function requestCreativeBriefAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  try {
    const user = await requireUserApi();
    const { requestCreativeBrief } = await import('@/creative/brief');
    await requestCreativeBrief(user, projectId);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/projects/${projectId}/results`);
  return { ok: 'Writing the creative brief. It appears below in a minute or two.' };
}

export async function manageCreativeBriefAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const briefId = String(formData.get('briefId') ?? '');
  const op = String(formData.get('op') ?? '');
  try {
    const user = await requireUserApi();
    const brief = await import('@/creative/brief');
    if (op === 'delete') await brief.deleteCreativeBrief(user, projectId, briefId);
    else if (op === 'regenerate') await brief.regenerateCreativeBrief(user, projectId, briefId);
    else return { error: 'Invalid request.' };
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/projects/${projectId}/results`);
  return { ok: op === 'delete' ? 'Creative brief deleted.' : 'Writing the brief again. It updates here in a minute or two.' };
}

export async function saveCreativeBriefAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const briefId = String(formData.get('briefId') ?? '');
  const fields: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (k.startsWith('f.')) fields[k.slice(2)] = String(v);
  const titles = formData.getAll('shotTitle').map(String);
  const prompts = formData.getAll('shotPrompt').map(String);
  try {
    const user = await requireUserApi();
    const { updateCreativeBrief } = await import('@/creative/brief');
    await updateCreativeBrief(user, projectId, briefId, { fields, shots: prompts.map((prompt, i) => ({ title: titles[i] ?? '', prompt })) });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/projects/${projectId}/results`);
  return { ok: 'Creative brief saved. The Word and Markdown downloads now carry your edits.' };
}

export async function translateContentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const kind = formData.get('kind') === 'debate' ? 'debate' : 'roundtable';
  try {
    const user = await requireUserApi();
    await requestTranslation(user, projectId, kind, String(formData.get('id') ?? ''));
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: 'Translating. This page shows it when it is ready.' };
}

/** Re-run or delete one earlier roundtable. */
export async function manageRoundtableAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get('projectId') ?? '');
  const id = String(formData.get('recordId') ?? '');
  const op = String(formData.get('op') ?? '');
  try {
    const user = await requireUserApi();
    if (!projectId || !id) return { error: 'Invalid request.' };
    if (op === 'delete') await deleteRoundtable(user, projectId, id);
    else if (op === 'rerun') await rerunRoundtable(user, projectId, id, await lang());
    else return { error: 'Invalid request.' };
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  redirect(`/projects/${projectId}/simulate` as Route);
}
