'use client';

import { useActionState } from 'react';
import { startRoundtableAction } from '../journeyActions';
import { FormMessages, SubmitButton } from '@/ui/forms';
import type { FormState } from '../actions';

const empty: FormState = {};

export function StartRoundtableButton({ projectId, label, hypotheses = [], defaultHypothesis = '' }: { projectId: string; label: string; hypotheses?: string[]; defaultHypothesis?: string }) {
  const [state, action] = useActionState(startRoundtableAction, empty);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="projectId" value={projectId} />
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
          <input type="radio" name="mode" value="auto" defaultChecked className="mt-1" />
          <span><strong>Relevant personas only</strong> (recommended)<br /><span className="text-xs text-ink-muted">The model activates the personas that fit the question, such as only Indonesian personas for a question about Indonesia. Each decision is shown with its reason.</span></span>
        </label>
        <label className="flex items-start gap-2 text-ink">
          <input type="radio" name="mode" value="all" className="mt-1" />
          <span><strong>Every persona</strong></span>
        </label>
      </fieldset>
      <SubmitButton pendingLabel="Starting…">{label}</SubmitButton>
      <FormMessages state={state} />
    </form>
  );
}
