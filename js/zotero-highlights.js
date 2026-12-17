// "My highlights in Zotero" (D114): the owner's own highlights and notes on a source's copy, read from Zotero on this computer when the
// reader opens the box. Shown only where the private library map lists a Zotero item for the source (the reader's own machine); never in
// a pack, the public site or an export. They are the reader's marks, not part of the record, and are shown as plain text.

import { el } from './ui.js';

const KEY = /^[A-Z0-9]{8}$/;
const COLOUR = /^#[0-9a-f]{6}$/;

/** Asks the local server for the highlights: { ok: true, highlights } or { ok: false, status }. */
export async function loadHighlights(
  sourceId,
  { fetchImpl = globalThis.fetch?.bind(globalThis), baseUrl = './' } = {},
) {
  if (!/^[\w.-]{1,120}$/.test(sourceId)) return { ok: false, status: 400 };
  try {
    const response = await fetchImpl(`${baseUrl}private/highlights/${encodeURIComponent(sourceId)}.json`, {
      cache: 'no-store',
    });
    if (!response.ok) return { ok: false, status: response.status, message: await response.text() };
    const body = await response.json();
    return { ok: true, highlights: Array.isArray(body?.highlights) ? body.highlights : [] };
  } catch {
    return { ok: false, status: 0 };
  }
}

const words = (text) =>
  String(text ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * The quotation a highlight is part of, or that is part of it: the first whose words run inside the highlight's (or the reverse), or
 * that shares a run of eight words with it. Null when none does.
 */
export function quotationOf(text, quotes) {
  const mine = words(text);
  if (mine.length < 4) return null;
  const joined = ` ${mine.join(' ')} `;
  const runs = new Set();
  for (let i = 0; i + 8 <= mine.length; i += 1) runs.add(mine.slice(i, i + 8).join(' '));
  for (const q of quotes) {
    const theirs = words(q.text);
    if (theirs.length < 4) continue;
    const other = ` ${theirs.join(' ')} `;
    if (joined.includes(other) || other.includes(joined)) return q;
    for (let i = 0; i + 8 <= theirs.length; i += 1) if (runs.has(theirs.slice(i, i + 8).join(' '))) return q;
  }
  return null;
}

/** The zotero:// link that opens the copy in Zotero at the highlight. */
export function openInZotero(h) {
  if (!KEY.test(h.attachment ?? '') || !KEY.test(h.key ?? '')) return null;
  const page = Number.isInteger(h.pageIndex) && h.pageIndex >= 0 ? `page=${h.pageIndex + 1}&` : '';
  return `zotero://open-pdf/library/items/${h.attachment}?${page}annotation=${h.key}`;
}

const PROBLEMS = { 503: 'hl_closed', 404: 'hl_none_item' };

/**
 * The folded box. `quotes` are the record's quotations (with `href` to each), for marking a highlight that is also one of them. The
 * highlights are fetched the first time the box is opened.
 */
export function highlightsBlock(ctx, sourceId, quotes = [], { load = loadHighlights } = {}) {
  const { doc, t } = ctx;
  const body = el(doc, 'div', { id: 'my-highlights-body' });
  const status = el(doc, 'p', { class: 'hint', role: 'status', id: 'my-highlights-status' });
  const box = el(
    doc,
    'details',
    { id: 'my-highlights' },
    el(doc, 'summary', { text: t('hl_title') }),
    el(doc, 'p', { class: 'hint', text: t('hl_note') }),
    status,
    body,
  );
  let loaded = false;
  const fill = async () => {
    status.textContent = t('hl_loading');
    const result = await load(sourceId, { baseUrl: ctx.baseUrl });
    if (!result.ok) {
      const off = result.status === 503 && /api-off/.test(result.message ?? '');
      status.textContent = t(off ? 'hl_api_off' : (PROBLEMS[result.status] ?? 'hl_failed'));
      loaded = false;
      return;
    }
    status.textContent =
      result.highlights.length === 0
        ? t('hl_empty')
        : result.highlights.length === 1
          ? t('hl_count_one')
          : t('hl_count', { n: result.highlights.length });
    const list = el(doc, 'ol', { class: 'highlights' });
    for (const h of result.highlights) {
      const colour = COLOUR.test(h.colour ?? '') ? h.colour : null;
      const quote = h.text ? quotationOf(h.text, quotes) : null;
      const link = openInZotero(h);
      const facts = [
        h.page ? t('hl_page', { page: String(h.page) }) : null,
        h.type === 'note' || h.type === 'text' ? t('hl_type_note') : null,
      ].filter(Boolean);
      const item = el(
        doc,
        'li',
        { class: 'highlight' },
        h.text ? el(doc, 'blockquote', { class: 'highlight-text', text: String(h.text) }) : '',
        h.comment ? el(doc, 'p', { class: 'highlight-comment', text: String(h.comment) }) : '',
        el(
          doc,
          'p',
          { class: 'highlight-meta' },
          facts.join(' · '),
          quote
            ? [
                facts.length > 0 ? ' · ' : '',
                quote.href ? el(doc, 'a', { href: quote.href, text: t('hl_quoted') }) : t('hl_quoted'),
              ]
            : '',
          link ? [' · ', el(doc, 'a', { href: link, class: 'open-highlight', text: t('hl_open') })] : '',
        ),
      );
      // Zotero's own colour for the mark, as a bar beside it (a checked colour, set through the style object, not markup).
      if (colour) item.style.borderLeftColor = colour;
      list.append(item);
    }
    body.replaceChildren(list);
  };
  box.addEventListener('toggle', () => {
    if (box.open && !loaded) {
      loaded = true;
      fill();
    }
  });
  return box;
}
