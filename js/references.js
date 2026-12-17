// References by division, not page (D130): older works with many editions are cited by book, chapter and section ("15.22", "15:22",
// "10.29.40", "XV.22", "19.24–26"), and Aquinas's Summa by part, question and article ("I-II, q. 94, a. 2", "I, q. 1, a. 10, ad 2").
// Shared by the draft check (build/draft-read.js) and the page that shows its results, so that both read a reference the same way.

// Book, chapter and section joined by dots or colons, the book in figures or Roman numerals, with an optional range in the last part.
const DIVISIONS = String.raw`(?:\d{1,4}|[IVXLC]{1,7})(?:\s?[.:]\s?\d{1,4}){1,3}(?:\s?[–-]\s?\d{1,4}(?:[.:]\d{1,4}){0,3})?`;

// Aquinas's Summa: a part (I, I-II, II-II, III, Ia, Ia IIae, 1a 2ae, Suppl.), then q. and usually a., then perhaps ad N, obj. N,
// s.c. (sed contra) or co. (the body of the article).
const PART = String.raw`(?:Suppl\.?|I{1,3}a?(?:\s?[-–]\s?|\s)?(?:I{1,2}(?:ae)?)?|[1-3]a(?:\s?[-–]?\s?[12]ae)?)`;
const AQUINAS = String.raw`(?:${PART}\s*,?\s*)?q(?:u|q)?\.\s*\d{1,3}(?:\s*,?\s*a(?:rt)?\.\s*\d{1,2})?(?:\s*,?\s*(?:ad\s*\d{1,2}|obj\.\s*\d{1,2}|s\.\s?c\.|co\.|resp\.))?`;

/** The pattern (source text) for a reference by division, for use inside a larger pattern: the Summa form first, then the others. */
export const DIVISION_PIN = `(?:${AQUINAS}|${DIVISIONS})`;

const WHOLE = new RegExp(String.raw`^\s*(?:${AQUINAS}|${DIVISIONS})\s*$`, 'iu');
const SUMMA = new RegExp(String.raw`^\s*${AQUINAS}\s*$`, 'iu');

/** The separate references of a locator that names several places: "1.3.10 and 1.4.11" → ["1.3.10", "1.4.11"] (D133). */
export function splitReferences(pin) {
  return String(pin ?? '')
    .split(/\s*(?:,|;|\band\b|&)\s*(?=(?:pp?\.\s*)?[0-9IVXLC])/u)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * What kind of reference a cited locator is: 'summa', 'division' (book, chapter, section) or null (a page, or anything else). A
 * locator naming several places is a division when every place is one ("1.3.10 and 1.4.11").
 */
export function divisionKind(pin) {
  const text = String(pin ?? '');
  if (text === '') return null;
  if (SUMMA.test(text) && /q/i.test(text)) return 'summa';
  if (WHOLE.test(text)) return 'division';
  const parts = splitReferences(text);
  return parts.length > 1 && parts.every((p) => WHOLE.test(p)) ? 'division' : null;
}
