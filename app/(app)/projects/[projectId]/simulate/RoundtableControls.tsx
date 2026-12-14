'use client';

import { useActionState, useState, type ReactNode } from 'react';
import { manageRoundtableAction, startRoundtableAction } from '../journeyActions';
import { RecordActions } from '@/ui/records/RecordActions';
import { FormMessages, SubmitButton } from '@/ui/forms';
import type { FormState } from '../actions';

const empty: FormState = {};

export function StartRoundtableButton({
  projectId,
  label,
  initial,
  editing = false,
  intro,
}: {
  projectId: string;
  label: string;
  /**
   * The question and categories the form starts from: the brief's, or an earlier roundtable's when
   * editing it. Either can be changed to start a new discussion; the brief itself is not changed.
   */
  initial: { question: string; categories: string[]; mode: 'auto' | 'all' };
  editing?: boolean;
  /** Lines shown under the question and categories (who answers, notes). */
  intro?: ReactNode;
}) {
  const [state, action] = useActionState(startRoundtableAction, empty);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      <p className="eyebrow">Step 1 · Ask the panel</p>
      {editing && <p className="rounded border border-info/40 bg-info-soft px-3 py-2 text-xs text-ink">Editing an earlier roundtable. Change anything and run it; the result is saved as a new roundtable.</p>}
      <QuestionEditor question={initial.question} categories={initial.categories} />
      {intro}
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

/**
 * The question and its categories, edited in place: the question reads as the heading and the
 * categories as chips, as on the read-only view. Starts from the brief; a change starts a new
 * discussion beyond it, and the brief itself is not changed.
 */
function QuestionEditor({ question, categories }: { question: string; categories: string[] }) {
  const [cats, setCats] = useState(categories);
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (v && !cats.includes(v) && cats.length < 12) setCats([...cats, v]);
    setDraft('');
  };
  return (
    <div className="flex flex-col gap-2">
      <textarea
        name="question"
        aria-label="Question"
        rows={3}
        required
        minLength={10}
        maxLength={600}
        defaultValue={question}
        className="w-full resize-y rounded border border-dashed border-line bg-transparent px-2 py-1 text-lg font-semibold leading-snug text-ink hover:border-line-strong focus:border-solid focus:border-brand focus:outline-none"
      />
      <input type="hidden" name="categories" value={cats.join('\n')} />
      <ul className="flex flex-wrap items-center gap-1.5" aria-label="Categories">
        {cats.map((c) => (
          <li key={c} className="inline-flex items-center gap-1 rounded-sm border border-line bg-bg py-0.5 pl-2 pr-1 text-xs text-ink-muted">
            <span>{c}</span>
            <button type="button" onClick={() => setCats(cats.filter((x) => x !== c))} aria-label={`Remove ${c}`} className="rounded px-1 text-ink-subtle hover:bg-surface hover:text-danger">
              ×
            </button>
          </li>
        ))}
        <li>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
            onBlur={add}
            maxLength={60}
            placeholder="+ Add a category"
            aria-label="Add a category"
            className="w-36 rounded-sm border border-dashed border-line bg-transparent px-2 py-0.5 text-xs text-ink focus:border-solid focus:border-brand focus:outline-none"
          />
        </li>
      </ul>
      {cats.length < 2 && <p className="text-xs text-warn">List at least two categories.</p>}
      <p className="text-xs text-ink-subtle">Starts from the brief. Change the question or the categories to start a new discussion beyond the brief; the brief itself stays as it is.</p>
    </div>
  );
}

/** Edit, re-run, download and delete under one earlier roundtable. */
export function RoundtableRecordActions({ projectId, roundtableId, status, canManage, compact = false }: { projectId: string; roundtableId: string; status: string; canManage: boolean; compact?: boolean }) {
  return (
    <div className={compact ? 'px-3.5 pb-2' : 'px-5 pb-2 pt-1'}>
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
