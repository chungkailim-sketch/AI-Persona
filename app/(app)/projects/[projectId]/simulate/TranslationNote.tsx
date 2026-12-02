'use client';

import { useActionState } from 'react';
import { translateContentAction } from '../journeyActions';
import { FormMessages, SubmitButton } from '@/ui/forms';
import { ContentTranslations } from '@/ui/i18n/ContentTranslations';
import type { FormState } from '../actions';

const empty: FormState = {};
const LABEL = { en: 'English', zh: '中文' } as const;

/**
 * The other language of a roundtable or debate: registers the stored translation with the language
 * switch, and says when part of it is still being prepared (with a button to try again).
 */
export function TranslationNote({
  projectId,
  kind,
  id,
  source,
  target,
  entries,
  missing,
  pending,
  canRun,
}: {
  projectId: string;
  kind: 'roundtable' | 'debate';
  id: string;
  source: 'en' | 'zh';
  target: 'en' | 'zh';
  entries: Record<string, string>;
  missing: number;
  pending: boolean;
  canRun: boolean;
}) {
  const [state, action] = useActionState(translateContentAction, empty);
  return (
    <>
      <ContentTranslations source={source} entries={entries} />
      {missing > 0 && (
        <form action={action} className="flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="id" value={id} />
          <span>{pending ? `${LABEL[target]} translation pending…` : `${LABEL[target]} translation incomplete (${missing})`}</span>
          {!pending && canRun && <SubmitButton pendingLabel="Queuing…">{`Translate into ${LABEL[target]}`}</SubmitButton>}
          <FormMessages state={state} />
        </form>
      )}
    </>
  );
}
