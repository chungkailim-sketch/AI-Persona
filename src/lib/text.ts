/**
 * Shortening text for display and storage without leaving a word cut in half.
 *
 * `slice(0, n)` is wrong for anything a person reads: it stops at exactly n characters, so a card can
 * end "…makes the weekend drive feel mo" with nothing to say the text was cut. `clip` ends on a whole
 * sentence when one fits, otherwise on a whole word followed by "…", so a shortened text reads as
 * shortened and never as a typo.
 */

/** Scripts written without spaces between words (Chinese, Japanese, Korean, Thai). */
const UNSPACED = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const SENTENCE_END = /[。！？]/;
/** Where an unspaced-script text may be cut: after a clause or list break. */
const CLAUSE_BREAK = /[，、；：,;:]/;
const TRAILING = /[\s,;:、，；：\-–—(（"“'‘]+$/u;

/** Drop a lone high surrogate left at the end of a cut, which would print as a broken character. */
function whole(s: string): string {
  const last = s.charCodeAt(s.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? s.slice(0, -1) : s;
}

/**
 * At most `max` characters of `input`, trimmed.
 *
 *  - Text that fits is returned as it is.
 *  - A single token (an id, a URL, a domain) is cut hard with no ellipsis: there is no word to end on,
 *    and an ellipsis would corrupt it.
 *  - Otherwise the text ends on the last whole sentence if that keeps most of it, else on the last
 *    whole word (or clause break, for Chinese, Japanese, Korean and Thai) followed by "…".
 */
export function clip(input: string, max: number): string {
  const s = input.trim();
  if (max <= 0) return '';
  if (s.length <= max) return s;
  const unspaced = UNSPACED.test(s);
  if (max < 4 || (!/\s/.test(s) && !unspaced)) return whole(s.slice(0, max));

  const room = max - 1; // the ellipsis takes one character
  // 1. A whole sentence, if it keeps at least 60% of what fits.
  for (let i = room - 1; i >= Math.ceil(room * 0.6); i--) {
    const ch = s[i]!;
    if (SENTENCE_END.test(ch) || (/[.!?]/.test(ch) && (i + 1 >= s.length || /\s/.test(s[i + 1]!)))) return s.slice(0, i + 1);
  }
  // 2. A whole word, or a clause break in an unspaced script.
  let head = whole(s.slice(0, room));
  // The cut may already fall between two words, in which case the last word fits whole.
  if (!/\s/.test(s[head.length]!) && !(unspaced && CLAUSE_BREAK.test(s[head.length]!))) {
    const floor = Math.ceil(room * 0.5);
    for (let i = head.length - 1; i >= floor; i--) {
      const ch = head[i]!;
      if (/\s/.test(ch) || (unspaced && CLAUSE_BREAK.test(ch))) {
        head = head.slice(0, i);
        break;
      }
    }
  }
  // 3. No break to end on (one very long word, or unspaced text): keep what fits.
  return `${head.replace(TRAILING, '')}…`;
}

/** The lengths text is capped at, so already-stored text cut at one of them can be recognised. */
export const KNOWN_CUT_LENGTHS = new Set<number>();

/**
 * Does this look like text that was cut at `limits` by a blind slice: exactly a cap long, no final
 * punctuation or closing mark, and made of words rather than being an id or URL?
 */
export function looksCut(s: string, limits: ReadonlySet<number> = KNOWN_CUT_LENGTHS): boolean {
  if (s.length < 20 || !limits.has(s.length)) return false;
  if (!/\s/.test(s) && !UNSPACED.test(s)) return false;
  return !/[.!?。！？…"”'’)\]】）」』%]$/.test(s);
}
