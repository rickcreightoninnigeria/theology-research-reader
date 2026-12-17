// The reading pages (stage 5): publication landing page, chapter page, argument, concept, thinker, scholar, and About.
// Each function returns a DOM element. They read from `ctx` ({ doc, t, data, href, appVersion, now }).

import { chicagoPlatform, chicagoWork, needsLocatorWarning, workLines, yearOf } from './cite.js';
import { caveatText, locatorText, renderFieldText } from './format-text.js';
import { renderHubTable } from './lists.js';
import { askAiBlock } from './ask-ai-ui.js';
import { askClaudeBlock } from './ask-claude.js';
import {
  isLocated,
  linksFor,
  openCopy,
  openFormat,
  otherFormats,
  opensInZotero,
  pageFromClaim,
  pageFromLocator,
  positionKind,
} from './my-library.js';
import { mediaBlock } from './my-media.js';
import { elsewhereSection } from './thinkers-view.js';
import { highlightsBlock } from './zotero-highlights.js';
import { workspaceBlock } from './workspace-ui.js';
import { buildReportMessage, reportMailto } from './report.js';
import {
  aiBadge,
  badge,
  coverOrPlaceholder,
  el,
  linkMentions,
  linkTo,
  relatedSection,
  richText,
  titleRow,
} from './ui.js';

const GLANCE_FIELDS = ['Author’s purpose and overall argument', 'Purpose and overall argument', 'Summary'];

const textBlock = (doc, text, attrs = {}, name = '') => {
  const box = el(doc, 'div', attrs);
  box.innerHTML = renderFieldText(name, text);
  return box;
};

export function metaLine(ctx, ids) {
  const { doc, t, data } = ctx;
  const site = data.site;
  const parts = el(doc, 'p', {
    class: 'meta',
    text: t('meta_revised', { date: site.released ?? '—', version: site.collectionVersion ?? '—' }),
  });
  const notes = data.correctionsFor(ids);
  if (notes.length === 0) return parts;
  const box = el(doc, 'aside', { class: 'correction', role: 'note', 'aria-label': t('correction_title') });
  box.append(el(doc, 'strong', { text: `${t('correction_title')}: ` }));
  for (const n of notes) box.append(el(doc, 'p', { text: t('correction_note', { version: n.version, note: n.note }) }));
  return el(doc, 'div', {}, parts, box);
}

/** The Cite button of a record or source, with both citations. `cite` is { work, platformTitle, verification }. */
function citeBlock(ctx, { key, cite }) {
  const { doc, t, data } = ctx;
  const citeBox = el(doc, 'details', { class: 'cite' });
  citeBox.append(el(doc, 'summary', { text: t('cite_button') }));
  citeBox.append(
    el(doc, 'h3', { text: t('cite_work') }),
    el(doc, 'p', { class: 'citation', id: 'cite-work', text: cite.work }),
  );
  const url = new URL(ctx.href(ctx.data.pathOf(key) ?? '/'), ctx.origin).href;
  const platform = chicagoPlatform({
    title: cite.platformTitle,
    collectionVersion: data.site.collectionVersion ?? '—',
    url,
    accessed: ctx.now(),
    appName: t('app_title'),
  });
  citeBox.append(
    el(doc, 'h3', { text: t('cite_platform') }),
    el(doc, 'p', { class: 'citation', id: 'cite-platform', text: platform }),
  );
  if (needsLocatorWarning(cite.verification)) {
    citeBox.append(
      el(
        doc,
        'p',
        { class: 'warning', role: 'note', id: 'cite-warning' },
        el(doc, 'strong', { text: `${t('warning_label')}: ` }),
        t('cite_unverified_warning'),
      ),
    );
  }
  citeBox.append(copyButton(ctx, t('cite_copy'), () => `${cite.work}\n\n${platform}`));
  return { citeBox, platform };
}

/**
 * Notes, Print, Ask AI and Report for a record or source, with Cite unless the page shows it higher up (`citeShown`, from citeBlock).
 */
export function actions(ctx, { key, title, cite, citeShown = null }) {
  const { doc, t, data } = ctx;
  const bar = el(doc, 'div', { class: 'actions' });
  if (ctx.idb) bar.append(workspaceBlock(ctx, { id: key }));
  const { citeBox, platform } = citeShown ?? citeBlock(ctx, { key, cite });

  const reportBox = el(doc, 'details', { class: 'report' });
  reportBox.append(el(doc, 'summary', { text: t('report_button') }));
  const area = el(doc, 'textarea', { id: 'report-free', rows: '4' });
  const message = el(doc, 'textarea', {
    id: 'report-message',
    rows: '9',
    readonly: true,
    'aria-label': t('report_message_label'),
  });
  const refresh = () => {
    message.value = buildReportMessage({
      key,
      title,
      work: workLines(data, key, t),
      collectionVersion: data.site.collectionVersion ?? '—',
      appVersion: ctx.appVersion,
      free: area.value,
    });
    const mailto = reportMailto(data.site.contactAddress, `Theology Research Reader: ${key}`, message.value);
    if (mailLink !== null) mailLink.href = mailto ?? '#';
  };
  const mailLink = data.site.contactAddress
    ? el(doc, 'a', { href: '#', id: 'report-mail', text: t('report_mail') })
    : null;
  area.addEventListener('input', refresh);
  reportBox.append(
    el(doc, 'label', { for: 'report-free', text: t('report_free_label') }),
    area,
    el(doc, 'label', { for: 'report-message', text: t('report_message_label') }),
    message,
    copyButton(ctx, t('report_copy'), () => message.value),
    mailLink,
    mailLink === null ? el(doc, 'p', { class: 'hint', text: t('report_no_address') }) : null,
  );
  refresh();
  const print = el(doc, 'button', { type: 'button', id: 'print-page', text: t('print_button') });
  print.addEventListener('click', () => window.print());
  // Shown only on paper: the two citations, so a printed page can be cited.
  const printed = el(
    doc,
    'div',
    { class: 'print-only', id: 'print-citations' },
    el(doc, 'h2', { text: t('cite_button') }),
    el(doc, 'p', { text: cite.work }),
    el(doc, 'p', { text: platform }),
  );
  bar.append(el(doc, 'p', { class: 'print-row' }, print), printed);
  const ask = askAiBlock(ctx, { id: key });
  const claude = askClaudeBlock(ctx, { id: key });
  bar.append(...(citeShown ? [] : [citeBox]), ...[ask, claude].filter(Boolean), reportBox);
  return bar;
}

