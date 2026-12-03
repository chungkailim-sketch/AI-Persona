'use client';

import { useActionState } from 'react';
import { translateContentAction } from '../journeyActions';
import { FormMessages } from '@/ui/forms';
import { ContentTranslations } from '@/ui/i18n/ContentTranslations';
import type { FormState } from '../actions';

const empty: FormState = {};
const LABEL = { en: 'English', zh: '中文' } as const;

/**
 * The other language of a roundtable or debate. Results are shown in the language they were asked in
 * and are translated only when someone asks, with this button (translation spends model budget). A
 * stored translation is registered with the language switch, so it then shows in either language.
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
          {pending ? (
            <span>{`Translating into ${LABEL[target]}…`}</span>
          ) : Object.keys(entries).length > 0 ? (
            <span>{`${LABEL[target]} translation incomplete (${missing})`}</span>
          ) : (
            <span>Shown in the language it was asked in.</span>
          )}
          {!pending && canRun && (
            <button type="submit" className="rounded-full border border-line px-3 py-1 text-xs font-medium text-link hover:bg-surface">
              {`Translate into ${LABEL[target]}`}
            </button>
          )}
          <FormMessages state={state} />
        </form>
      )}
    </>
  );
}
