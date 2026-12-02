'use client';

import { createContext, useActionState, useContext, useMemo, useState, type ReactNode } from 'react';
import { saveCastSelectionAction } from '../journeyActions';
import { FormMessages, SubmitButton } from '@/ui/forms';
import type { FormState } from '../actions';

const empty: FormState = {};

interface PanelState {
  ticked: Set<string>;
  toggle: (id: string) => void;
  editable: boolean;
}
const Ctx = createContext<PanelState | null>(null);

/**
 * The tickboxes on the persona cards and the bar that saves them. The ticked personas are approved
 * and become the panel the roundtable and the debate both run on.
 */
export function PanelProvider({ initial, editable, children }: { initial: string[]; editable: boolean; children: ReactNode }) {
  const [ticked, setTicked] = useState(() => new Set(initial));
  const value = useMemo<PanelState>(
    () => ({
      ticked,
      editable,
      toggle: (id) =>
        setTicked((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        }),
    }),
    [ticked, editable],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function PanelTick({ personaId, name }: { personaId: string; name: string }) {
  const s = useContext(Ctx);
  if (!s) return null;
  return (
    <label className="flex w-fit cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
      <input
        type="checkbox"
        checked={s.ticked.has(personaId)}
        onChange={() => s.toggle(personaId)}
        disabled={!s.editable}
        aria-label={`Select ${name} for the roundtable and debate`}
        className="h-4 w-4 accent-brand"
      />
      <span>Select</span>
    </label>
  );
}

export function PanelBar({ projectId, cohortId, total, saved }: { projectId: string; cohortId: string; total: number; saved: string[] }) {
  const s = useContext(Ctx);
  const [state, action] = useActionState(saveCastSelectionAction, empty);
  if (!s) return null;
  const savedSet = new Set(saved);
  const dirty = s.ticked.size !== savedSet.size || [...s.ticked].some((id) => !savedSet.has(id));
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="cohortId" value={cohortId} />
      {[...s.ticked].map((id) => <input key={id} type="hidden" name="personaIds" value={id} />)}
      <span className="text-sm text-ink">{`${s.ticked.size} of ${total} personas selected for the roundtable and debate`}</span>
      {s.editable && (dirty || saved.length === 0) && (
        <SubmitButton pendingLabel="Saving…">{saved.length === 0 ? `Approve selected (${s.ticked.size})` : `Save selection (${s.ticked.size})`}</SubmitButton>
      )}
      {saved.length > 0 && !dirty && <span className="rounded-sm border border-ok/40 bg-ok-soft px-2 py-1 text-sm font-medium text-ok">Approved</span>}
      <FormMessages state={state} />
    </form>
  );
}
