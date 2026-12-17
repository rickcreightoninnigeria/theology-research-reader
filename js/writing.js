// "My writing" (D97, stage 2): the owner's checked drafts, to reread, search and verify. Everything comes from the local server on
// the owner's own computer (/private/writing…); anywhere else there is nothing to ask and the pages do not appear. The draft's words
// and the source passages are only ever put on the page as text.

import { dateLocale } from './i18n.js';
import { draftClaude } from './ask-claude.js';
import { chatFindings, chatFound, chatPanel } from './chat-reports.js';
import { citationPanel } from './citation-panel.js';
import { supportBlock } from './support.js';
import {
  newerVersion,
  organisePanel,
  publicationLine,
  publicationPanel,
  renameBookControl,
  takeNotice,
} from './writing-library.js';
import { isLocalHost } from './my-library.js';
import { divisionKind } from './references.js';
import { el } from './ui.js';

const ZOTERO_KEY = /^[A-Z0-9]{8}$/;

async function getJson(ctx, path) {
  const fetchImpl = ctx.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const response = await fetchImpl(`${ctx.baseUrl}private/${path}`, { cache: 'no-store' });
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json'))
    throw new Error(`No answer for ${path}`);
  return response.json();
}

/** The list of drafts and the token for changes, or null where there is none (anywhere but the owner's own computer). */
/** What this page expects the server to be able to do (see WRITING_API in build/writing.js, D123). */
export const WRITING_API = 6;

/** True when the server is older than this page: a desktop app left open while TRR was updated. */
export const serverIsOlder = (writing) => Number(writing?.api ?? 1) < WRITING_API;

/** What a failed action says: that the server is older than the page, when it is, and otherwise that it did not work. */
export const failedText = (ctx) => ctx.t(serverIsOlder(ctx.writing) ? 'wr_server_older' : 'wr_failed');

/** A warning at the top of the My writing pages when the server is older than the page. */
const olderWarning = (ctx) =>
  serverIsOlder(ctx.writing)
    ? el(ctx.doc, 'p', { class: 'warning', role: 'note', id: 'server-older', text: ctx.t('wr_server_older') })
    : null;

export async function loadWriting({
  fetchImpl = globalThis.fetch?.bind(globalThis),
  baseUrl = './',
  hostname = globalThis.location?.hostname,
} = {}) {
  if (!isLocalHost(hostname)) return null;
  try {
    const list = await getJson({ fetchImpl, baseUrl }, 'writing.json');
    return typeof list?.token === 'string' && Array.isArray(list.drafts) ? list : null;
  } catch {
    return null;
  }
}

export function post(ctx, request) {
  const fetchImpl = ctx.fetchImpl ?? globalThis.fetch.bind(globalThis);
  return fetchImpl(`${ctx.baseUrl}private/writing`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-open-token': ctx.writing.token },
    body: JSON.stringify(request),
  });
}

async function send(ctx, request) {
  try {
    return (await post(ctx, request)).ok;
  } catch {
    return false;
  }
}

const ADD_PROBLEMS = { 409: 'wr_add_busy', 415: 'wr_add_type', 501: 'wr_add_no_window' };

/** "Add a draft": the computer opens its own file window, the chosen file is checked, and its page is shown. */
function addDraft(ctx) {
  const { doc, t } = ctx;
  const status = el(doc, 'p', { class: 'hint', role: 'status' });
  const button = el(doc, 'button', { type: 'button', id: 'add-draft', text: t('wr_add') });
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.className = 'working';
    status.textContent = t('wr_add_working');
    let problem = 'wr_add_failed';
    try {
      const response = await post(ctx, { action: 'add' });
      if (response.ok) {
        const { id } = await response.json();
        button.disabled = false;
        status.className = 'hint';
        status.textContent = '';
        if (id) await ctx.added(id);
        return;
      }
      problem = ADD_PROBLEMS[response.status] ?? problem;
    } catch {
      // said below
    }
    button.disabled = false;
    status.className = 'hint';
    status.textContent = t(problem);
  });
  return el(doc, 'div', { class: 'writing-add' }, el(doc, 'p', {}, button), status);
}

/** The source's words a quotation is compared with: the passage the check found, or else the one the owner pasted (D150). */
const sourceWords = (check) => check?.passage?.match ?? check?.located?.pasted?.passage?.match ?? null;

const range = (t, [a, b]) =>
  b === null ? t('wr_from_page', { page: a }) : a === b ? t('wr_page', { page: a }) : t('wr_pages', { from: a, to: b });

/** What differs between a quotation and a damaged text of it (D145): "“pronounced” reads “nounced”; “of” is missing". */
const damageWhat = (t, damage) =>
  (damage ?? [])
    .map((d) =>
      d.quoted === null
        ? t('wr_damage_extra', { copy: d.copy })
        : d.copy === null
          ? t('wr_damage_missing', { quoted: d.quoted })
          : t('wr_damage_reads', { quoted: d.quoted, copy: d.copy }),
    )
    .join('; ');

/** What the check found about a quotation's words: { level: "ok" | "check" | "unknown", text }. */
export function wordsLine(t, check) {
  const line = (level, key, params) => ({ level, text: t(key, params) });
  // Compared with a passage the owner pasted (D150): said as such, never as the check's own finding.
  if (check.pasted) {
    const params = { matched: check.matched, of: check.of, what: damageWhat(t, check.damage) };
    if (['exact', 'capitals'].includes(check.result)) return line('ok', `wr_pasted_${check.result}`);
    if (['words', 'damaged', 'partial'].includes(check.result))
      return line('check', `wr_pasted_${check.result}`, params);
    return line('check', 'wr_pasted_not_found');
  }
  // A short quotation is looked for only where it is cited, and says so (D137).
  if (check.result === 'exact' && check.short) return line('ok', 'wr_q_short_found');
  if (check.result === 'exact') return line('ok', 'wr_q_exact');
  if (check.result === 'capitals') return line('ok', 'wr_q_capitals');
  if (check.result === 'words') return line('check', 'wr_q_words');
  if (check.result === 'partial') return line('check', 'wr_q_partial', { matched: check.matched, of: check.of });
  // Found in a copy whose text is damaged (D145): what differs is named, and only the owner can say it is the copy's fault.
  if (check.result === 'damaged')
    return line('check', 'wr_q_damaged', {
      matched: check.matched,
      of: check.of,
      what: damageWhat(t, check.damage),
    });
  if (check.result === 'not_found') return line('check', 'wr_q_not_found');
  if (check.result === 'too_short') return line('unknown', 'wr_q_short');
  if (check.result === 'no_work') return line('unknown', 'wr_q_no_work');
  if (check.missing?.length) {
    const searched = check.searched?.length ? `${t('wr_q_not_in', { names: check.searched.join('; ') })} ` : '';
    return { level: 'unknown', text: `${searched}${t('wr_q_missing', { names: check.missing.join('; ') })}` };
  }
  return line('unknown', 'wr_q_no_copy');
}

/** What the check found about the cited page. */
export function pageLine(t, page, pin) {
  const line = (level, key, params) => ({ level, text: t(key, params) });
  // A reference by book and chapter, checked against the copy's headings (D131): its `found` is { book, chapter }, not pages, so it
  // is worded before any page range is read.
  if (page.verdict?.startsWith('division_')) {
    const at = {
      // The reference it fits, when the footnote names several places (D133).
      pin: page.ref ?? pin,
      book: page.found?.book ?? '',
      chapter: page.found?.chapter ?? '',
    };
    const where = page.found?.book !== null && page.found?.book !== undefined ? 'book' : 'chapter';
    if (page.verdict === 'division_matches') return line('ok', `wr_p_div_matches_${where}`, at);
    if (page.verdict === 'division_differs') return line('check', `wr_p_div_differs_${where}`, at);
    return line('unknown', 'wr_p_div_unknown', at);
  }
  const place = {
    pin,
    share: page.share,
    chapter: page.chapter ?? '',
    range: Array.isArray(page.range) ? range(t, page.range) : '',
    found: Array.isArray(page.found) ? range(t, page.found) : '',
  };
  if (page.verdict === 'matches') return line('ok', 'wr_p_matches', place);
  if (page.verdict === 'differs') return line('check', 'wr_p_differs', place);
  if (page.verdict === 'outside_chapter') return line('check', 'wr_p_outside', place);
  if (page.verdict === 'in_chapter') return line('unknown', 'wr_p_inside', place);
  // A reference by book and chapter, or by the Summa's part, question and article, is not a page (D130).
  if (page.verdict === 'not_a_page') {
    const kind = divisionKind(pin);
    if (kind === 'summa') return line('unknown', 'wr_p_summa', place);
    if (kind === 'division') return line('unknown', 'wr_p_division', place);
    if (page.bySection) return line('unknown', 'wr_p_by_section', place);
    return line('unknown', 'wr_p_other', place);
  }
  if (page.verdict === 'no_page_cited')
    return page.found ? line('unknown', 'wr_p_none_found', place) : line('unknown', 'wr_p_none', place);
  return line('unknown', 'wr_p_cannot', place);
}

/** Where the owner found a quotation the check could not settle, against the citation (D137). */
export function locatedLine(t, check) {
  const { place, fits } = check.located;
  const params = { place, pin: check.pin ?? '' };
  if (fits === true) return { level: 'ok', text: t('wr_located_fits', params) };
  if (fits === false) return { level: 'check', text: t('wr_located_differs', params) };
  return { level: 'unknown', text: t('wr_located_unknown', params) };
}

const linesOf = (t, check) => {
  if (check.located && (!check.passage || check.page?.verdict !== 'matches')) {
    // The owner's own finding takes the place of the check's doubts about where it is; a passage they pasted, of its words (D150).
    const pasted = check.located.pasted;
    const words = check.passage
      ? [wordsLine(t, check)]
      : pasted
        ? [wordsLine(t, { ...pasted, pasted: true, short: false })]
        : [];
    // A pasted passage says nothing of the page: until the owner says where they found it, that is asked for.
    const place =
      check.located.place !== null
        ? [locatedLine(t, check)]
        : pasted && !check.passage
          ? [{ level: 'check', text: t('wr_pasted_no_place') }]
          : [];
    return [...words, ...place];
  }
  return [wordsLine(t, check), ...(check.page ? [pageLine(t, check.page, check.pin)] : [])];
};

/**
 * The things in a citation that can be marked: each quotation, or the citation itself when it quotes nothing. `flags` are the points
 * the check raises about it.
 */