function copyButton(ctx, label, getText) {
  const { doc, t } = ctx;
  const status = el(doc, 'span', { class: 'copied', role: 'status' });
  const button = el(doc, 'button', { type: 'button', text: label });
  button.addEventListener('click', async () => {
    try {
      await globalThis.navigator.clipboard.writeText(getText());
      status.textContent = ` ${t('diag_copied')}`;
    } catch {
      status.textContent = ` ${t('copy_failed')}`;
    }
  });
  return el(doc, 'span', {}, button, status);
}

const recordBadges = (ctx, record) => {
  const { doc, t } = ctx;
  return el(
    doc,
    'p',
    { class: 'badges' },
    badge(doc, t, 'state', record.state),
    ' ',
    badge(doc, t, 'verification', record.verification?.quotations ?? 'unstated'),
    ' ',
    badge(doc, t, 'pages', record.verification?.pages ?? 'unstated'),
    record.role ? [' ', badge(doc, t, 'role', record.role)] : null,
  );
};

// Bookkeeping fields of a record, shown at the foot of its page.
const DETAIL_FIELDS = new Set(['Source key', 'Type', 'Tags']);

/** A chapter title as plain text (no emphasis marks), for matching an EPUB's table of contents; null when there is none. */
const plainTitle = (title) => {
  const text = String(title ?? '')
    .replace(/[*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text === '' || text === 'null' ? null : text;
};

/**
 * A small "open my copy at p. N" button for a claim or quotation; null when the reader's copy cannot be opened at a page. It carries both
 * the full words and a short "Open ↗" or "Find ↗": the desktop layout shows the short ones, with the full words as the tooltip and as the
 * button's name for screen readers.
 */
function openAtPage(ctx, sourceId, page, quoteId = null) {
  const { doc, t } = ctx;
  const found = quoteId !== null && isLocated(ctx.myLibrary, quoteId);
  if (!found && (page === null || positionKind(ctx.myLibrary, sourceId) !== 'page')) return null;
  const status = el(doc, 'span', { class: 'hint', role: 'status' });
  const label = found ? t('lib_open_quote') : t('lib_open_page', { page });
  const button = el(
    doc,
    'button',
    {
      type: 'button',
      class: 'open-at',
      ...(found ? { 'data-quote': quoteId } : { 'data-page': String(page) }),
      'aria-label': label,
      'data-tip': label,
    },
    el(doc, 'span', { class: 'open-long', text: label }),
    el(
      doc,
      'span',
      { class: 'open-short' },
      found ? t('lib_find_short') : t('lib_open_short'),
      // The text form of the arrow, never the coloured emoji.
      el(doc, 'span', { 'aria-hidden': 'true', text: ' \u2197\uFE0E' }),
    ),
  );
  button.addEventListener('click', async () => {
    status.textContent = '';
    const result = await openCopy(ctx.myLibrary, sourceId, {
      ...(found ? { quote: quoteId } : { page }),
      baseUrl: ctx.baseUrl,
    });
    status.textContent = result.ok ? t(result.zotero ? 'lib_opened_zotero' : 'lib_opened') : t('lib_failed');
    // The good news goes away by itself; a failure stays until the next try.
    if (result.ok) setTimeout(() => (status.textContent = ''), 4000);
  });
  return el(doc, 'span', { class: 'open-at-wrap' }, ' ', button, ' ', status);
}

/** A label for a chapter record that has no title: "Chapter 4" from its number or from -ch04 in its key, else the key. */
function chapterFallback(ctx, chapter) {
  const number = chapter.chapterNumber ?? /-ch0*(\d+)$/.exec(chapter.key)?.[1];
  return number ? ctx.t('chapter_number', { number }) : chapter.key;
}

/** The numbered list of a record's claims, each with its own id (so a note or a link can point at one claim). */
function claimsList(ctx, record) {
  const { doc, t, data } = ctx;
  const list = el(doc, 'ol', { id: 'record-claims' });
  for (const c of data.claimsOf(record.key)) {
    const item = el(doc, 'li', { id: c.id });
    item.append(
      richText(doc, c.text),
      // A Record format 2 claim carries its location apart from its words (D128).
      c.locator ? el(doc, 'span', { class: 'meta', text: ` (${c.locator})` }) : '',
      ' ',
      badge(doc, t, 'pages', record.verification?.pages ?? 'unstated'),
    );
    const claimOpen = openAtPage(
      ctx,
      record.source ?? record.key,
      (c.locator ? pageFromLocator(c.locator) : null) ?? pageFromClaim(c.text),
    );
    if (claimOpen) item.append(claimOpen);
    list.append(item);
  }
  return linkMentions(ctx, list, record.source ?? record.key);
}

/** Claims and quotations of a record, each with its id, its locator and the locator's verification status. */
function unitsOf(ctx, record, { claimsInFields = false } = {}) {
  const { doc, t, data } = ctx;
  const out = [];
  const claims = data.claimsOf(record.key);
  // On a record page the claims already stand where the record's own "Main claims" field is, so they are not listed twice.
  if (claims.length > 0 && !claimsInFields) {
    out.push(el(doc, 'h2', { text: t('record_claims') }));
    out.push(claimsList(ctx, record));
  }
  const quotes = data.quotationsOf(record.key);
  if (quotes.length > 0) {
    out.push(el(doc, 'h2', { text: t('record_quotations') }));
    // Said once for the whole list, not after every quotation.
    if (record.verification?.quotations !== 'print_checked')
      out.push(el(doc, 'p', { class: 'hint', id: 'quotations-note', text: t('quotations_check_print') }));
    const list = el(doc, 'ul', { id: 'record-quotations' });
    for (const q of quotes) {
      const line = el(doc, 'div', { class: 'quote-line' }, el(doc, 'q', { text: q.text }));
      const where = locatorText(q);
      if (where) line.append(` (${where})`);
      const item = el(
        doc,
        'li',
        { id: q.id },
        line,
        ' ',
        badge(doc, t, 'verification', record.verification?.quotations ?? 'unstated'),
      );
      // Under the quotation: what its caveat adds, and the way into the reader's own copy.
      const caveat = caveatText(q);
      const notes = [caveat, q.limitedBy ? t('quotation_shortened') : ''].filter(Boolean).join(' ');
      const open = openAtPage(ctx, record.source ?? record.key, pageFromLocator(q.locator), q.id);
      if (notes !== '' || open)
        item.append(
          el(
            doc,
            'div',
            { class: 'quote-meta' },
            notes === '' ? null : linkMentions(ctx, richText(doc, notes), record.source ?? record.key),
            open,
          ),
        );
      list.append(item);
    }
    out.push(list);
  }
  return out;
}

function creatorsText(citation) {
  // The editors of a volume the work stands in belong here too.
  return [...(citation.creators ?? []), ...(citation.container?.editors ?? [])]
    .map((c) => `${c.display_name ?? c.name}${c.role && c.role !== 'author' ? ` (${c.role})` : ''}`)
    .join('; ');
}

function editionHistory(ctx, citation) {
  const { t } = ctx;
  const d = citation.dates ?? {};
  const lines = [];
  const first = yearOf(d.original);
  lines.push(first === null ? t('pub_no_first_date') : t('edition_original', { year: first }));
  if (d.edition) lines.push(t('edition_edition', { year: d.edition.year, label: d.edition.label ?? '' }).trim());
  if (d.reprints?.length) lines.push(t('edition_reprints', { years: d.reprints.join(', ') }));
  if (d.digital_printing) lines.push(t('edition_digital', { year: d.digital_printing }));
  if (citation.edition_statement) lines.push(citation.edition_statement);
  return lines;
}

/** "Open my copy" (and, for a chapter, "open at this chapter") with its status line, or null when there is no file to open. */
function openCopyControls(ctx, sourceId, section = null) {
  const { doc, t } = ctx;
  const format = openFormat(ctx.myLibrary, sourceId);
  if (format === null) return null;
  const status = el(doc, 'p', { id: 'my-copies-status', class: 'hint', role: 'status' });
  const opener = (id, label, options) => {
    // The format (or "chapter") lets the side margin show the button in a few letters ("PDF↗", D139).
    const short = options.section !== undefined ? 'chapter' : (options.format ?? format).toUpperCase();
    const button = el(doc, 'button', { type: 'button', id, 'data-short': short, text: label });
    button.addEventListener('click', async () => {
      status.textContent = '';
      const result = await openCopy(ctx.myLibrary, sourceId, { ...options, baseUrl: ctx.baseUrl });
      status.textContent = result.ok ? t(result.zotero ? 'lib_opened_zotero' : 'lib_opened') : t('lib_failed');
    });
    return button;
  };
  const label = t(opensInZotero(ctx.myLibrary, sourceId) ? 'lib_open_in_zotero' : 'lib_open', {
    format: format.toUpperCase(),
  });
  const row = el(doc, 'p', {}, opener('open-my-copy', label, {}));
  // The same copy in another format (a Calibre book kept as EPUB and PDF): a button for each, opened whole.
  for (const other of otherFormats(ctx.myLibrary, sourceId))
    row.append(' ', opener(`open-my-copy-${other}`, t('lib_open', { format: other.toUpperCase() }), { format: other }));
  if (section !== null && positionKind(ctx.myLibrary, sourceId) === 'section')
    row.append(' ', opener('open-my-chapter', t('lib_open_chapter'), { section }));
  return el(doc, 'div', { class: 'open-copy' }, row, status);
}

/**
 * "My copies": links that open the reader's own copy in Zotero or Calibre, shown only when the private library map is available (on the
 * reader's own machine). The links open programs on this computer; the browser may ask permission the first time. A page that shows the
 * open button higher up asks for the rest only (`open: false`); null when there is nothing to show.
 */
export function myCopiesBlock(ctx, sourceId, { section = null, open = true, quotes = null } = {}) {
  const { doc, t } = ctx;
  const links = linksFor(ctx.myLibrary, sourceId);
  const controls = open ? openCopyControls(ctx, sourceId, section) : null;
  if (links.length === 0 && controls === null) return null;
  const box = el(doc, 'section', { id: 'my-copies', class: 'my-copies', 'aria-labelledby': 'my-copies-heading' });
  box.append(
    el(doc, 'h2', { id: 'my-copies-heading', text: t('lib_title') }),
    el(doc, 'p', { class: 'hint', text: t('lib_note') }),
    controls ?? '',
  );
  for (const l of links) {
    box.append(
      el(
        doc,
        'p',
        {},
        el(doc, 'a', { href: l.url, rel: 'noopener', 'data-external': l.kind, text: t('lib_zotero_item') }),
      ),
    );
  }
  // The owner's Zotero highlights on the copy (D114), on the source's own page only (`quotes` given).
  if (quotes !== null && links.some((l) => l.kind === 'zotero-item'))
    box.append(highlightsBlock(ctx, sourceId, quotes));
  return box;
}

/**
 * The publication landing page (D11, reordered by D95): the citation with authors, Cite and Open my copy; the argument at a glance;
 * chapters (or claims and quotations); intellectual content; reception; development; publication data; my copies; notes.
 */
export function renderPublication(ctx, id) {
  const { doc, t, data } = ctx;
  const source = data.sources.get(id);
  const main = el(doc, 'article');
  if (source === undefined) return notFound(ctx);
  const citation = source.citation ?? {};
  const own = data.records.get(id) ?? null;
  const chapters = data.chaptersOf(id);

  const cover = coverOrPlaceholder(ctx, id, 'cover');
  if (cover) main.append(cover);
  const pubHeading = el(doc, 'h1', { id: 'page-heading' }, richText(doc, citation.title ?? source.displayTitle ?? id));
  main.append(
    titleRow(
      doc,
      pubHeading,
      el(
        doc,
        'p',
        { class: 'badges' },
        badge(doc, t, 'state', source.state),
        ' ',
        badge(doc, t, 'status', citation.status === 'confirmed' ? 'confirmed' : 'suggested'),
        ' ',
        own
          ? [
              badge(doc, t, 'verification', own.verification?.quotations ?? 'unstated'),
              ' ',
              badge(doc, t, 'pages', own.verification?.pages ?? 'unstated'),
            ]
          : null,
      ),
    ),
  );

  const cite = {
    work: chicagoWork(citation),
    platformTitle: citation.title ?? source.displayTitle ?? id,
    verification: own?.verification,
  };
  const citing = citeBlock(ctx, { key: id, cite });
  const rows = (listId) => {
    const dl = el(doc, 'dl', { id: listId });
    const row = (label, ...value) => dl.append(el(doc, 'dt', { text: label }), el(doc, 'dd', {}, ...value));
    return { dl, row };
  };
  main.append(el(doc, 'h2', { text: t('pub_details') }));
  main.append(el(doc, 'p', { id: 'bibliography', class: 'citation', text: cite.work }));
  const details = rows('pub-details');
  if (creatorsText(citation)) details.row(t('pub_creators'), creatorsText(citation));
  const copy = openCopyControls(ctx, id);
  main.append(details.dl, el(doc, 'div', { class: 'top-actions' }, citing.citeBox, copy));

  if (own) {
    // A record may qualify the field's name ("… (up to 250 words)"), so a closing parenthesis is set aside.
    const plainName = (f) => f.name.replace(/\s*\([^()]*\)\s*$/, '');
    const glance = GLANCE_FIELDS.map((name) => own.fields.find((f) => plainName(f) === name)).find(Boolean);
    if (glance)
      main.append(
        el(doc, 'h2', { text: t('pub_glance') }),
        linkMentions(ctx, textBlock(doc, glance.value, { id: 'glance' }), id),
      );
  }

  if (chapters.length > 0) {
    main.append(el(doc, 'h2', { text: t('pub_chapters') }));
    const list = el(doc, 'ol', { id: 'chapter-list', class: 'chapters' });
    for (const chapter of chapters) {
      list.append(
        el(
          doc,
          'li',
          {},
          linkTo(doc, ctx, chapter.key, chapter.title ?? chapterFallback(ctx, chapter)),
          ' ',
          badge(doc, t, 'state', chapter.state),
          ' ',
          badge(doc, t, 'verification', chapter.verification?.quotations ?? 'unstated'),
        ),
      );
    }
    main.append(list);
  } else if (own) {
    main.append(...unitsOf(ctx, own));
  }

  const content = data.contentFor(id);
  if (content.arguments.length + content.concepts.length + content.positions.length > 0) {
    main.append(el(doc, 'h2', { text: t('pub_content') }));
    for (const [label, list] of [
      [t('pub_arguments'), content.arguments],
      [t('pub_concepts'), content.concepts],
      [t('pub_positions'), content.positions],
    ]) {
      if (list.length === 0) continue;
      main.append(el(doc, 'h3', { text: label }));
      main.append(
        el(
          doc,
          'ul',
          {},
          list.map((item) =>
            el(
              doc,
              'li',
              {},
              linkTo(doc, ctx, item.id, item.title ?? item.name ?? item.id),
              ' ',
              badge(doc, t, 'status', item.status),
              item.provenance?.drafted_by?.includes('AI-assisted') ? [' ', aiBadge(doc, t)] : null,
            ),
          ),
        ),
      );
    }
  }

  // Reception and development appear when something is recorded.
  const reception = relatedSection(doc, ctx, data.reception(id), { title: t('pub_reception') });
  if (reception) main.append(reception);
  const development = relatedSection(doc, ctx, data.development(id), { title: t('pub_development') });
  if (development) {
    development.querySelector('[id]')?.setAttribute('id', 'development-heading');
    main.append(development);
  }

  main.append(el(doc, 'h2', { text: t('pub_data') }));
  const published = rows('pub-data');
  const history = editionHistory(ctx, citation);
  if (history.length)
    published.row(
      t('pub_editions'),
      el(
        doc,
        'ul',
        {},
        history.map((h) => el(doc, 'li', { text: h })),
      ),
    );
  if (citation.publication?.publisher)
    published.row(
      t('pub_publisher'),
      [citation.publication.place, citation.publication.publisher].filter(Boolean).join(': '),
    );
  published.row(
    t('pub_rights'),
    t('pub_rights_value', {
      state: t(`badge_state_${source.state}`),
      class: t(`rights_class_${source.class ?? 'undecided'}`),
    }),
  );
  if (own)
    published.row(
      t('pub_verification'),
      badge(doc, t, 'verification', own.verification?.quotations ?? 'unstated'),
      ' ',
      badge(doc, t, 'pages', own.verification?.pages ?? 'unstated'),
    );
  main.append(published.dl);
  const unique = main.querySelectorAll('[id="related-heading"]');
  unique.forEach((node, index) => index > 0 && node.removeAttribute('id'));
  main.append(metaLine(ctx, data.idsOfSource(id)));
  // The source's quotations and its chapters', for marking a highlight that is also one of them.
  const quotes = [id, ...chapters.map((c) => c.key)].flatMap((key) => {
    const path = data.pathOf(key);
    return data
      .quotationsOf(key)
      .map((q) => ({ text: q.text, href: path === null ? null : `${ctx.href(path)}#${q.id}` }));
  });
  const copies = myCopiesBlock(ctx, id, { open: false, quotes });
  if (copies) main.append(copies);
  const media = mediaBlock(ctx, id);
  if (media) main.append(media);
  main.append(actions(ctx, { key: id, title: citation.title, cite, citeShown: citing }));
  return main;
}

/**
 * The way to the chapters before and after this one, in the order of the book's chapter list (D96): `top` and `foot` are labelled pairs,
 * `sides` the two buttons that stay in the margins of a wide window (the stylesheet shows one set or the other). Null for a record that
 * is not one of several chapters.
 */
function chapterSteps(ctx, record) {
  const { doc, t, data } = ctx;
  const chapters = data.chaptersOf(record.source);
  const at = chapters.findIndex((c) => c.key === record.key);
  if (at === -1 || chapters.length < 2) return null;
  const steps = [
    ['prev', chapters[at - 1]],
    ['next', chapters[at + 1]],
  ].filter(([, chapter]) => chapter !== undefined);
  const title = (chapter) => chapter.title ?? chapterFallback(ctx, chapter);
  const link = (way, chapter, attrs, ...children) =>
    el(
      doc,
      'a',
      { href: ctx.href(data.pathOf(chapter.key)), 'data-link': true, rel: way, class: `chapter-${way}`, ...attrs },
      ...children,
    );
  const pair = (tag, attrs) =>
    el(
      doc,
      tag,
      attrs,
      steps.map(([way, chapter]) =>
        link(
          way,
          chapter,
          {},
          el(doc, 'span', { class: 'chapter-way', text: t(`chapter_${way}`) }),
          ' ',
          richText(doc, title(chapter)),
        ),
      ),
    );
  return {
    top: pair('div', { class: 'chapter-steps chapter-steps-top' }),
    foot: pair('nav', { class: 'chapter-steps chapter-steps-foot', 'aria-label': t('chapter_steps') }),
    sides: el(
      doc,
      'div',
      { class: 'chapter-sides' },
      steps.map(([way, chapter]) => {
        const name = `${t(`chapter_${way}_name`)}: ${title(chapter).replace(/\*/g, '')}`;
        return link(
          way,
          chapter,
          { 'aria-label': name, title: name },
          el(doc, 'span', { 'aria-hidden': 'true', text: way === 'prev' ? '‹' : '›' }),
        );
      }),
    ),
  };
}

/** A chapter (or any record that is not the source-level one). */
export function renderChapter(ctx, key) {
  const { doc, t, data } = ctx;
  const record = data.records.get(key);
  if (record === undefined) return notFound(ctx);
  const source = data.sources.get(record.source);
  const main = el(doc, 'article');
  main.append(
    el(
      doc,
      'p',
      { class: 'crumb' },
      el(
        doc,
        'a',
        { href: ctx.href(`/publication/${encodeURIComponent(record.source)}`), 'data-link': true },
        '← ',
        richText(doc, source?.citation?.title ?? source?.displayTitle ?? record.source),
      ),
    ),
  );
  const steps = chapterSteps(ctx, record);
  if (steps) main.append(steps.top, steps.sides);
  const cover = record.source ? coverOrPlaceholder(ctx, record.source, 'cover cover-small') : null;
  if (cover) main.append(cover);
  const recordHeading = el(
    doc,
    'h1',
    { id: 'page-heading' },
    richText(doc, record.title ?? source?.citation?.title ?? source?.displayTitle ?? key),
  );
  main.append(titleRow(doc, recordHeading, recordBadges(ctx, record)));
  if (record.chapterNumber !== null && record.chapterNumber !== undefined)
    main.append(el(doc, 'p', { class: 'meta', text: t('chapter_number', { number: record.chapterNumber }) }));
  // The reader's questions first: the summary, the main claims and the rest of the content. The record's bookkeeping (its key, type and
  // tags) and the key to the symbols come last.
  const content = record.fields.filter((f) => !DETAIL_FIELDS.has(f.name));
  const details = record.fields.filter((f) => DETAIL_FIELDS.has(f.name));
  const hasClaims = data.claimsOf(record.key).length > 0;
  const claimsField = (f) => hasClaims && /^Main claims\b/.test(f.name);
  const fieldList = (list, id) => {
    const dl = el(doc, 'dl', { id });
    for (const f of list) {
      dl.append(
        el(doc, 'dt', { text: f.name }),
        el(
          doc,
          'dd',
          {},
          claimsField(f)
            ? claimsList(ctx, record)
            : linkMentions(ctx, textBlock(doc, f.value, {}, f.name), record.source ?? record.key),
        ),
      );
    }
    return dl;
  };
  const claimsInFields = content.some(claimsField);
  main.append(fieldList(content, 'record-fields'), ...unitsOf(ctx, record, { claimsInFields }));
  // At the end of the chapter's own content, where a reader finishes.
  if (steps) main.append(steps.foot);
  const copies = myCopiesBlock(ctx, record.source, { section: plainTitle(record.title) });
  if (copies) main.append(copies);
  const media = mediaBlock(ctx, record.source, key);
  if (media) main.append(media);
  const groups = data.related([key, ...data.claimsOf(key).map((c) => c.id)]);
  const rel = relatedSection(doc, ctx, groups);
  if (rel) main.append(rel);
  const aside = el(doc, 'section', {
    id: 'record-details',
    class: 'record-details',
    'aria-labelledby': 'record-details-heading',
  });
  aside.append(
    el(doc, 'h2', { id: 'record-details-heading', text: t('record_details') }),
    fieldList(details, 'record-detail-fields'),
  );
  aside.append(
    el(
      doc,
      'p',
      { class: 'hint' },
      el(doc, 'a', { href: `${ctx.href('/about')}#status-meanings`, 'data-link': true, text: t('record_symbol_key') }),
    ),
  );
  main.append(aside);
  main.append(metaLine(ctx, [key, ...data.claimsOf(key).map((c) => c.id), ...data.quotationsOf(key).map((q) => q.id)]));
  const authors = (record.authors?.ids ?? []).map((id) => data.titleOf(id));
  main.append(
    actions(ctx, {
      key,
      title: record.title ?? key,
      cite: {
        work: chicagoWork(source?.citation ?? {}, record, { chapterAuthors: authors }),
        platformTitle: record.title ?? key,
        verification: record.verification,
      },
    }),
  );
  return main;
}

export function claimItem(ctx, id) {
  const { doc, t, data } = ctx;
  const claim = data.claims.get(id);
  const li = el(doc, 'li', { id: `unit-${id}` });
  if (claim === undefined) return el(doc, 'li', { text: id });
  const record = data.records.get(claim.record);
  li.append(
    linkMentions(ctx, richText(doc, claim.text)),
    ' ',
    el(doc, 'a', {
      href: `${ctx.href(`/record/${encodeURIComponent(claim.record)}`)}#${encodeURIComponent(id)}`,
      'data-link': true,
      text: data.titleOf(id),
    }),
    ' ',
    badge(doc, t, 'pages', record?.verification?.pages ?? 'unstated'),
  );
  return li;
}

/** The provenance sentence ("Drafted by X; reviewed and confirmed by Y on Z."), or null when the item records none. */
const provenanceText = (ctx, item) => {
  const { t } = ctx;
  const p = item.provenance ?? {};
  if (p.drafted_by === undefined && p.reviewed_by === undefined) return null;
  return p.reviewed_by
    ? t('provenance_reviewed', { by: p.reviewed_by, on: p.reviewed_on, drafted: p.drafted_by })
    : t('provenance_unreviewed', { drafted: p.drafted_by ?? '—' });
};

export const authoredBadges = (ctx, item) => {
  const { doc, t } = ctx;
  const note = provenanceText(ctx, item);
  return el(
    doc,
    'p',
    { class: 'badges' },
    badge(doc, t, 'status', item.status, note),
    item.provenance?.drafted_by?.includes('AI-assisted') ? [' ', aiBadge(doc, t, note)] : null,
    item.basis ? [' ', badge(doc, t, 'basis', item.basis)] : null,
  );
};

/** Who drafted and who reviewed an item: set at the foot of its page (and in the tooltip of its markers), not under the title. */
export const provenanceNote = (ctx, item) => {
  const text = provenanceText(ctx, item) ?? ctx.t('provenance_unreviewed', { drafted: '—' });
  return el(ctx.doc, 'p', { class: 'meta provenance', id: 'provenance', text });
};

export function renderArgument(ctx, id) {
  const { doc, t, data } = ctx;
  const a = data.arguments.get(id);
  if (a === undefined) return notFound(ctx);
  const main = el(doc, 'article');
  main.append(titleRow(doc, el(doc, 'h1', { id: 'page-heading', text: a.title }), authoredBadges(ctx, a)));
  if (a.status === 'suggested')
    main.append(el(doc, 'p', { class: 'warning', role: 'note', id: 'suggested-note', text: t('suggested_note') }));
  const section = (heading, ids, ordered = true) => {
    if (!ids?.length) return;
    main.append(
      el(doc, 'h2', { text: heading }),
      el(
        doc,
        ordered ? 'ol' : 'ul',
        {},
        ids.map((c) => claimItem(ctx, c)),
      ),
    );
  };
  section(t('arg_central'), [a.central_proposition], false);
  section(t('arg_premises'), a.premises);
  main.append(
    el(doc, 'h2', { text: t('arg_reasoning') }),
    el(doc, 'p', { id: 'reasoning', text: a.reasoning.replace(/\s+/g, ' ').trim() }),
  );
  section(t('arg_conclusions'), a.conclusions);
  section(t('arg_qualifications'), a.qualifications, false);
  const responses = [...data.interpretations.values()].filter(
    (i) => (a.critical_responses ?? []).includes(i.id) || [a.central_proposition, ...a.source].includes(i.target?.id),
  );
  if (responses.length) {
    main.append(el(doc, 'h2', { text: t('arg_responses') }));
    main.append(
      el(
        doc,
        'ul',
        {},
        responses.map((i) =>
          el(doc, 'li', {}, `${data.titleOf(i.author.id)}: ${i.text} `, badge(doc, t, 'status', i.status)),
        ),
      ),
    );
  }
  const links = [...(a.related?.concepts ?? []), ...(a.related?.arguments ?? []), ...(a.related?.thinkers ?? [])];
  if (links.length || a.source?.length) {
    main.append(el(doc, 'h2', { text: t('arg_related') }));
    main.append(
      el(
        doc,
        'ul',
        {},
        [...a.source, ...links].filter((x) => data.pathOf(x)).map((x) => el(doc, 'li', {}, linkTo(doc, ctx, x))),
      ),
    );
  }
  main.append(
    metaLine(ctx, [id]),
    actions(ctx, {
      key: id,
      title: a.title,
      cite: {
        work: `${t('app_title')}. “${a.title}.” ${t('cite_argument_note')}`,
        platformTitle: a.title,
        verification: undefined,
      },
    }),
  );
  main.append(provenanceNote(ctx, a));
  return main;
}

export function renderConcept(ctx, id) {
  const { doc, t, data } = ctx;
  const c = data.concepts.get(id);
  if (c === undefined) return notFound(ctx);
  const main = el(doc, 'article');
  main.append(titleRow(doc, el(doc, 'h1', { id: 'page-heading', text: c.name }), authoredBadges(ctx, c)));
  main.append(el(doc, 'h2', { text: t('concept_definition') }), el(doc, 'p', { id: 'definition', text: c.definition }));
  // How the collection's subject treats the concept: `in_subject` (any collection) or `in_odonovan` (the first collection's name for it).
  const inSubject = c.in_subject ?? c.in_odonovan;
  if (inSubject)
    main.append(
      el(doc, 'h2', { text: t('concept_in_odonovan') }),
      el(doc, 'p', { id: 'in-odonovan', text: inSubject.replace(/\s+/g, ' ').trim() }),
    );
  if (c.evidence?.length)
    main.append(
      el(doc, 'h2', { text: t('concept_evidence') }),
      el(
        doc,
        'ul',
        {},
        c.evidence.map((e) => claimItem(ctx, e)),
      ),
    );
  const links = [
    ...(c.related?.concepts ?? []),
    ...(c.related?.arguments ?? []),
    ...(c.related?.positions ?? []),
  ].filter((x) => data.pathOf(x));
  if (links.length)
    main.append(
      el(doc, 'h2', { text: t('concept_related') }),
      el(
        doc,
        'ul',
        {},
        links.map((x) => el(doc, 'li', {}, linkTo(doc, ctx, x))),
      ),
    );
  const positions = [...data.positions.values()].filter((p) => p.concept === id);
  if (positions.length > 0) {
    main.append(
      el(doc, 'h2', { text: t('concept_positions') }),
      el(
        doc,
        'ul',
        { id: 'concept-positions' },
        positions.map((p) => el(doc, 'li', {}, linkTo(doc, ctx, p.id), ' ', badge(doc, t, 'status', p.status))),
      ),
    );
    if (positions.length >= 2) {
      main.append(
        el(
          doc,
          'p',
          {},
          el(doc, 'a', {
            href: ctx.href(`/compare?concept=${encodeURIComponent(id)}`),
            'data-link': true,
            id: 'compare-concept-link',
            text: t('pos_compare_all'),
          }),
        ),
      );
    }
  }
  const hub = Object.values(data.hubs).find((h) => h.concept === id);
  if (hub) main.append(renderHubTable(ctx, hub));
  if (c.tag_links?.length)
    main.append(el(doc, 'p', { class: 'tags', text: `${t('record_tags')}: ${c.tag_links.join('; ')}` }));
  main.append(
    metaLine(ctx, [id]),
    actions(ctx, {
      key: id,
      title: c.name,
      cite: {
        work: `${t('app_title')}. “${c.name}.” ${t('cite_concept_note')}`,
        platformTitle: c.name,
        verification: undefined,
      },
    }),
  );
  main.append(provenanceNote(ctx, c));
  return main;
}

function personWorks(ctx, id) {
  const { doc, t, data } = ctx;
  const works = data.worksBy(id);
  if (works.size === 0) return null;
  const list = el(doc, 'ul', { id: 'works' });
  for (const [sourceId, recs] of works)
    list.append(
      el(
        doc,
        'li',
        {},
        linkTo(doc, ctx, sourceId),
        ` (${t(recs.length === 1 ? 'works_record_one' : 'works_records', { count: recs.length })})`,
      ),
    );
  return el(doc, 'section', {}, el(doc, 'h2', { text: t('person_works') }), list);
}

/** Thinker page: O’Donovan, anchors and historical figures. The section "In O’Donovan" is the scoped view (D12). */
export function renderThinker(ctx, id) {
  const { doc, t, data } = ctx;
  const p = data.thinkers.get(id);
  if (p === undefined) return notFound(ctx);
  const main = el(doc, 'article');
  main.append(el(doc, 'h1', { id: 'page-heading', text: p.display_name ?? p.name }));
  main.append(
    el(
      doc,
      'p',
      { class: 'meta' },
      [t(`kind_${p.kind}`), p.dates].filter(Boolean).join(' · '),
      // Dates a program or an AI drafted are marked until the owner confirms them.
      p.dates && p.dates_status === 'suggested' ? [' ', badge(doc, t, 'status', 'suggested')] : null,
    ),
  );
  const mentions = data.related([id]);
  const isOdonovan = p.kind === 'o_donovan' || p.kind === 'subject';
  if (!isOdonovan) {
    main.append(el(doc, 'p', { class: 'hint', text: t('thinker_scoped_note') }));
    main.append(el(doc, 'h2', { text: t('thinker_in_odonovan') }));
    const rel = relatedSection(doc, ctx, mentions, { headingLevel: 3, title: t('related_title') });
    main.append(rel ?? el(doc, 'p', { class: 'hint', text: t('pub_nothing_yet') }));
  }
  const works = personWorks(ctx, id);
  if (works) main.append(works);
  const other = elsewhereSection(ctx, id);
  if (other) main.append(other);
  const touching = [...data.arguments.values()].filter((a) => a.related?.thinkers?.includes(id));
  if (touching.length)
    main.append(
      el(doc, 'h2', { text: t('person_arguments') }),
      el(
        doc,
        'ul',
        {},
        touching.map((a) => el(doc, 'li', {}, linkTo(doc, ctx, a.id), ' ', badge(doc, t, 'status', a.status))),
      ),
    );
  const positions = [...data.positions.values()].filter((x) => x.holder?.id === id);
  if (positions.length)
    main.append(
      el(doc, 'h2', { text: t('pub_positions') }),
      el(
        doc,
        'ul',
        {},
        positions.map((x) => el(doc, 'li', { text: x.id })),
      ),
    );
  main.append(
    metaLine(ctx, [id]),
    actions(ctx, {
      key: id,
      title: p.name,
      cite: {
        work: `${t('app_title')}. “${p.name}.” ${t('cite_person_note')}`,
        platformTitle: p.name,
        verification: undefined,
      },
    }),
  );
  return main;
}

/** Scholar author page: works, and what they engage. */
export function renderScholar(ctx, id) {
  const { doc, t, data } = ctx;
  const p = data.thinkers.get(id);
  if (p === undefined) return notFound(ctx);
  const main = el(doc, 'article');
  main.append(
    el(doc, 'h1', { id: 'page-heading', text: p.display_name ?? p.name }),
    el(doc, 'p', { class: 'meta', text: t('kind_scholar') }),
  );
  const works = personWorks(ctx, id);
  main.append(works ?? el(doc, 'p', { class: 'hint', text: t('pub_nothing_yet') }));
  const other = elsewhereSection(ctx, id);
  if (other) main.append(other);
  const workIds = [...data.worksBy(id).values()].flat().map((r) => r.key);
  const engaged = data.related(workIds, {
    exclude: (other) => workIds.includes(other) || (data.sourceOfId(other) === null && !data.thinkers.has(other)),
  });
  const rel = relatedSection(doc, ctx, engaged, { title: t('scholar_engages') });
  if (rel) main.append(rel);
  main.append(
    metaLine(ctx, [id]),
    actions(ctx, {
      key: id,
      title: p.name,
      cite: {
        work: `${t('app_title')}. “${p.name}.” ${t('cite_person_note')}`,
        platformTitle: p.name,
        verification: undefined,
      },
    }),
  );
  return main;
}

export function renderAbout(ctx) {
  const { doc, t, data } = ctx;
  const main = el(doc, 'article', { id: 'about' });
  main.append(el(doc, 'h1', { id: 'page-heading', text: t('about_title') }));
  main.append(el(doc, 'p', { text: t(data.site.subject ? 'about_intro' : 'about_intro_generic') }));
  // The editors' statements (outlook, layers, rights, takedown) belong to a published collection. A reader's own knowledge base has none.
  const published = Boolean(data.site.subject);
  if (published) {
    main.append(el(doc, 'h2', { text: t('about_framework_title') }), el(doc, 'p', { text: t('about_framework') }));
    main.append(el(doc, 'h2', { text: t('about_layers_title') }), el(doc, 'p', { text: t('about_layers') }));
  }
  main.append(el(doc, 'h2', { text: t('about_statuses_title') }));
  const dl = el(doc, 'dl', { id: 'status-meanings' });
  for (const [kind, values] of [
    ['status', ['explicit', 'editorially_identified', 'suggested', 'editorially_confirmed', 'confirmed']],
    ['verification', ['print_checked', 'text_checked', 'unchecked', 'unstated']],
    ['pages', ['checked', 'checked_in_text', 'estimated', 'unchecked', 'unstated']],
    ['state', ['listed', 'summarised']],
    ...(published ? [['role', ['odonovan_own', 'scholarship', 'sourcebook']]] : []),
    ['basis', ['explicit', 'reconstructed']],
  ]) {
    for (const v of values)
      dl.append(el(doc, 'dt', {}, badge(doc, t, kind, v)), el(doc, 'dd', { text: t(`meaning_${kind}_${v}`) }));
  }
  dl.append(el(doc, 'dt', {}, aiBadge(doc, t)), el(doc, 'dd', { text: t('meaning_ai') }));
  main.append(dl);
  if (published) {
    main.append(el(doc, 'h2', { text: t('about_rights_title') }), el(doc, 'p', { text: t('about_rights') }));
    main.append(el(doc, 'h2', { text: t('about_takedown_title') }));
    const address = ctx.data.site.contactAddress;
    main.append(
      el(
        doc,
        'p',
        { id: 'takedown' },
        address
          ? [t('about_takedown_with'), ' ', el(doc, 'a', { href: `mailto:${address}`, text: address })]
          : t('about_takedown_without'),
      ),
    );
  } else {
    main.append(el(doc, 'p', { id: 'about-personal', text: t('about_personal') }));
  }
  main.append(
    el(
      doc,
      'p',
      {},
      el(doc, 'a', { href: ctx.href('/privacy'), 'data-link': true, id: 'privacy-link', text: t('priv_link') }),
    ),
  );
  main.append(
    el(doc, 'p', {
      class: 'meta',
      text: t('meta_revised', { date: ctx.data.site.released ?? '—', version: ctx.data.site.collectionVersion ?? '—' }),
    }),
  );
  return main;
}

export function renderPrivacy(ctx) {
  const { doc, t } = ctx;
  const main = el(doc, 'article', { id: 'privacy' });
  main.append(
    el(doc, 'h1', { id: 'page-heading', text: t('priv_title') }),
    el(doc, 'p', { class: 'meta', text: t('priv_updated') }),
  );
  for (const section of ['stores', 'sends', 'host', 'backups', 'ai', 'children', 'contact']) {
    main.append(
      el(doc, 'h2', { text: t(`priv_${section}_title`) }),
      el(doc, 'p', { id: `priv-${section}`, text: t(`priv_${section}`) }),
    );
  }
  return main;
}

export function notFound(ctx) {
  const { doc, t } = ctx;
  return el(
    doc,
    'section',
    {},
    el(doc, 'h1', { id: 'page-heading', text: t('not_found') }),
    el(doc, 'p', {}, el(doc, 'a', { href: ctx.href('/'), 'data-link': true, text: t('nav_home') })),
  );
}
