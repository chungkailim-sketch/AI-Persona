/**
 * The language a person wrote in: Chinese when Chinese characters outnumber half the Latin letters,
 * English when the text is in Latin script, and the fallback (the interface language) when the text
 * gives no sign either way. Results are written in the language the question was asked in.
 */
export function inputLanguage(text: string | null | undefined, fallback: 'en' | 'zh' = 'en'): 'en' | 'zh' {
  const t = text ?? '';
  const han = (t.match(/[㐀-鿿豈-﫿]/g) ?? []).length;
  const latin = (t.match(/[A-Za-z]/g) ?? []).length;
  if (han === 0 && latin === 0) return fallback;
  return han > latin / 2 ? 'zh' : 'en';
}