export function itemsOf(t, data, note) {
  const conflicts = data.works.flatMap((w) =>
    w.conflicts
      .filter(([a]) => a.id === note.id)
      .map(([a, b]) => t('wr_conflict', { pin: a.pin, other: b.pin, label: b.label })),
  );
  const unread = note.unread.map((text) => t('wr_unread', { text }));
  const items = note.checks.map((check) => ({
    key: check.key,
    check,
    flags: linesOf(t, check)
      .filter((l) => l.level === 'check')
      .map((l) => l.text),
  }));
  // A quotation not found in a copy the check is unsure of may be in another file (D148).
  for (const item of items) {
    const w = data.works.find((x) => x.id === item.check.work);
    if (w && !item.check.passage && doubtText(t, w)) item.flags.push(t('wr_doubt_flag'));
  }
  // A paraphrase: the source and words the owner chose for it go with it (D151); words no longer in the paragraph are said so.
  if (items.length === 0 && note.citations.length > 0)
    items.push({
      key: note.key,
      check: null,
      flags: note.paraphrase?.lost ? [t('wr_para_lost')] : [],
      paraphrase: note.paraphrase ?? null,
    });
  if (items.length > 0) items[0].flags.push(...conflicts, ...unread);
  else if (unread.length > 0) items.push({ key: note.key, check: null, flags: unread });
  return items;
}

/**
 * The points a citation raises, for the "To fix" list (D143): a point raised by several of its quotations is said once, with how many
 * ("Two quotations not found in this copy."), not repeated.
 */
export function summaryWords(t, flags) {
  const counts = new Map();
  for (const f of flags) counts.set(f, (counts.get(f) ?? 0) + 1);
  return [...counts].map(([text, n]) => {
    if (n === 1) return text;
    const count = t('wr_count_words').split(',')[n - 2]?.trim() || String(n);
    return text === t('wr_q_not_found') ? t('wr_q_not_found_many', { count }) : t('wr_times', { text, n });
  });
}

/** "fix" (marked so), "look" (flagged and not yet marked), "ok" (every item marked correct) or "" for a citation. */
export function stateOf(items, verdicts) {
  if (items.some((i) => verdicts[i.key]?.verdict === 'fix')) return 'fix';
  if (items.some((i) => i.flags.length > 0 && verdicts[i.key]?.verdict !== 'ok')) return 'look';
  return items.length > 0 && items.every((i) => verdicts[i.key]?.verdict === 'ok') ? 'ok' : '';
}

const day = (ctx, iso) =>
  new Intl.DateTimeFormat(dateLocale(ctx.uiLanguage), { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );

export async function renderWritingList(ctx) {
  const { doc, t } = ctx;
  const main = el(doc, 'section', { class: 'writing' });
  main.append(el(doc, 'h1', { id: 'page-heading', text: t('nav_writing') }));
  if (!ctx.writing) {
    main.append(el(doc, 'p', { text: t('wr_none') }));
    return main;
  }
  const older = olderWarning(ctx);
  if (older) main.append(older);
  main.append(el(doc, 'p', { class: 'hint', text: t('wr_intro') }), addDraft(ctx));
  const notice = takeNotice('list');
  if (notice) main.append(el(doc, 'p', { class: 'hint', role: 'status', id: 'writing-notice', text: notice }));
  if (ctx.writing.drafts.length === 0) {
    main.append(el(doc, 'p', { text: t('wr_empty') }));
    return main;
  }
  const results = el(doc, 'div', { id: 'writing-results', 'aria-live': 'polite' });
  const input = el(doc, 'input', { type: 'search', id: 'writing-search' });
  const archived = el(doc, 'input', { type: 'checkbox', id: 'search-archived' });
  const archivedCount = ctx.writing.drafts.filter((d) => d.status === 'archived').length;
  const form = el(
    doc,
    'form',
    { role: 'search' },
    el(doc, 'label', { for: 'writing-search', text: t('wr_search') }),
    input,
    ' ',
    el(doc, 'button', { type: 'submit', text: t('nav_search') }),
    archivedCount > 0
      ? el(doc, 'div', {}, archived, ' ', el(doc, 'label', { for: 'search-archived' }, t('wr_search_archived')))
      : null,
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const q = input.value.trim();
    if (q === '') return results.replaceChildren();
    try {
      const also = archived.checked ? '&archived=1' : '';
      const found = (await getJson(ctx, `writing/search.json?q=${encodeURIComponent(q)}${also}`)).results;
      results.replaceChildren(
        el(doc, 'p', { class: 'hint', text: t('wr_results', { count: found.length }) }),
        el(
          doc,
          'ul',
          {},
          found.map((r) => {
            const at = r.note ?? `p-${r.paragraph}`;
            const view = r.note ? 'citations' : 'text';
            const href = ctx.href(`/writing/${r.id}`) + `?view=${view}&at=${at}`;
            return el(
              doc,
              'li',
              {},
              el(doc, 'a', { href, 'data-link': true, text: r.label ? `${r.name} · ${r.label}` : r.name }),
              el(doc, 'p', { text: r.text }),
            );
          }),
        ),
      );
    } catch {
      results.replaceChildren(el(doc, 'p', { text: t('wr_failed') }));
    }
  });
  main.append(form, results, draftLists(ctx));
  return main;
}

const NUMERIC = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function draftItem(ctx, d) {
  const { doc, t } = ctx;
  const chapter = d.chapter ? `${t('wr_chapter_number', { number: d.chapter })}: ` : '';
  // The title on its own line; the file, the count and the date of the check under it, smaller and grey (D110).
  const line = (text, cls = 'draft-detail') => el(doc, 'span', { class: cls, text });
  return el(
    doc,
    'li',
    { class: 'draft-item' },
    el(
      doc,
      'span',
      { class: 'draft-title' },
      chapter || null,
      el(doc, 'a', { href: ctx.href(`/writing/${d.id}`), 'data-link': true, text: d.name }),
    ),
    line(t('wr_file', { name: d.fileName })),
    line(`${t('wr_citations_count', { count: d.citations })} · ${t('wr_checked', { date: day(ctx, d.checkedAt) })}`),
    d.kind === 'article' && publicationLine(ctx, d.publication)
      ? line(publicationLine(ctx, d.publication), 'draft-detail draft-publication')
      : null,
    d.state === 'current' ? null : line(t(`wr_state_${d.state}`), 'draft-detail draft-warning'),
  );
}

