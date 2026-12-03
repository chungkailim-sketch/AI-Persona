'use client';

import { useActionState } from 'react';
import { manageRoundtableAction, startRoundtableAction } from '../journeyActions';
import { RecordActions } from '@/ui/records/RecordActions';
import { FormMessages, SubmitButton } from '@/ui/forms';
import type { FormState } from '../actions';

const empty: FormState = {};

export function StartRoundtableButton({
  projectId,
  label,
  hypotheses = [],
  defaultHypothesis = '',
  initial,
  editing = false,
}: {
  projectId: string;
  label: string;
  hypotheses?: string[];
  defaultHypothesis?: string;
  /**
   * The question and categories the form starts from: the brief's, or an earlier roundtable's when
   * editing it. Either can be changed to start a new discussion; the brief itself is not changed.
   */
  initial: { question: string; categories: string[]; mode: 'auto' | 'all' };
  editing?: boolean;
}) {
  const [state, action] = useActionState(startRoundtableAction, empty);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      {editing && <p className="rounded border border-info/40 bg-info-soft px-3 py-2 text-xs text-ink">Editing an earlier roundtable. Change anything and run it; the result is saved as a new roundtable.</p>}
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs font-semibold text-ink-muted">Question</span>
        <textarea name="question" rows={3} required minLength={10} maxLength={600} defaultValue={initial.question} className="rounded border border-line bg-surface px-2.5 py-1.5 text-sm text-ink" />
        <span className="text-xs text-ink-subtle">Starts from the brief. Change it to start a new discussion beyond the brief; the brief itself stays as it is.</span>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs font-semibold text-ink-muted">Categories (one per line)</span>
        <textarea name="categories" rows={5} required defaultValue={initial.categories.join('\n')} className="rounded border border-line bg-surface px-2.5 py-1.5 text-sm text-ink" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs font-semibold text-ink-muted">Hypothesis to test (optional)</span>
        <input
          type="text"
          name="hypothesis"
          list="roundtable-hypotheses"
          maxLength={1000}
          defaultValue={defaultHypothesis}
          placeholder="e.g. Younger, higher-income personas are the most open to Chinese beauty brands"
          className="rounded border border-line bg-surface px-2.5 py-1.5 text-sm text-ink"
        />
        <datalist id="roundtable-hypotheses">
          {hypotheses.map((h) => <option key={h} value={h} />)}
        </datalist>
        <span className="text-xs text-ink-subtle">Each persona also takes a position on it, alone. Those positions open the debate when you test it.</span>
      </label>
      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1 text-xs font-semibold text-ink-muted">Who answers</legend>
        <label className="flex items-start gap-2 text-ink">
          <input type="radio" name="mode" value="auto" defaultChecked={initial.mode !== 'all'} className="mt-1" />
          <span><strong>Relevant personas only</strong> (recommended)<br /><span className="text-xs text-ink-muted">The model activates the personas that fit the question, such as only Indonesian personas for a question about Indonesia. Each decision is shown with its reason.</span></span>
        </label>
        <label className="flex items-start gap-2 text-ink">
          <input type="radio" name="mode" value="all" defaultChecked={initial.mode === 'all'} className="mt-1" />
          <span><strong>Every persona</strong></span>
        </label>
      </fieldset>
      <SubmitButton pendingLabel="Starting…">{label}</SubmitButton>
      <FormMessages state={state} />
    </form>
  );
}

/** Edit, re-run, download and delete under one earlier roundtable. */
export function RoundtableRecordActions({ projectId, roundtableId, status, canManage }: { projectId: string; roundtableId: string; status: string; canManage: boolean }) {
  return (
    <div className="px-5 pb-2 pt-1">
      <RecordActions
        action={manageRoundtableAction}
        projectId={projectId}
        recordId={roundtableId}
        status={status}
        editHref={`/projects/${projectId}/simulate?editRoundtable=${roundtableId}#question`}
        downloadHref={`/api/projects/${projectId}/roundtables/${roundtableId}/md`}
        canManage={canManage}
        noun="roundtable"
      />
    </div>
  );
}
