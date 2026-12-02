'use client';

import { useEffect } from 'react';
import { LANG_EVENT, registerEnglish, registerTranslations } from './translate';

/**
 * Registers the stored translation of a roundtable's or debate's text, so the language switch shows
 * it in both languages: English content gains its Chinese, Chinese content its English. Re-applies
 * the current language once registered, so text already on the page is swapped too.
 */
export function ContentTranslations({ source, entries }: { source: 'en' | 'zh'; entries: Record<string, string> }) {
  useEffect(() => {
    if (Object.keys(entries).length === 0) return;
    if (source === 'en') registerTranslations(entries);
    else registerEnglish(entries);
    const current = document.documentElement.dataset.lang === 'zh' ? 'zh' : 'en';
    window.dispatchEvent(new CustomEvent(LANG_EVENT, { detail: current }));
  }, [source, entries]);
  return null;
}