// Which groups the owner has folded on the list (D107), remembered on this computer: "<status>:books", "<status>:articles",
// "<status>:book:<name>". Everything starts unfolded.
const FOLDED_KEY = 'cl_writing_folded';
const readFolded = () => {
  try {
    return new Set(JSON.parse(globalThis.localStorage?.getItem(FOLDED_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
};
const saveFolded = (folded) => {
  try {
    globalThis.localStorage?.setItem(FOLDED_KEY, JSON.stringify([...folded]));
  } catch {
    // not remembered: the groups simply open unfolded next time
  }
};

/** A group that opens and closes by its heading, and is remembered as the owner left it. */
function foldable(ctx, { key, level, title, className, folded }, ...content) {
  const { doc } = ctx;
  const box = el(
    doc,
    'details',
    { class: `fold ${className}`, open: !folded.has(key) },
    el(doc, 'summary', {}, el(doc, level, { text: title, ...(className === 'fold-book' ? { class: 'book' } : {}) })),
    ...content,
  );
  const remember = (open) => {
    if (open) folded.delete(key);
    else folded.add(key);
    saveFolded(folded);
  };
  // Saved as the heading is clicked (or pressed with a key), not only when the browser later reports the change, so a quick reload
  // keeps it; the report covers changes made any other way (the pencil unfolding a book, say).
  box.querySelector('summary').addEventListener('click', () => remember(!box.open));
  box.addEventListener('toggle', () => remember(box.open));
  return box;
}

/** One status's drafts: each book with its chapters in order, then the articles; each group folds by its heading (D107). */
function grouped(ctx, drafts, status) {
  const { doc, t } = ctx;
  const folded = readFolded();
  const list = (items) =>
    el(
      doc,
      'ul',
      {},
      items.map((d) => draftItem(ctx, d)),
    );
  const chapters = drafts.filter((d) => d.kind === 'chapter');
  const books = [...new Set(chapters.map((d) => d.book))].sort(NUMERIC.compare);
  // Numbered chapters in order of their numbers, then the others by name.
  const inOrder = (a, b) =>
    Number(a.chapter === '') - Number(b.chapter === '') ||
    NUMERIC.compare(a.chapter, b.chapter) ||
    NUMERIC.compare(a.name, b.name);
  const articles = drafts.filter((d) => d.kind !== 'chapter');
  return [
    ...(books.length > 0
      ? [
          foldable(
            ctx,
            { key: `${status}:books`, level: 'h2', title: t('wr_books'), className: 'fold-books', folded },
            ...books.map((book) => {
              // The pencil stands outside the title (so clicking it does not fold the book) but at the end of its line, and stays
              // there when the book is folded; the form opens under the title.
              let group = null;
              const rename = renameBookControl(ctx, book, { reveal: () => (group.open = true) });
              group = foldable(
                ctx,
                { key: `${status}:book:${book}`, level: 'h3', title: book, className: 'fold-book', folded },
                rename.form,
                list(chapters.filter((d) => d.book === book).sort(inOrder)),
              );
              return el(doc, 'div', { class: 'book-group' }, group, rename.button);
            }),
          ),
        ]
      : []),
    ...(articles.length > 0
      ? [
          foldable(
            ctx,
            { key: `${status}:articles`, level: 'h2', title: t('wr_articles'), className: 'fold-articles', folded },
            list(articles),
          ),
        ]
      : []),
  ];
}

const TAB_KEY = 'cl_writing_tab';
// A published article has a tab of its own (D112), whatever its working status, unless it is archived.
const STATUS_TABS = ['active', 'completed', 'published', 'archived'];
const tabOf = (d) =>
  d.status !== 'archived' && d.kind === 'article' && d.publication?.state === 'published' ? 'published' : d.status;

/**
 * Active, completed and archived drafts as three tabs side by side (D107), each with its count. The tab chosen is kept in the address
 * (?status=…), so Back returns to it, and remembered for the next visit.
 */
function draftLists(ctx) {
  const { doc, t } = ctx;
  const of = (status) => ctx.writing.drafts.filter((d) => tabOf(d) === status);
  const box = el(doc, 'div', { id: 'draft-list' });
  const bar = el(doc, 'div', { class: 'writing-tabs', role: 'group', 'aria-label': t('wr_status_tabs') });
  const buttons = new Map();
  const panels = new Map();
  const EMPTY = {
    active: 'wr_no_active',
    completed: 'wr_no_completed',
    published: 'wr_no_published',
    archived: 'wr_no_archived',
  };
  for (const status of STATUS_TABS) {
    const drafts = of(status);
    const button = el(doc, 'button', {
      type: 'button',
      id: `tab-${status}`,
      'aria-controls': `${status}-drafts`,
      text: t('wr_status_count', { name: t(`wr_status_${status}`), count: drafts.length }),
    });
    const panel = el(
      doc,
      'div',
      { id: `${status}-drafts`, class: 'status-panel', 'aria-labelledby': `tab-${status}` },
      ...(drafts.length > 0 ? grouped(ctx, drafts, status) : [el(doc, 'p', { class: 'hint', text: t(EMPTY[status]) })]),
    );
    buttons.set(status, button);
    panels.set(status, panel);
    bar.append(button);
  }
  const show = (status, { remember = true } = {}) => {
    for (const s of STATUS_TABS) {
      buttons.get(s).setAttribute('aria-pressed', String(s === status));
      panels.get(s).hidden = s !== status;
    }
    if (!remember) return;
    try {
      globalThis.localStorage?.setItem(TAB_KEY, status);
    } catch {
      // not remembered
    }
    const url = new URL(globalThis.location.href);
    if (status === 'active') url.searchParams.delete('status');
    else url.searchParams.set('status', status);
    globalThis.history?.replaceState(globalThis.history.state, '', url);
  };
  for (const s of STATUS_TABS) buttons.get(s).addEventListener('click', () => show(s));
  let start = new URLSearchParams(globalThis.location?.search ?? '').get('status');
  if (!STATUS_TABS.includes(start)) {
    try {
      start = globalThis.localStorage?.getItem(TAB_KEY);
    } catch {
      start = null;
    }
  }
  show(STATUS_TABS.includes(start) ? start : 'active', { remember: false });
  box.append(bar, ...panels.values());
  return box;
}

/** A button that asks the local server for something and says how it went. */
function action(ctx, { label, request, then, working = null, attrs = {} }) {
  const { doc } = ctx;
  const status = el(doc, 'span', { class: 'hint', role: 'status' });
  const button = el(doc, 'button', { type: 'button', ...attrs, text: label });
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.className = working ? 'working' : 'hint';
    status.textContent = working ?? '';
    const ok = await send(ctx, request);
    button.disabled = false;
    status.className = 'hint';
    status.textContent = ok ? '' : ` ${failedText(ctx)}`;
    if (ok) await then?.(status);
  });
  return el(doc, 'span', { class: 'writing-action' }, button, status, ' ');
}

const opened = (ctx) => (status) => {
  status.textContent = ` ${ctx.t('lib_opened')}`;
  setTimeout(() => (status.textContent = ''), 4000);
};

/** The owner's mark on one item: correct, needs fixing or unmarked, with a note of their own. */
function marks(ctx, data, item, changed) {
  const { doc, t } = ctx;
  const saved = data.verdicts[item.key] ?? { verdict: null, note: '' };
  let verdict = saved.verdict ?? null;
  const status = el(doc, 'span', { class: 'hint', role: 'status' });
  const note = el(doc, 'textarea', { rows: '2', 'aria-label': t('wr_note'), placeholder: t('wr_note') });
  note.value = saved.note ?? '';
  const buttons = ['ok', 'fix'].map((value) => {
    const button = el(doc, 'button', {
      type: 'button',
      class: `mark mark-${value}`,
      'aria-pressed': String(verdict === value),
      text: t(`wr_mark_${value}`),
    });
    button.addEventListener('click', () => save(verdict === value ? null : value));
    return button;
  });
  async function save(next) {
    status.textContent = '';
    const text = note.value.trim();
    if (!(await send(ctx, { id: data.id, action: 'mark', key: item.key, verdict: next, note: text }))) {
      status.textContent = t('wr_failed');
      return;
    }
    verdict = next;
    data.verdicts[item.key] = { verdict, note: text };
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.classList.contains(`mark-${verdict}`)));
    status.textContent = t('wr_saved');
    changed();
  }
  note.addEventListener('change', () => save(verdict));
  return el(doc, 'div', { class: 'marks' }, el(doc, 'p', {}, buttons[0], ' ', buttons[1], ' ', status), note);
}

const workName = (ctx, work) => {
  const { doc } = ctx;
  return el(doc, 'span', {}, `${work.author}, `, el(doc, 'i', { text: work.title }));
};

/**
 * "Show in Zotero" for a work the draft cites from Zotero: a small button with Zotero's icon, after the whole reference, with its name
 * as a tooltip and for screen readers (D126). Null when the work has no Zotero item.
 */
const zoteroButton = (ctx, work) => {
  const { doc, t } = ctx;
  if (!work.zotero || !ZOTERO_KEY.test(work.zotero)) return null;
  return el(
    doc,
    'a',
    {
      class: 'zotero-button',
      href: `zotero://select/library/items/${work.zotero}`,
      title: t('wr_pub_show_zotero'),
      'aria-label': t('wr_pub_show_zotero'),
    },
    el(doc, 'img', { src: 'images/zotero.png', alt: '', width: '16', height: '16' }),
  );
};

/** The paragraph, with a footnote's place marked. */
// A word's form for comparing: letters and digits only, lower case, without accents (quotation marks and dashes do not count).
const wordKey = (word) =>
  word
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The owner's quotation compared word by word with the passage found in the source: [{ text, kind }], where kind is 'same', 'differs'
 * (a word the source does not have there), 'editorial' (a word in square brackets, the writer's own) or 'space'. Words are matched
 * by their longest common run, so an omission marked "…" leaves the words around it 'same'.
 */
export function quoteParts(quote, original) {
  const parts = String(quote)
    .split(/(\s+)/)
    .filter((p) => p !== '')
    .map((text) => ({ text, kind: /^\s+$/.test(text) ? 'space' : 'same', key: wordKey(text) }));
  const mine = parts.filter((p) => p.kind === 'same' && p.key !== '' && !/^\[.*\]$/.test(p.text));
  for (const p of parts) if (p.kind === 'same' && /^\[.*\]$/.test(p.text)) p.kind = 'editorial';
  const theirs = String(original)
    .split(/\s+/)
    .map(wordKey)
    .filter((k) => k !== '');
  // The longest common subsequence of the two lists of words.
  const rows = mine.length + 1;
  const cols = theirs.length + 1;
  const table = new Uint16Array(rows * cols);
  for (let i = mine.length - 1; i >= 0; i -= 1)
    for (let j = theirs.length - 1; j >= 0; j -= 1)
      table[i * cols + j] =
        mine[i].key === theirs[j]
          ? table[(i + 1) * cols + j + 1] + 1
          : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
  let i = 0;
  let j = 0;
  while (i < mine.length && j < theirs.length) {
    if (mine[i].key === theirs[j]) {
      i += 1;
      j += 1;
    } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
      mine[i].kind = 'differs';
      i += 1;
    } else j += 1;
  }
  for (; i < mine.length; i += 1) mine[i].kind = 'differs';
  return parts.map(({ text, kind }) => ({ text, kind }));
}

/** The owner's quotation, highlighted: green where it agrees with the source, red (and underlined) where a word differs. */
/**
 * The colour state of a quotation or paraphrase (D136): 'ok' (found as quoted, or marked correct), 'warn' (to look at), 'fix' (marked
 * needs fixing) or 'pending' (a paraphrase not yet marked correct). The owner's mark comes first.
 */
export function itemState(data, item) {
  const verdict = data.verdicts?.[item.key]?.verdict;
  if (verdict === 'fix') return 'fix';
  if (verdict === 'ok') return 'ok';
  if (!item.check) return 'pending';
  if (item.check.located?.fits === true && item.flags.length === 0) return 'ok';
  return item.flags.length > 0 || !item.check.passage ? 'warn' : 'ok';
}

// The colours (D136): a quotation green when right, a paraphrase blue when marked correct and yellow until then, orange to look at,
// red for a mistake. Each also has its own underline (solid, dashed, dotted, wavy), so that colour is not the only sign.
const HIGHLIGHT = {
  quote: { ok: 'hl-quote', warn: 'hl-warn', fix: 'hl-fix', pending: 'hl-warn' },
  paraphrase: { ok: 'hl-para', warn: 'hl-pending', fix: 'hl-fix', pending: 'hl-pending' },
  // The source a paraphrase rests on (D151): green once the owner has marked it correct, a paler green until then.
  source: { ok: 'hl-source', warn: 'hl-source-pending', fix: 'hl-fix', pending: 'hl-source-pending' },
};
const highlightClass = (kind, state) => `hl ${HIGHLIGHT[kind][state]}`;

/** Recolours every highlighted quotation and paraphrase in `root` from the owner's current marks. */
function repaint(root, data, itemsByKey) {
  for (const node of root.querySelectorAll('[data-item]')) {
    const item = itemsByKey.get(node.dataset.item);
    if (item) node.className = highlightClass(node.dataset.kind, itemState(data, item));
  }
}

/** Where the sentence before a footnote marker begins: after the last full stop, question or exclamation mark before it. */
export function sentenceStart(text, at) {
  const before = text.slice(0, at);
  let start = 0;
  for (const m of before.matchAll(/[.!?][”’"')\]]*\s+/g)) if (m.index + m[0].length < at) start = m.index + m[0].length;
  return start;
}

/**
 * Where a paragraph's quotations and paraphrases stand, for colouring the draft (D136): [{ start, end, kind, item }], none crossing a
 * footnote marker. A quotation is the nearest place of its words before its marker; a paraphrase, the sentence before its marker.
 */
/** Where a paraphrase stands in a paragraph: the words the owner chose (D151), nearest before the marker, or the sentence before it. */
export function paraphraseSpan(text, at, mine = null, previous = 0) {
  if (mine) {
    const before = text.lastIndexOf(mine, at - mine.length);
    const start = before >= previous ? before : text.indexOf(mine, previous);
    if (start >= 0) return { start, end: start + mine.length };
  }
  return { start: Math.max(previous, sentenceStart(text, at)), end: at };
}

export function textSpans(paragraph, itemsByNote) {
  const spans = [];
  let previous = 0;
  for (const m of paragraph.markers) {
    for (const item of itemsByNote.get(m.id) ?? []) {
      const words = item.check?.text ?? '';
      if (item.check && words !== '') {
        const start = paragraph.text.lastIndexOf(words, m.at - words.length);
        if (start >= previous && start + words.length <= m.at)
          spans.push({ start, end: start + words.length, kind: 'quote', item });
      } else if (!item.check && m.at > previous) {
        const { start, end } = paraphraseSpan(paragraph.text, m.at, item.paraphrase?.mine, previous);
        if (end > start) spans.push({ start, end, kind: 'paraphrase', item });
      }
    }
    previous = m.at;
  }
  // Overlapping spans (the same words quoted twice) keep the first.
  return spans
    .sort((a, b) => a.start - b.start)
    .filter((s, i, all) => i === 0 || s.start >= all.slice(0, i).reduce((end, x) => Math.max(end, x.end), 0));
}

/** The key to the colours, shown above the draft's text. */
function colourKey(ctx) {
  const { doc, t } = ctx;
  const swatch = (cls, key) => el(doc, 'li', {}, el(doc, 'mark', { class: `hl ${cls}`, text: t(key) }));
  return el(
    doc,
    'ul',
    { class: 'hint colour-key', 'aria-label': t('wr_key_label') },
    swatch('hl-quote', 'wr_key_quote'),
    swatch('hl-para', 'wr_key_para'),
    swatch('hl-pending', 'wr_key_pending'),
    swatch('hl-warn', 'wr_key_warn'),
    swatch('hl-fix', 'wr_key_fix'),
  );
}

function markedQuote(doc, quote, original, item = null, state = 'ok') {
  return el(
    doc,
    'mark',
    { class: highlightClass('quote', state), ...(item ? { 'data-item': item.key, 'data-kind': 'quote' } : {}) },
    // A quotation not found in the source is highlighted whole, with nothing to compare it with.
    original === null
      ? quote
      : quoteParts(quote, original).map((p) =>
          p.kind === 'differs' ? el(doc, 'span', { class: 'quote-differs', text: p.text }) : p.text,
        ),
  );
}

/**
 * The owner's sentence, with the citation's number where it stands. When a passage was found in the source, the quotation in the
 * sentence is highlighted against it (`markedQuote`); `null` is returned in place of the sentence's highlight when the quotation is
 * not in the sentence as it stands (a quotation in a footnote), so that it can be highlighted where it is shown instead.
 */
const claim = (doc, note, check = null, item = null, state = 'ok') => {
  const text = note.paragraph;
  const at = note.number === null ? null : note.at;
  // A quotation is highlighted whether or not it was found: orange, to look at, when it was not (D143).
  let from = check ? text.indexOf(check.text) : -1;
  let to = from + (check?.text.length ?? 0);
  let marked = from >= 0 && check.text !== '' && (at === null || at <= from || at >= to);
  // A citation that quotes nothing backs the sentence before its marker: that sentence is the paraphrase (D136).
  const paraphrase = !check && item && at !== null && at > 0;
  if (paraphrase) {
    // The owner's own choice of words (D151), else the sentence before the marker.
    const span = paraphraseSpan(text, at, item.paraphrase?.mine);
    from = span.start;
    to = span.end;
    marked = to > from;
  }
  const pieces = [];
  const cut = (a, b) => {
    if (b <= a) return;
    if (marked && a === from && paraphrase)
      pieces.push(
        el(
          doc,
          'mark',
          { class: highlightClass('paraphrase', state), 'data-item': item.key, 'data-kind': 'paraphrase' },
          text.slice(a, b),
        ),
      );
    else if (marked && a === from) pieces.push(markedQuote(doc, check.text, sourceWords(check), item, state));
    else pieces.push(text.slice(a, b));
  };
  const points = [...new Set([0, ...(marked ? [from, to] : []), ...(at === null ? [] : [at]), text.length])]
    .filter((p) => p >= 0 && p <= text.length)
    .sort((a, b) => a - b);
  for (let k = 0; k < points.length - 1; k += 1) {
    if (points[k] === at && at !== null) pieces.push(el(doc, 'sup', { text: String(note.number) }));
    cut(points[k], points[k + 1]);
  }
  if (at === text.length) pieces.push(el(doc, 'sup', { text: String(note.number) }));
  return { node: el(doc, 'p', {}, pieces), marked };
};

/** The pages a citation names, from the owner's copy, for a citation with no passage found. */
/**
 * The words of a page with the source a paraphrase rests on marked (D151): found however the spaces and line breaks fall. `source`
 * is { text, item, state }; text with nothing to mark comes back as it is.
 */
function sourceMarked(doc, text, source) {
  const words = String(source?.text ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return text;
  const pattern = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'u');
  const m = pattern.exec(text);
  if (!m) return text;
  return [
    text.slice(0, m.index),
    el(
      doc,
      'mark',
      { class: highlightClass('source', source.state), 'data-item': source.item.key, 'data-kind': 'source' },
      m[0],
    ),
    text.slice(m.index + m[0].length),
  ];
}

function extractBlock(ctx, extract, work, source = null) {
  const { doc, t } = ctx;
  const heading = t(extract.pages.length > 1 ? 'wr_cited_pages' : 'wr_cited_page', {
    work: work.author,
    pin: extract.pin,
  });
  return el(
    doc,
    'div',
    { class: 'extract' },
    el(doc, 'h4', { text: heading }),
    el(
      doc,
      'div',
      { class: 'page-text', role: 'region', tabindex: '0', 'aria-label': heading },
      extract.pages.flatMap((p) => [
        el(doc, 'p', { class: 'meta', text: t('wr_page', { page: p.page }) }),
        source?.work === extract.work && source.page === p.page
          ? el(doc, 'p', {}, sourceMarked(doc, p.text, source))
          : el(doc, 'p', { text: p.text }),
      ]),
    ),
    extract.more ? el(doc, 'p', { class: 'hint', text: t('wr_more_pages') }) : null,
  );
}

function citationBlock(ctx, data, note, items, changed, chosen) {
  const { doc, t } = ctx;
  const work = (id) => data.works.find((w) => w.id === id);
  const article = el(doc, 'article', { id: note.id, class: 'citation-check', tabindex: '-1' });
  article.append(el(doc, 'h3', { text: note.heading ? `${note.label} · ${note.heading}` : note.label }));
  if (note.text) article.append(el(doc, 'p', { class: 'meta', text: note.text }));
  article.append(
    el(
      doc,
      'ul',
      { class: 'cited' },
      note.citations.map((c) => {
        const w = work(c.work);
        return el(doc, 'li', {}, workName(ctx, w), c.pin ? `, ${c.pin}` : '', w ? [' ', zoteroButton(ctx, w)] : '');
      }),
    ),
  );
  // The cited pages go beside the first thing that has no passage of its own.
  const extracts = note.extracts ?? [];
  const holder = items.find((i) => !i.check?.passage) ?? items[0];
  for (const item of items) {
    const { check } = item;
    const pages = item === holder ? extracts : [];
    const box = el(doc, 'div', { class: 'item' });
    const state = itemState(data, item);
    const sentence = claim(doc, note, check, item, state);
    // The quotation itself is highlighted here when it could not be highlighted in the sentence (one in a footnote).
    if (check)
      box.append(
        el(
          doc,
          'p',
          {},
          el(
            doc,
            'q',
            {},
            !sentence.marked && check.text !== ''
              ? markedQuote(doc, check.text, sourceWords(check), item, state)
              : check.text,
          ),
          check.where === 'note' ? ` (${t('wr_in_footnote')})` : '',
        ),
      );
    const lines = check ? linesOf(t, check) : paraphraseLines(t, item);
    const doubtful = work(check?.work);
    const picker = pickerFor(t, doubtful, check);
    for (const extra of item.flags.filter((f) => !lines.some((l) => l.text === f)))
      lines.push({ level: 'check', text: picker && extra === t('wr_doubt_flag') ? t('wr_doubt_flag_here') : extra });
    for (const l of lines)
      box.append(
        el(
          doc,
          'p',
          { class: `verdict-line ${l.level}` },
          el(doc, 'span', { 'aria-hidden': 'true', text: { ok: '✓ ', check: '! ', unknown: '? ' }[l.level] }),
          l.text,
        ),
      );
    if (picker) box.append(citationPicker(ctx, data, doubtful, check, () => chosen(note.id, box)));
    // The passage the owner pasted stands in for one the check found, under its own heading (D150).
    const shownPassage = check?.passage ?? check?.located?.pasted?.passage ?? null;
    // A paraphrase's source: marked in the cited pages when chosen there, or shown whole when pasted (D151).
    const chosenSource = !check && item.paraphrase?.source ? { ...item.paraphrase.source, item, state } : null;
    const pastedSource =
      chosenSource?.from === 'pasted'
        ? el(doc, 'p', {}, sourceMarked(doc, chosenSource.shown, { ...chosenSource, text: chosenSource.shown }))
        : null;
    const source = pastedSource
      ? pastedSource
      : shownPassage
        ? el(
            doc,
            'p',
            {},
            shownPassage.before,
            // The source's words, in green: what the quotation was found as (D136).
            el(doc, 'mark', { class: 'hl hl-source', text: shownPassage.match }),
            shownPassage.after,
          )
        : null;
    const sourceHeading = check?.passage ? t('wr_source') : t('wr_pasted_source');
    box.append(
      el(
        doc,
        'div',
        { class: 'sides' },
        el(doc, 'div', {}, el(doc, 'h4', { text: t('wr_your_text') }), sentence.node),
        source || pages.length > 0
          ? el(
              doc,
              'div',
              // The cited pages alone fill the height of the owner's text beside them, on the desktop layout (desktop.css).
              source ? {} : { class: 'side-pages' },
              source ? [el(doc, 'h4', { text: sourceHeading }), source] : null,
              source
                ? pages.map((e) => extractBlock(ctx, e, work(e.work), chosenSource))
                : el(
                    doc,
                    'div',
                    { class: 'side-fill' },
                    pages.map((e) => extractBlock(ctx, e, work(e.work), chosenSource)),
                  ),
            )
          : null,
      ),
    );
    // The copy to open: the one the passage was found in, or each cited work's.
    const targets = check?.passage ? [check.work] : note.citations.map((c) => c.work);
    const openers = [...new Set([...targets, ...pages.map((e) => e.work)])]
      .map(work)
      .filter((w) => w?.copy)
      .map((w) => {
        const atPassage = check?.passage && check.work === w.id;
        const atPage = !atPassage && pages.some((e) => e.work === w.id);
        return action(ctx, {
          label: atPassage ? t('wr_open_passage') : t(atPage ? 'wr_open_page' : 'wr_open_work', { author: w.author }),
          request: {
            id: data.id,
            action: 'open',
            work: w.id,
            ...(atPage ? { note: note.id } : check ? { key: check.key } : {}),
          },
          then: opened(ctx),
          attrs: { class: 'open-source' },
        });
      });
    if (openers.length > 0) box.append(el(doc, 'p', {}, openers));
    if (!check && note.citations.length > 0)
      box.append(
        paraphraseControls(ctx, data, note, item, { box, sentence: sentence.node }, () => chosen(note.id, box)),
      );
    if (check && unsettled(check, lines))
      box.append(locateBlock(ctx, data, note, check, work, (node) => chosen(note.id, node)));
    // What a Claude chat found for this quotation (D122): beside TRR's own result, never in place of the owner's mark.
    if (check) {
      const said = chatFindings(ctx, data.chat?.checks?.[check.key]);
      if (said) box.append(said);
    }
    box.append(marks(ctx, data, item, changed));
    article.append(box);
  }
  // What a chat found for a page reference in this footnote that has no quotation of its own.
  const aboutNote = chatFindings(ctx, data.chat?.notes?.[note.id], { withQuote: true });
  if (aboutNote) article.append(aboutNote);
  article.append(...supportBlock(ctx, data, note));
  return article;
}

/** Whether the check left a quotation for the owner to settle: not found where cited, or its page not confirmed (D137). */
const unsettled = (check, lines) => !check.passage || lines.some((l) => l.level !== 'ok');

/** What is said of a paraphrase: that there is nothing to look for, or where the owner chose its source (D151). */
function paraphraseLines(t, item) {
  const source = item.paraphrase?.source;
  if (!source) return [{ level: 'unknown', text: t('wr_no_quotation') }];
  return [
    {
      level: 'unknown',
      text: source.from === 'pages' ? t('wr_para_source_page', { page: source.page }) : t('wr_para_source_pasted'),
    },
  ];
}

/**
 * Choosing a paraphrase's source and the owner's words for it (D151): words selected in the cited pages ("This is the source") or
 * pasted from the owner's copy, and words selected in "Your text" ("These are my words"). Kept privately; only "Correct" approves.
 */
function paraphraseControls(ctx, data, note, item, { box, sentence }, saved) {
  const { doc, t } = ctx;
  const kept = item.paraphrase ?? {};
  const status = el(doc, 'span', { class: 'hint', role: 'status' });
  const say = (key) => {
    status.textContent = ` ${t(key)}`;
  };
  const send = async (request, button, problem) => {
    button.disabled = true;
    status.textContent = '';
    const response = await post(ctx, { id: data.id, action: 'paraphrase', note: note.id, ...request }).catch(
      () => null,
    );
    button.disabled = false;
    if (response?.ok) await saved();
    else say(response?.status === 422 ? problem : 'wr_failed');
  };
  // The words selected inside the given parts of the page, without the footnote numbers among them; null when nothing is.
  const selected = (regions) => {
    const selection = doc.getSelection?.();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
    const inside = (n) => regions.some((r) => r.contains(n));
    if (!inside(selection.anchorNode) || !inside(selection.focusNode)) return null;
    const words = selection.getRangeAt(0).cloneContents();
    for (const sup of words.querySelectorAll('sup')) sup.remove();
    const text = words.textContent.trim();
    return text === '' ? null : text;
  };
  const button = (label, cls, act) => {
    const b = el(doc, 'button', { type: 'button', class: cls, text: label });
    // Pressing the button must not lose the selection it reads.
    b.addEventListener('mousedown', (event) => event.preventDefault());
    b.addEventListener('click', () => act(b));
    return b;
  };
  const hasPages = box.querySelector('.page-text') !== null;
  const fromPages = hasPages
    ? button(t('wr_para_this_source'), 'para-source', (b) => {
        const text = selected([...box.querySelectorAll('.page-text')]);
        if (text) send({ source: { from: 'pages', text } }, b, 'wr_para_not_in_pages');
        else say('wr_para_select_source');
      })
    : null;
  const mine = button(t('wr_para_my_words'), 'para-mine', (b) => {
    const text = selected([sentence]);
    if (text) send({ mine: text }, b, 'wr_para_not_mine');
    else say('wr_para_select_mine');
  });
  const whole = kept.mine
    ? button(t('wr_para_whole'), 'para-whole', (b) => send({ mine: null }, b, 'wr_failed'))
    : null;
  const forget = kept.source
    ? button(t('wr_para_forget'), 'para-forget', (b) => send({ source: null }, b, 'wr_failed'))
    : null;
  // Pasting, for a copy whose pages TRR cannot show, or words easier to copy than to select.
  const id = `para-paste-${note.key}`;
  const area = el(doc, 'textarea', { id, class: 'pasted-text', rows: '4' });
  area.value = kept.source?.from === 'pasted' ? kept.source.text : '';
  const keep = button(t('wr_para_paste_keep'), 'para-paste-keep', (b) => {
    if (area.value.trim() === '') area.focus();
    else send({ source: { from: 'pasted', text: area.value } }, b, 'wr_failed');
  });
  const paste = el(
    doc,
    'details',
    { class: 'paste-box', ...(kept.source?.from === 'pasted' || !hasPages ? { open: true } : {}) },
    el(doc, 'summary', { text: t(hasPages ? 'wr_para_paste_summary' : 'wr_para_paste_summary_only') }),
    el(doc, 'p', {}, el(doc, 'label', { for: id, text: t('wr_para_paste_label') })),
    area,
    el(doc, 'p', {}, keep),
  );
  const buttons = [fromPages, mine, whole, forget].filter(Boolean).flatMap((b) => [b, ' ']);
  return el(
    doc,
    'div',
    { class: 'para-box' },
    el(doc, 'p', { class: 'hint', text: t(hasPages ? 'wr_para_how' : 'wr_para_how_paste') }),
    el(doc, 'p', {}, ...buttons, status),
    paste,
  );
}

/**
 * "Locate ↗" and "I found it on…" (D137) for a quotation the check could not settle: the first opens the owner's copy searching for the
 * quotation's words (at the cited page where known); the second keeps, privately, where the owner found it, which is then compared
 * with the citation.
 */
function locateBlock(ctx, data, note, check, work, saved) {
  const { doc, t } = ctx;
  const works = [...new Set(check.work ? [check.work] : note.citations.map((c) => c.work))]
    .map(work)
    .filter((w) => w?.copy);
  const buttons = works.map((w) =>
    action(ctx, {
      label: works.length > 1 ? t('wr_locate_in', { author: w.author }) : t('wr_locate'),
      request: { id: data.id, action: 'open', work: w.id, key: check.key, note: note.id, locate: true },
      then: opened(ctx),
      attrs: { class: 'locate', title: t('wr_locate_tip') },
    }),
  );
  const id = `located-${check.key}`;
  const input = el(doc, 'input', {
    type: 'text',
    id,
    size: '10',
    class: 'located-place',
    placeholder: t('wr_located_hint'),
  });
  input.value = check.located?.place ?? '';
  const status = el(doc, 'span', { class: 'hint', role: 'status' });
  const save = el(doc, 'button', { type: 'button', class: 'located-save', text: t('wr_located_save') });
  const box = el(doc, 'div', { class: 'locate-box' });
  save.addEventListener('click', async () => {
    const place = input.value.trim() === '' ? null : input.value.trim();
    save.disabled = true;
    const response = await post(ctx, { id: data.id, action: 'located', key: check.key, place }).catch(() => null);
    save.disabled = false;
    if (response?.ok) await saved(box);
    else status.textContent = ` ${t(response?.status === 400 ? 'wr_located_bad' : 'wr_failed')}`;
  });
  box.append(
    ...(buttons.length > 0 ? [el(doc, 'p', {}, buttons)] : []),
    el(doc, 'p', {}, el(doc, 'label', { for: id, text: t('wr_located') }), ' ', input, ' ', save, status),
    // Only where the check found no passage of its own: a found one is already compared.
    check.passage ? null : pasteBox(ctx, data, check, () => saved(box)),
  );
  return box;
}

/**
 * "Paste the passage from your copy" (D150): the owner's own copy of the source's words, for a quotation the check could not find,
 * compared word for word with the quotation once kept. Lines and words broken at line ends are put together by the server.
 */
function pasteBox(ctx, data, check, saved) {
  const { doc, t } = ctx;
  const id = `pasted-${check.key}`;
  const kept = check.located?.pasted?.text ?? null;
  const area = el(doc, 'textarea', { id, class: 'pasted-text', rows: '4', 'aria-describedby': `${id}-hint` });
  area.value = kept ?? '';
  const status = el(doc, 'span', { class: 'hint', role: 'status' });
  const send = async (pasted, button) => {
    button.disabled = true;
    const response = await post(ctx, { id: data.id, action: 'located', key: check.key, pasted }).catch(() => null);
    button.disabled = false;
    if (response?.ok) await saved();
    else status.textContent = ` ${t('wr_failed')}`;
  };
  const compare = el(doc, 'button', { type: 'button', class: 'pasted-save', text: t('wr_paste_compare') });
  compare.addEventListener('click', () => {
    if (area.value.trim() === '') area.focus();
    else send(area.value, compare);
  });
  const forget =
    kept === null ? null : el(doc, 'button', { type: 'button', class: 'pasted-forget', text: t('wr_paste_forget') });
  forget?.addEventListener('click', () => send(null, forget));
  const details = el(
    doc,
    'details',
    { class: 'paste-box', ...(kept === null ? {} : { open: true }) },
    el(doc, 'summary', { text: t('wr_paste_summary') }),
    el(doc, 'p', {}, el(doc, 'label', { for: id, text: t('wr_paste_label') })),
    area,
    el(doc, 'p', { class: 'hint', id: `${id}-hint`, text: t('wr_paste_hint') }),
    el(doc, 'p', {}, compare, ...(forget ? [' ', forget] : []), status),
  );
  return details;
}

const FIND_PROBLEMS = {
  401: 'wr_find_sign_in',
  409: 'wr_find_changed',
  429: 'wr_find_limit',
  501: 'wr_find_missing',
  504: 'wr_find_slow',
};

/** What Claude's last answer for a draft came to, said once its page has been drawn again. */
const found = new Map();

/** A cited work with no copy that is worth looking for. */
const lacking = (w) => !w.copy && !w.interview && !w.settled;

/**
 * "Find with Claude" (D98): first shows exactly what would be sent; nothing goes to Claude until the second button. `then` redraws
 * the page.
 */
function findPanel(ctx, data, then) {
  const { doc, t } = ctx;
  const status = el(doc, 'p', { class: 'hint', role: 'status', id: 'find-status', text: found.get(data.id) ?? '' });
  found.delete(data.id);
  const panel = el(doc, 'div', { id: 'find-preview' });
  const button = el(doc, 'button', { type: 'button', id: 'find-claude', text: t('wr_find') });
  const say = (cls, text) => {
    status.className = cls;
    status.textContent = text;
  };
  const close = () => {
    panel.replaceChildren();
    button.disabled = false;
  };
  const ask = async (request, working) => {
    say('working', working);
    try {
      const response = await post(ctx, request);
      if (response.ok) return await response.json();
      say('hint', t(FIND_PROBLEMS[response.status] ?? 'wr_find_failed'));
    } catch {
      say('hint', t('wr_find_failed'));
    }
    return null;
  };
  button.addEventListener('click', async () => {
    button.disabled = true;
    panel.replaceChildren();
    const preview = await ask({ id: data.id, action: 'find-preview' }, t('wr_find_preparing'));
    if (!preview) return close();
    if (preview.count === 0) {
      say('hint', t('wr_find_nothing'));
      return close();
    }
    say('hint', '');
    const search = el(doc, 'input', { type: 'checkbox', id: 'find-search' });
    search.checked = true;
    const send = el(doc, 'button', { type: 'button', id: 'find-send', text: t('wr_find_send') });
    const cancel = el(doc, 'button', { type: 'button', id: 'find-cancel', text: t('wr_find_cancel') });
    cancel.addEventListener('click', () => {
      say('hint', '');
      close();
      button.focus();
    });
    send.addEventListener('click', async () => {
      send.disabled = cancel.disabled = search.disabled = true;
      const result = await ask(
        { id: data.id, action: 'find', digest: preview.digest, search: search.checked },
        t('wr_find_working'),
      );
      if (!result) return close();
      found.set(
        data.id,
        result.found > 0 ? t('wr_find_found', { found: result.found, asked: result.asked }) : t('wr_find_none'),
      );
      await then();
    });
    panel.replaceChildren(
      el(doc, 'p', { text: t('wr_find_intro', { count: preview.count }) }),
      el(doc, 'pre', { class: 'sent', tabindex: '0', 'aria-label': t('wr_find_sent'), text: preview.text }),
      el(doc, 'p', {}, search, ' ', el(doc, 'label', { for: 'find-search', text: t('wr_find_search') })),
      el(doc, 'p', {}, send, ' ', cancel),
    );
    send.focus();
  });
  return el(doc, 'div', { class: 'writing-find' }, el(doc, 'p', {}, button), panel, status);
}

const CHOOSE_PROBLEMS = {
  403: 'wr_choose_outside',
  409: 'wr_choose_busy',
  415: 'wr_choose_type',
  501: 'wr_choose_no_window',
};

/**
 * "Choose a different copy…" and "I have no copy" (D121) for one cited work: the owner's choice is written as confirmed and the draft
 * is checked again. The files the check also considered are offered first, by name; "Another file…" (or, when there are none, the
 * button itself) opens the computer's file window. The page names a file only by its place in that list, never by a path.
 */
function copyChoice(ctx, data, w, reload) {
  const { doc, t } = ctx;
  const status = el(doc, 'span', { class: 'hint', role: 'status' });
  const box = el(doc, 'div', { class: 'copy-choice' });
  const buttons = [];
  const run = async (request) => {
    for (const b of buttons) b.disabled = true;
    status.className = 'working';
    status.textContent = t('wr_checking');
    let problem = 'wr_failed';
    try {
      const response = await post(ctx, { id: data.id, work: w.id, ...request });
      if (response.ok) {
        const { changed } = await response.json();
        status.className = 'hint';
        status.textContent = '';
        for (const b of buttons) b.disabled = false;
        if (changed) await keepPlace(doc, `work-${w.id}`, reload);
        return;
      }
      problem = CHOOSE_PROBLEMS[response.status] ?? problem;
    } catch {
      // said below
    }
    for (const b of buttons) b.disabled = false;
    status.className = 'hint';
    status.textContent = ` ${problem === 'wr_failed' ? failedText(ctx) : t(problem)}`;
  };
  const button = (label, request, attrs = {}) => {
    const b = el(doc, 'button', { type: 'button', ...attrs, text: label });
    b.addEventListener('click', () => run(request));
    buttons.push(b);
    return b;
  };
  const label = t(w.copy ? 'wr_choose_copy' : 'wr_choose_first');
  const others = Array.isArray(w.others) ? w.others : [];
  // Unsure of the copy, or with none, the files with similar names are offered at once in a list (D148).
  const unsure = w.status !== 'confirmed' && others.length > 0 && (doubtText(t, w) !== null || !w.copy);
  if (unsure)
    box.append(similarPicker(ctx, w, `similar-${w.id}`, (other) => run({ action: 'choose-copy', other }), buttons));
  if (others.length > 0) {
    // The list opens under the button; the file window is its last choice.
    const list = el(
      doc,
      'div',
      { class: 'copy-others', hidden: true },
      el(doc, 'p', { class: 'hint', text: t('wr_choose_others') }),
      el(
        doc,
        'ul',
        {},
        others.map((name, i) =>
          el(doc, 'li', {}, button(t('wr_choose_use', { name }), { action: 'choose-copy', other: i })),
        ),
      ),
      el(doc, 'p', {}, button(t('wr_choose_file'), { action: 'choose-copy' }, { class: 'choose-file' })),
    );
    const opener = el(doc, 'button', { type: 'button', class: 'choose-copy', 'aria-expanded': 'false', text: label });
    opener.addEventListener('click', () => {
      list.hidden = !list.hidden;
      opener.setAttribute('aria-expanded', String(!list.hidden));
    });
    box.append(opener, ' ');
    box.append(
      ...(w.noCopy ? [] : [button(t('wr_no_copy_button'), { action: 'no-copy' }, { class: 'no-copy' }), ' ']),
      status,
      list,
    );
  } else {
    box.append(
      button(label, { action: 'choose-copy' }, { class: 'choose-copy' }),
      ' ',
      ...(w.noCopy ? [] : [button(t('wr_no_copy_button'), { action: 'no-copy' }, { class: 'no-copy' }), ' ']),
      status,
    );
  }
  return box;
}

/**
 * The files with similar names to a copy the check is unsure of, in a list with "Use this copy" (D148). `use(index)` is called with
 * the chosen file's place in the work's `others`; the button is added to `buttons`, so that it is disabled while the choice is made.
 */
function similarPicker(ctx, w, id, use, buttons = []) {
  const { doc, t } = ctx;
  const select = el(
    doc,
    'select',
    { id, class: 'similar-files' },
    w.others.map((name, i) => el(doc, 'option', { value: String(i), text: name, title: name })),
  );
  const button = el(doc, 'button', { type: 'button', class: 'use-similar', text: t('wr_similar_use') });
  button.addEventListener('click', () => use(Number(select.value)));
  buttons.push(button);
  return el(
    doc,
    'p',
    { class: 'similar' },
    el(doc, 'label', { for: id, text: t('wr_similar_label') }),
    ' ',
    select,
    ' ',
    button,
  );
}

/** Whether a citation's quotation, not found, may be in another of the owner's files: its work's copy is doubtful (D148, D149). */
const pickerFor = (t, w, check) =>
  Boolean(w && check && !check.passage && w.status !== 'confirmed' && doubtText(t, w) && (w.others ?? []).length > 0);

/**
 * The files with similar names beside a quotation not found in a doubtful copy (D149), in Citations and so in the citation panel. The
 * choice is for the work, so it says how many citations it changes; `chosen` re-checks the draft and keeps the reader's place.
 */
function citationPicker(ctx, data, w, check, chosen) {
  const { doc, t } = ctx;
  const status = el(doc, 'span', { class: 'hint', role: 'status' });
  const buttons = [];
  const n = data.notes.reduce((sum, note) => sum + note.citations.filter((c) => c.work === w.id).length, 0);
  const run = async (request) => {
    for (const b of buttons) b.disabled = true;
    status.className = 'working';
    status.textContent = ` ${t('wr_checking')}`;
    let problem = 'wr_failed';
    try {
      const response = await post(ctx, { id: data.id, work: w.id, ...request });
      if (response.ok) {
        const { changed } = await response.json();
        status.className = 'hint';
        status.textContent = '';
        for (const b of buttons) b.disabled = false;
        if (changed) await chosen();
        return;
      }
      problem = CHOOSE_PROBLEMS[response.status] ?? problem;
    } catch {
      // said below
    }
    for (const b of buttons) b.disabled = false;
    status.className = 'hint';
    status.textContent = ` ${problem === 'wr_failed' ? failedText(ctx) : t(problem)}`;
  };
  const button = (label, request, cls) => {
    const b = el(doc, 'button', { type: 'button', class: cls, text: label });
    b.addEventListener('click', () => run(request));
    buttons.push(b);
    return b;
  };
  const picker = similarPicker(
    ctx,
    w,
    `similar-${w.id}-${check.key}`,
    (other) => run({ action: 'choose-copy', other }),
    buttons,
  );
  // As in Works cited: a file the list does not hold, from the computer's file window, or no copy at all (D121).
  const more = el(
    doc,
    'p',
    {},
    button(t('wr_choose_copy'), { action: 'choose-copy' }, 'choose-copy choose-file'),
    ' ',
    ...(w.noCopy ? [] : [button(t('wr_no_copy_button'), { action: 'no-copy' }, 'no-copy'), ' ']),
    status,
  );
  return el(
    doc,
    'div',
    { class: 'similar-box' },
    picker,
    more,
    el(doc, 'p', { class: 'hint', text: t(n === 1 ? 'wr_similar_all_one' : 'wr_similar_all', { n }) }),
  );
}

/**
 * Reloads the page and keeps the reader's place: the element named by `id` is brought back to where it was on the screen, and
 * holds the focus, so that confirming one copy does not send the reader back to the top of the page.
 */
async function keepPlace(doc, id, reload) {
  const before = doc.getElementById(id)?.getBoundingClientRect().top ?? null;
  await reload();
  const after = doc.getElementById(id);
  if (after === null || before === null) return;
  doc.defaultView?.scrollBy(0, after.getBoundingClientRect().top - before);
  after.focus({ preventScroll: true });
}

/**
 * How a work is cited, by page or by section (D130), with a way to say so: a question when TRR is unsure, otherwise a small switch.
 * The answer is kept for the work in every draft.
 */
function citedByControl(ctx, data, w, reload) {
  const { doc, t } = ctx;
  const info = w.citedBy;
  if (!info) return null;
  const status = el(doc, 'span', { class: 'hint', role: 'status' });
  const choose = (by, label, cls) => {
    const b = el(doc, 'button', { type: 'button', class: `cited-by-choice ${cls}`, text: label });
    b.addEventListener('click', async () => {
      b.disabled = true;
      const ok = (await post(ctx, { id: data.id, action: 'cited-by', work: w.id, by }).catch(() => null))?.ok;
      if (ok) await keepPlace(doc, `work-${w.id}`, reload);
      else {
        b.disabled = false;
        status.textContent = ` ${failedText(ctx)}`;
      }
    });
    return b;
  };
  if (info.ask)
    return el(
      doc,
      'div',
      { class: 'cited-by cited-by-ask' },
      el(doc, 'p', { text: t(info.by === 'section' ? 'wr_cited_by_ask_section' : 'wr_cited_by_ask_page') }),
      el(
        doc,
        'p',
        {},
        choose('section', t('wr_cited_by_section'), 'by-section'),
        ' ',
        choose('page', t('wr_cited_by_page'), 'by-page'),
        status,
      ),
    );
  const other = info.by === 'section' ? 'page' : 'section';
  return el(
    doc,
    'p',
    { class: 'hint cited-by' },
    t(info.by === 'section' ? 'wr_cited_by_now_section' : 'wr_cited_by_now_page'),
    ' ',
    choose(other, t(other === 'section' ? 'wr_cited_by_to_section' : 'wr_cited_by_to_page'), 'link'),
    status,
  );
}

/** Why the check is unsure of the copy it chose for a work (D148), or null. */
export function doubtText(t, w) {
  if (!w.copy || w.status === 'confirmed' || !Array.isArray(w.doubt) || w.doubt.length === 0) return null;
  const said = [];
  if (w.doubt.includes('title_only')) said.push(t('wr_doubt_title_only'));
  if (w.doubt.includes('title')) said.push(t('wr_doubt_title'));
  if (w.doubt.includes('quotes')) said.push(t('wr_doubt_quotes', { n: w.quoteCount ?? 0 }));
  return `${t('wr_doubt')} ${said.join(' ')}`;
}

const doubtLine = (ctx, w) => {
  const text = doubtText(ctx.t, w);
  return text
    ? el(
        ctx.doc,
        'p',
        { class: 'copy-doubt', role: 'note' },
        el(ctx.doc, 'span', { 'aria-hidden': 'true', text: '! ' }),
        text,
      )
    : null;
};

function worksBlock(ctx, data, reload) {
  const { doc, t } = ctx;
  return el(
    doc,
    'ul',
    { id: 'draft-works' },
    data.works.map((w) => {
      const facts = w.copy
        ? [
            t(w.status === 'confirmed' ? 'wr_confirmed' : 'wr_suggested'),
            t(`wr_pages_${w.pages ?? 'unreadable'}`),
            w.converted ? t('wr_converted') : null,
            w.edition ? t('wr_edition') : null,
            w.pending ? t('wr_pending') : null,
          ]
        : [t(w.noCopy ? 'wr_no_copy_mine' : 'wr_no_copy'), w.pending ? t('wr_pending') : null];
      return el(
        doc,
        'li',
        { id: `work-${w.id}`, tabindex: '-1' },
        el(doc, 'div', {}, workName(ctx, w), ' ', zoteroButton(ctx, w)),
        w.copy ? el(doc, 'div', { class: 'meta', text: w.copy }) : null,
        w.copy && w.foundBy === 'Claude' && w.status !== 'confirmed'
          ? el(doc, 'div', { class: 'found-by', text: t('wr_find_by', { why: w.why ?? '' }) })
          : null,
        // A copy named in a Claude chat's report (D122): a suggestion like the program's own.
        w.copy && w.foundBy === 'Claude chat' && w.status !== 'confirmed'
          ? el(doc, 'div', { class: 'found-by found-chat', text: t('wr_found_chat') })
          : null,
        // Found through the owner's Zotero catalogue (D113): a suggestion like the program's own, with a way to see the item.
        w.copy && w.foundBy === 'Zotero' && w.status !== 'confirmed'
          ? el(
              doc,
              'div',
              { class: 'found-by found-zotero' },
              t('wr_found_zotero'),
              /^[A-Z0-9]{8}$/.test(w.zoteroItem ?? '')
                ? [
                    ' ',
                    el(doc, 'a', {
                      href: `zotero://select/library/items/${w.zoteroItem}`,
                      class: 'show-zotero',
                      text: t('wr_pub_show_zotero'),
                    }),
                  ]
                : '',
            )
          : null,
        el(doc, 'div', { class: 'meta', text: facts.filter(Boolean).join(' · ') }),
        doubtLine(ctx, w),
        w.copy
          ? el(
              doc,
              'div',
              {},
              action(ctx, {
                label: t('wr_open_copy'),
                request: { id: data.id, action: 'open', work: w.id },
                then: opened(ctx),
              }),
              w.status === 'confirmed'
                ? null
                : action(ctx, {
                    label: t('wr_confirm'),
                    request: { id: data.id, action: 'confirm', work: w.id },
                    then: () => keepPlace(doc, `work-${w.id}`, reload),
                    attrs: { class: 'confirm-copy' },
                  }),
            )
          : null,
        copyChoice(ctx, data, w, reload),
        citedByControl(ctx, data, w, reload),
      );
    }),
  );
}

/** The draft's detail panels on one line: opening one closes the others. */
function draftDetails(doc, panels) {
  for (const panel of panels)
    panel.addEventListener('toggle', () => {
      if (panel.open) for (const other of panels) if (other !== panel) other.open = false;
    });
  return el(doc, 'div', { class: 'draft-details' }, panels);
}

export async function renderDraft(ctx, id, { search = '' } = {}) {
  const { doc, t } = ctx;
  const main = el(doc, 'article', { class: 'writing' });
  let data;
  try {
    if (!ctx.writing) throw new Error('none');
    data = await getJson(ctx, `writing/${encodeURIComponent(id)}.json`);
  } catch {
    main.append(el(doc, 'h1', { id: 'page-heading', text: t('nav_writing') }), el(doc, 'p', { text: t('wr_none') }));
    return main;
  }
  const params = new URLSearchParams(search);
  const reload = () => ctx.reload();
  const newer = newerVersion(ctx, data);
  main.append(
    el(
      doc,
      'p',
      { class: 'crumb' },
      el(doc, 'a', { href: ctx.href('/writing'), 'data-link': true, text: t('nav_writing') }),
    ),
    el(doc, 'h1', { id: 'page-heading', text: data.name }),
    olderWarning(ctx) ?? '',
    // The file and the date of the check, on two lines in the help text's type, as in the list (D110).
    el(
      doc,
      'p',
      { class: 'hint draft-file' },
      el(doc, 'span', { text: t('wr_file', { name: data.fileName }) }),
      el(doc, 'span', { text: t('wr_checked', { date: day(ctx, data.checkedAt) }) }),
    ),
    ...(data.state === 'current'
      ? []
      : [el(doc, 'p', { class: 'warning', role: 'note', id: 'draft-state', text: t(`wr_state_${data.state}`) })]),
    // The draft's three actions on one line, with the help for the last two under them.
    el(
      doc,
      'div',
      { class: 'draft-actions' },
      action(ctx, { label: t('wr_open_draft'), request: { id: data.id, action: 'open' }, then: opened(ctx) }),
      action(ctx, {
        label: t('wr_recheck'),
        working: t('wr_checking'),
        request: { id: data.id, action: 'recheck' },
        then: reload,
        attrs: { id: 'recheck' },
      }),
      newer.button,
    ),
    newer.hint,
    newer.status,
    // Where the draft is filed and, for an article, where it stands with a journal (D112): side by side on one line, one open at a
    // time, the open one's panel beneath them (D123).
    draftDetails(doc, [
      organisePanel(ctx, data),
      ...(data.place.kind === 'article' ? [publicationPanel(ctx, data)] : []),
    ]),
  );

  const itemsByNote = new Map(data.notes.map((n) => [n.id, itemsOf(t, data, n)]));
  const itemsByKey = new Map([...itemsByNote.values()].flat().map((i) => [i.key, i]));
  const summary = el(doc, 'div', { id: 'draft-summary', 'aria-live': 'polite' });
  const markers = new Map();
  const views = {
    // What is left to look at or fix (D141), each opening the citation panel, whose Previous and Next keep to this list.
    fix: el(doc, 'div', { id: 'view-fix' }),
    citations: el(doc, 'div', { id: 'view-citations' }),
    text: el(doc, 'div', { id: 'view-text' }),
    works: el(doc, 'div', { id: 'view-works' }),
    // Claude's view is there when Claude can be asked, or has already replied.
    ...(ctx.writing.claude || data.replies?.length > 0 ? { claude: el(doc, 'div', { id: 'view-claude' }) } : {}),
    // What Claude chats reported (D122): importing a report, the prompt for a new chat, and each report kept (D123: a tab of its own).
    chat: el(doc, 'div', { id: 'view-chat' }),
  };
  const tabs = new Map();
  // The citation panel of "Read the draft" (D124), and the way back to the draft from Citations.
  let panel = null;
  let panelView = null;
  let backTo = null;
  let backView = 'text';
  const back = el(doc, 'p', { class: 'back-to-draft', hidden: true });
  // The citations listed under "To fix", as the panel steps through them (taken when one is pressed, so that marking one as it is
  // read does not move the others).
  const fixOrder = [];
  // The "To fix" list as last drawn, so that the panel can be reopened within it after a re-check (D149).
  let fixEntries = [];
  // After a copy is chosen beside a citation (D149): from the panel, the panel opens again on the same footnote, in the same view and
  // list; from Citations, the citation stays where it was on the screen.
  const chosen = async (noteId, node) => {
    const win = doc.defaultView;
    if (node.closest('dialog') && panelView && win) {
      win.history.replaceState(
        win.history.state,
        '',
        `${win.location.pathname}?view=${panelView}&panel=${encodeURIComponent(noteId)}`,
      );
      await reload();
    } else await keepPlace(doc, noteId, reload);
  };
  const openFrom = (view, id, within) => {
    panelView = view;
    panel?.open(id, { within });
  };
  const show = (name) => {
    // The panel belongs to the view it was opened from ("Read the draft" or "To fix"); the way back, to Citations after "Go to all
    // Citations".
    if (name !== panelView) panel?.close({ focus: false });
    if (name !== 'citations') back.hidden = true;
    // The address keeps the view, so that a reload or "Check again" shows the same one.
    const win = doc.defaultView;
    win?.history.replaceState(win.history.state, '', `${win.location.pathname}?view=${name}`);
    for (const [key, node] of Object.entries(views)) {
      node.hidden = key !== name;
      tabs.get(key).setAttribute('aria-pressed', String(key === name));
    }
  };
  const goTo = (view, anchor) => {
    show(view);
    const target = [...views[view].querySelectorAll('[id]')].find((n) => n.id === anchor);
    target?.scrollIntoView({ block: 'start' });
    target?.focus?.({ preventScroll: true });
  };

  const refresh = () => {
    // The colours follow the owner's marks at once (D136).
    repaint(main, data, itemsByKey);
    const states = data.notes.map((n) => ({ note: n, state: stateOf(itemsByNote.get(n.id), data.verdicts) }));
    const of = (s) => states.filter((x) => x.state === s);
    const list = [...of('fix'), ...of('look')];
    const entries = [];
    fixEntries = entries;
    tabs.get('fix').textContent = list.length > 0 ? t('wr_view_fix_count', { n: list.length }) : t('wr_view_fix');
    summary.replaceChildren(
      el(doc, 'p', {
        text: t('wr_summary', { look: of('look').length, fix: of('fix').length, ok: of('ok').length }),
      }),
      el(
        doc,
        'ul',
        { id: 'to-look-at' },
        list.map(({ note, state }) => {
          const button = el(doc, 'button', { type: 'button', class: 'link', 'data-note': note.id, text: note.label });
          entries.push({ id: note.id, kind: 'cite', button, label: note.label });
          button.addEventListener('click', () => {
            fixOrder.splice(0, fixOrder.length, ...entries);
            openFrom('fix', note.id, fixOrder);
          });
          const items = itemsByNote.get(note.id);
          const words =
            state === 'fix'
              ? [t('wr_mark_fix'), ...items.map((i) => data.verdicts[i.key]?.note).filter(Boolean)]
              : summaryWords(
                  t,
                  items.filter((i) => data.verdicts[i.key]?.verdict !== 'ok').flatMap((i) => i.flags),
                );
          // A chat's finding does not settle a citation, but is worth knowing (D122).
          if (chatFound(data, note)) words.push(t('wr_chat_found_short'));
          return el(doc, 'li', {}, button, `: ${words.join(' ')}`);
        }),
      ),
      list.length === 0 ? el(doc, 'p', { class: 'hint', text: t('wr_fix_none') }) : null,
    );
    for (const { note, state } of states) {
      const marker = markers.get(note.id);
      if (!marker) continue;
      marker.className = `cite-marker ${state}`;
      marker.title = [note.label, state ? t(`wr_state_mark_${state}`) : ''].filter(Boolean).join(': ');
      marker.setAttribute('aria-label', marker.title);
    }
  };

  for (const [name, node] of Object.entries(views)) node.append(el(doc, 'h2', { text: t(`wr_view_${name}`) }));

  const withCitations = data.notes.filter((n) => itemsByNote.get(n.id).length > 0);
  views.citations.append(
    ...withCitations.map((n) => citationBlock(ctx, data, n, itemsByNote.get(n.id), refresh, chosen)),
    ...(data.loose.length > 0
      ? [
          el(doc, 'h3', { text: t('wr_loose') }),
          el(
            doc,
            'ul',
            {},
            data.loose.map((q) => el(doc, 'li', {}, el(doc, 'q', { text: q.text }), ` ${q.heading}`)),
          ),
        ]
      : []),
  );

  // The numbers in the text, in order, for the panel's Previous and Next.
  const order = [];
  data.paragraphs.forEach((p, i) => {
    const tag = p.isHeading ? 'h3' : p.quote ? 'blockquote' : 'p';
    const node = el(doc, tag, { id: `p-${i}`, tabindex: '-1' });
    // Each citation's quotations, or the sentence it backs, coloured in the draft itself (D136).
    const spans = textSpans(p, itemsByNote);
    const paint = (a, b) => {
      let at = a;
      for (const s of spans.filter((x) => x.start >= a && x.end <= b)) {
        if (s.start > at) node.append(p.text.slice(at, s.start));
        node.append(
          el(
            doc,
            'mark',
            { class: highlightClass(s.kind, itemState(data, s.item)), 'data-item': s.item.key, 'data-kind': s.kind },
            p.text.slice(s.start, s.end),
          ),
        );
        at = s.end;
      }
      if (b > at) node.append(p.text.slice(at, b));
    };
    let from = 0;
    for (const m of p.markers) {
      paint(from, m.at);
      from = m.at;
      const label = m.number === null ? '◆' : String(m.number);
      const note = data.notes.find((n) => n.id === m.id);
      if (itemsByNote.get(m.id)?.length) {
        const button = el(doc, 'button', { type: 'button', class: 'cite-marker', 'data-note': m.id, text: label });
        button.addEventListener('click', () => openFrom('text', m.id, order));
        markers.set(m.id, button);
        order.push({ id: m.id, kind: 'cite', button, label: note?.label ?? label });
        node.append(button);
      } else if (m.number !== null) {
        // A footnote with no citation in it opens the panel with its text (D124), as well as showing it on hover.
        const button = el(doc, 'button', {
          type: 'button',
          class: 'plain-note',
          'data-note': m.id,
          title: note?.text || undefined,
          text: label,
        });
        button.addEventListener('click', () => openFrom('text', m.id, order));
        order.push({
          id: m.id,
          kind: 'plain',
          button,
          label: t('wr_panel_footnote', { number: label }),
          text: note?.text || t('wr_panel_empty'),
        });
        node.append(button);
      }
    }
    paint(from, p.text.length);
    views.text.append(node);
  });
  views.text.insertBefore(colourKey(ctx), views.text.children[1] ?? null);
  const backButton = el(doc, 'button', { type: 'button', class: 'link', text: t('wr_back_to_draft') });
  panel = citationPanel(ctx, {
    order,
    blockFor: (id) => [...views.citations.querySelectorAll('article.citation-check')].find((a) => a.id === id) ?? null,
    goTo: (id, button) => {
      backTo = button;
      backView = panelView ?? 'text';
      backButton.textContent = t(backView === 'fix' ? 'wr_back_to_fix' : 'wr_back_to_draft');
      back.hidden = false;
      goTo('citations', id);
    },
  });
  backButton.addEventListener('click', () => {
    const target = backView === 'fix' ? views.fix.querySelector(`button[data-note="${backTo?.dataset.note}"]`) : backTo;
    show(backView);
    target?.scrollIntoView({ block: 'center' });
    target?.focus({ preventScroll: true });
  });
  back.append(backButton);
  views.citations.firstElementChild?.after(back);
  const remarks = data.notes.filter((n) => n.number !== null && n.text);
  if (remarks.length > 0)
    views.text.append(
      el(doc, 'h3', { text: t('wr_footnotes') }),
      el(
        doc,
        'ol',
        {},
        remarks.map((n) => el(doc, 'li', { value: String(n.number), text: n.text })),
      ),
    );
  // The answer is shown beside the works it is about.
  const afterFind = async () => {
    show('works');
    await reload();
  };
  // When Zotero could not be asked at the check, its catalogue may hold copies the check did not find (D113).
  if (data.works.some(lacking) && ['closed', 'off', 'slow'].includes(data.zotero))
    views.works.append(el(doc, 'p', { class: 'hint', id: 'zotero-unsearched', text: t(`wr_zotero_${data.zotero}`) }));
  if (data.works.some(lacking) || found.has(data.id)) views.works.append(findPanel(ctx, data, afterFind));
  views.works.append(worksBlock(ctx, data, reload));
  views.claude?.append(...draftClaude(ctx, data));
  views.chat.append(chatPanel(ctx, data, { post, reload, failed: failedText }));

  const bar = el(doc, 'div', { class: 'writing-tabs', role: 'group', 'aria-label': t('wr_views') });
  for (const name of Object.keys(views)) {
    const reports = name === 'chat' ? (data.chat?.reports?.length ?? 0) : 0;
    const label = reports > 0 ? t('wr_view_chat_count', { n: reports }) : t(`wr_view_${name}`);
    const button = el(doc, 'button', { type: 'button', 'data-view': name, text: label });
    button.addEventListener('click', () => show(name));
    tabs.set(name, button);
    bar.append(button);
  }
  views.fix.append(summary);
  main.append(bar, ...Object.values(views), el(doc, 'p', { class: 'hint', text: t('wr_caveat') }), panel.element);
  refresh();
  // A draft opens on "To fix" while anything is left there, otherwise on Citations.
  const first = summary.querySelector('#to-look-at li') ? 'fix' : 'citations';
  const wanted = params.get('view');
  show(Object.hasOwn(views, wanted ?? '') ? wanted : first);
  const at = params.get('at');
  const reopen = params.get('panel');
  // Called once the page is on screen.
  if (at) main.afterShow = () => goTo(Object.hasOwn(views, wanted ?? '') ? wanted : first, at);
  else if (reopen && (wanted === 'fix' || wanted === 'text'))
    main.afterShow = () => {
      // Back in "To fix", within its list while the citation is still there; otherwise among all the numbers in the text.
      const inFix = wanted === 'fix' && fixEntries.some((e) => e.id === reopen);
      if (inFix) fixOrder.splice(0, fixOrder.length, ...fixEntries);
      openFrom(wanted, reopen, inFix ? fixOrder : null);
      show(wanted);
    };
  return main;
}
