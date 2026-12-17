// Looking after a draft in "My writing" (D100): moving on to a newer file, saying where it belongs (article or chapter of a book;
// active, completed or archived) and removing it from the pages. Only what the owner chooses here is saved.

import { post } from './writing.js';
import { dateLocale } from './i18n.js';
import { el } from './ui.js';

const KINDS = ['article', 'chapter'];
const STATUSES = ['active', 'completed', 'archived'];

/** A message to show once the next page has been drawn. */
const notices = new Map();
export const takeNotice = (key) => {
  const text = notices.get(key) ?? null;
  notices.delete(key);
  return text;
};

const NEWER_PROBLEMS = { 415: 'wr_add_type', 501: 'wr_newer_no_window' };

/**
 * "Use a newer version…": the computer opens its own file window, and the chosen file is checked in this draft's place. Returns its
 * parts, { button, hint, status }, for the page to place: the button beside the draft's other actions, the help under them.
 */
export function newerVersion(ctx, data) {
  const { doc, t } = ctx;
  const status = el(doc, 'p', { class: 'hint', role: 'status', id: 'newer-status', text: takeNotice(data.id) ?? '' });
  const button = el(doc, 'button', { type: 'button', id: 'newer-version', text: t('wr_newer') });
  const say = (cls, text) => {
    status.className = cls;
    status.textContent = text;
  };
  button.addEventListener('click', async () => {
    button.disabled = true;
    say('working', t('wr_add_working'));
    let problem = 'wr_failed';
    try {
      const response = await post(ctx, { id: data.id, action: 'newer' });
      if (response.ok) {
        const { changed } = await response.json();
        button.disabled = false;
        say('hint', '');
        if (!changed) return;
        notices.set(data.id, t('wr_newer_done'));
        await ctx.reload();
        return;
      }
      // Both "busy" and "already listed" are conflicts; the words say which.
      if (response.status === 409) problem = (await response.text()) === 'listed' ? 'wr_newer_listed' : 'wr_add_busy';
      else problem = NEWER_PROBLEMS[response.status] ?? problem;
    } catch {
      // said below
    }
    button.disabled = false;
    say('hint', t(problem));
  });
  const hint = el(
    doc,
    'ul',
    { class: 'hint newer-hint' },
    el(doc, 'li', { text: t('wr_newer_hint_same') }),
    el(doc, 'li', { text: t('wr_newer_hint_new') }),
  );
  return { button, hint, status };
}

const field = (doc, id, label, control) =>
  el(doc, 'p', { id: `${id}-row` }, el(doc, 'label', { for: id }, label), ' ', control);

const choice = (doc, id, values, chosen, name) => {
  const select = el(
    doc,
    'select',
    { id },
    values.map((value) => el(doc, 'option', { value, text: name(value) })),
  );
  select.value = chosen;
  return select;
};

/** The folded panel on a draft's page: where it belongs, and removing it. */
export function organisePanel(ctx, data) {
  const { doc, t } = ctx;
  const { place } = data;
  const kind = choice(doc, 'org-kind', KINDS, place.kind, (v) => t(`wr_kind_${v}`));
  const book = el(doc, 'input', { type: 'text', id: 'org-book', list: 'org-books', maxlength: '200' });
  book.value = place.book;
  const chapter = el(doc, 'input', { type: 'text', id: 'org-chapter', size: '6', maxlength: '12' });
  // A number read from the file's name is only offered: nothing is saved until the owner presses the button.
  chapter.value = place.chapter || (place.kind === 'article' ? data.chapterGuess : '');
  const bookRows = el(
    doc,
    'div',
    {},
    field(doc, 'org-book', t('wr_book'), book),
    el(
      doc,
      'datalist',
      { id: 'org-books' },
      data.books.map((value) => el(doc, 'option', { value })),
    ),
    field(doc, 'org-chapter', t('wr_chapter_field'), chapter),
  );
  const fit = () => (bookRows.hidden = kind.value !== 'chapter');
  kind.addEventListener('change', fit);
  fit();
  const status = choice(doc, 'org-status', STATUSES, place.status, (v) => t(`wr_status_${v}`));
  const said = el(doc, 'span', { class: 'hint', role: 'status' });
  const save = el(doc, 'button', { type: 'submit', id: 'org-save', text: t('wr_org_save') });
  const form = el(
    doc,
    'form',
    {},
    field(doc, 'org-kind', t('wr_kind'), kind),
    bookRows,
    field(doc, 'org-status', t('wr_status'), status),
    el(doc, 'p', {}, save, ' ', said),
  );
  const where =
    place.kind === 'chapter'
      ? [place.chapter ? t('wr_chapter_number', { number: place.chapter }) : t('wr_kind_chapter'), place.book]
      : [t('wr_kind_article')];
  const summary = el(doc, 'summary', {
    text: t('wr_organise', { place: [...where, t(`wr_status_${place.status}`)].join(' · ') }),
  });
  const remove = el(doc, 'button', { type: 'button', id: 'delete-draft', text: t('wr_delete') });
  const panel = el(doc, 'details', { id: 'organise' }, summary, form, el(doc, 'p', {}, remove));
  const send = async (request) => {
    try {
      const response = await post(ctx, { id: data.id, ...request });
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (kind.value === 'chapter' && book.value.trim() === '') {
      said.textContent = t('wr_book_needed');
      book.focus();
      return;
    }
    save.disabled = true;
    const request = { action: 'organise', kind: kind.value, book: book.value, chapter: chapter.value };
    const done = await send({ ...request, status: status.value });
    save.disabled = false;
    if (!done) return (said.textContent = t('wr_failed'));
    await ctx.reload();
  });
  remove.addEventListener('click', async () => {
    if (!ctx.confirm(t('wr_confirm_delete', { name: data.name }))) return;
    remove.disabled = true;
    const done = await send({ action: 'delete' });
    remove.disabled = false;
    if (!done) return (said.textContent = t('wr_failed'));
    notices.set('list', t('wr_deleted', { folder: done.renamed }));
    ctx.go('/writing');
  });
  return panel;
}

let renameCount = 0;

/**
 * "Rename this book" (D106, D108): a small pencil button at the end of the book's title line, named "Rename this book…" for screen readers
 * and as its tooltip, and the form it opens under the title. Returns { button, form }; `reveal` unfolds the book first when it is folded.
 * Nothing is saved until the owner presses Rename.
 */
export function renameBookControl(ctx, book, { reveal = () => {} } = {}) {
  const { doc, t } = ctx;
  renameCount += 1;
  const id = `rename-book-${renameCount}`;
  const button = el(doc, 'button', {
    type: 'button',
    class: 'rename-book',
    title: t('wr_rename_book'),
    'aria-label': t('wr_rename_book'),
    'aria-expanded': 'false',
    'aria-controls': `${id}-form`,
    text: '✏️',
  });
  const input = el(doc, 'input', { type: 'text', id, value: book, maxlength: '200' });
  const save = el(doc, 'button', { type: 'submit', text: t('wr_rename_save') });
  const cancel = el(doc, 'button', { type: 'button', text: t('wr_rename_cancel') });
  const said = el(doc, 'p', { class: 'hint', role: 'status' });
  const form = el(
    doc,
    'form',
    { class: 'rename-book-form', id: `${id}-form`, hidden: true },
    el(doc, 'p', {}, el(doc, 'label', { for: id, text: t('wr_rename_label', { book }) }), ' ', input),
    el(doc, 'p', { class: 'hint', text: t('wr_rename_hint') }),
    el(doc, 'p', {}, save, ' ', cancel),
    said,
  );
  const close = () => {
    form.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    input.value = book;
    said.textContent = '';
  };
  button.addEventListener('click', () => {
    if (!form.hidden) return close();
    reveal();
    form.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    input.focus();
    input.select();
  });
  cancel.addEventListener('click', () => {
    close();
    button.focus();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = input.value.replace(/\s+/g, ' ').trim();
    if (name === '') return (said.textContent = t('wr_book_needed'));
    if (name === book) return cancel.click();
    save.disabled = true;
    try {
      const response = await post(ctx, { action: 'rename-book', from: book, to: name });
      if (response.ok) {
        const { count } = await response.json();
        notices.set('list', t(count === 1 ? 'wr_renamed_one' : 'wr_renamed', { count, book: name }));
        await ctx.reload();
        return;
      }
    } catch {
      // said below
    }
    save.disabled = false;
    said.textContent = t('wr_failed');
  });
  return { button, form };
}

// ---------- where an article stands with a journal (D112) ----------

const PUBLICATION_STATES = ['none', 'submitted', 'review', 'accepted', 'published', 'rejected'];
const PUB_FIELDS = ['journal', 'year', 'volume', 'issue', 'pages', 'doi', 'url'];
const PUB_DATES = ['submitted', 'accepted', 'published'];

const shortDate = (ctx, iso) =>
  new Intl.DateTimeFormat(dateLocale(ctx.uiLanguage), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** The line a list or a summary shows: "Published: Journal 12 (3), 2025, pp. 45–67"; null when the article is not submitted. */
export function publicationLine(ctx, p) {
  const { t } = ctx;
  if (!p || p.state === 'none') return null;
  const issue = p.issue ? ` (${p.issue})` : '';
  const where = [
    p.journal && `${p.journal}${p.volume ? ` ${p.volume}${issue}` : issue}`,
    p.year,
    p.pages && `pp. ${p.pages}`,
  ]
    .filter(Boolean)
    .join(', ');
  const date = { submitted: p.submitted, accepted: p.accepted }[p.state];
  const when = date ? `, ${shortDate(ctx, date)}` : '';
  if (p.state === 'published') return where ? t('wr_pub_line_published', { where }) : t('wr_pub_state_published');
  return p.journal
    ? `${t(`wr_pub_line_${p.state}`, { journal: p.journal })}${when}`
    : `${t(`wr_pub_state_${p.state}`)}${when}`;
}

/**
 * The folded "Publication" panel on an article's page: where it stands with a journal, its details, and its Zotero item (found by the
 * owner, read only). Details filled in from Zotero are only offered: nothing is kept until the owner presses Save.
 */
export function publicationPanel(ctx, data) {
  const { doc, t } = ctx;
  const p = data.place.publication ?? { state: 'none' };
  let zotero = p.zotero ?? null;
  const state = choice(doc, 'pub-state', PUBLICATION_STATES, p.state, (v) => t(`wr_pub_state_${v}`));
  const inputs = {};
  const rows = [];
  // Year, volume, issue and pages are short and stand side by side; the others take the width.
  const SHORT = new Set(['year', 'volume', 'issue', 'pages']);
  const shortRow = el(doc, 'div', { class: 'pub-short' });
  for (const name of PUB_FIELDS) {
    inputs[name] = el(doc, 'input', {
      type: 'text',
      id: `pub-${name}`,
      maxlength: name === 'url' ? '500' : '300',
      ...(SHORT.has(name) ? { size: name === 'pages' ? '9' : '6' } : { class: 'pub-wide' }),
    });
    inputs[name].value = p[name] ?? '';
    const row = field(doc, `pub-${name}`, t(`wr_pub_${name}`), inputs[name]);
    if (SHORT.has(name)) shortRow.append(row);
    else rows.push(row);
    if (name === 'journal') rows.push(shortRow);
  }
  for (const name of PUB_DATES) {
    inputs[name] = el(doc, 'input', { type: 'date', id: `pub-${name}` });
    inputs[name].value = p[name] ?? '';
    rows.push(field(doc, `pub-${name}`, t(`wr_pub_date_${name}`), inputs[name]));
  }
  const notice = takeNotice(`pub:${data.id}`);
  const said = el(doc, 'p', { class: 'hint', role: 'status', id: 'pub-status', text: notice ?? '' });
  const save = el(doc, 'button', { type: 'submit', id: 'pub-save', text: t('wr_org_save') });

  // The Zotero part: linked (open, show, fill in, unlink) or not (search and choose).
  const zoteroBox = el(doc, 'div', { id: 'pub-zotero' });
  const ask = async (request) => {
    const response = await post(ctx, { id: data.id, ...request });
    if (response.ok) return response.json();
    const why = await response.text().catch(() => '');
    throw new Error(['zotero-closed', 'zotero-api-off'].includes(why) ? why : 'failed');
  };
  const fill = (details) => {
    for (const name of PUB_FIELDS) if (details[name]) inputs[name].value = details[name];
    // An item with a journal and a year looks published: offered, and kept only if the owner saves.
    if (state.value === 'none' && details.journal && details.year) state.value = 'published';
    zotero = details.zotero;
    said.textContent = t('wr_pub_filled');
    drawZotero();
  };
  const drawZotero = () => {
    if (zotero) {
      const openPdf = zotero.pdf
        ? el(
            doc,
            'a',
            { href: `zotero://open-pdf/library/items/${zotero.pdf}`, id: 'pub-open-pdf' },
            t('wr_pub_open_pdf'),
          )
        : el(doc, 'span', { class: 'hint', text: t('wr_pub_no_pdf') });
      const showItem = el(
        doc,
        'a',
        { href: `zotero://select/library/items/${zotero.item}`, id: 'pub-show-zotero' },
        t('wr_pub_show_zotero'),
      );
      const refill = el(doc, 'button', { type: 'button', id: 'pub-refill', text: t('wr_pub_refill') });
      refill.addEventListener('click', async () => {
        refill.disabled = true;
        try {
          fill(await ask({ action: 'zotero-item', key: zotero.item }));
        } catch (error) {
          said.textContent = t(`wr_pub_${error.message.replaceAll('-', '_')}`);
        }
        refill.disabled = false;
      });
      const unlink = el(doc, 'button', { type: 'button', id: 'pub-unlink', text: t('wr_pub_unlink') });
      unlink.addEventListener('click', () => {
        zotero = null;
        said.textContent = t('wr_pub_unlinked');
        drawZotero();
      });
      zoteroBox.replaceChildren(
        el(doc, 'p', {}, el(doc, 'strong', { text: t('wr_pub_linked') }), ' ', openPdf, ' · ', showItem),
        el(doc, 'p', {}, refill, ' ', unlink),
      );
      return;
    }
    const query = el(doc, 'input', { type: 'search', id: 'pub-zotero-q', value: data.name, maxlength: '200' });
    const find = el(doc, 'button', { type: 'button', id: 'pub-zotero-find', text: t('wr_pub_find') });
    const found = el(doc, 'div', { id: 'pub-zotero-found', 'aria-live': 'polite' });
    find.addEventListener('click', async () => {
      find.disabled = true;
      found.replaceChildren(el(doc, 'p', { class: 'working', text: t('wr_pub_searching') }));
      try {
        const { items } = await ask({ action: 'zotero-search', q: query.value });
        found.replaceChildren(
          items.length === 0
            ? el(doc, 'p', { class: 'hint', text: t('wr_pub_none_found') })
            : el(
                doc,
                'ul',
                {},
                items.map((item) => {
                  const choose = el(doc, 'button', { type: 'button', class: 'pub-choose', text: t('wr_pub_choose') });
                  choose.addEventListener('click', async () => {
                    choose.disabled = true;
                    try {
                      fill(await ask({ action: 'zotero-item', key: item.key }));
                    } catch (error) {
                      choose.disabled = false;
                      said.textContent = t(`wr_pub_${error.message.replaceAll('-', '_')}`);
                    }
                  });
                  const about = [item.creators, item.year, item.journal].filter(Boolean).join(' · ');
                  return el(
                    doc,
                    'li',
                    {},
                    el(doc, 'span', { text: item.title }),
                    about ? el(doc, 'span', { class: 'draft-detail', text: about }) : null,
                    choose,
                  );
                }),
              ),
        );
      } catch (error) {
        found.replaceChildren(el(doc, 'p', { class: 'hint', text: t(`wr_pub_${error.message.replaceAll('-', '_')}`) }));
      }
      find.disabled = false;
    });
    zoteroBox.replaceChildren(
      el(doc, 'p', { class: 'hint', text: t('wr_pub_find_hint') }),
      el(doc, 'p', {}, el(doc, 'label', { for: 'pub-zotero-q', text: t('wr_pub_find_label') }), ' ', query, ' ', find),
      found,
    );
  };
  drawZotero();

  const form = el(
    doc,
    'form',
    {},
    field(doc, 'pub-state', t('wr_pub_state'), state),
    el(doc, 'h2', { class: 'pub-sub', text: t('wr_pub_zotero') }),
    zoteroBox,
    el(doc, 'h2', { class: 'pub-sub', text: t('wr_pub_details') }),
    ...rows,
    el(doc, 'p', {}, save),
    said,
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    save.disabled = true;
    const publication = { state: state.value, ...(zotero ? { zotero } : {}) };
    for (const name of [...PUB_FIELDS, ...PUB_DATES]) publication[name] = inputs[name].value;
    try {
      const response = await post(ctx, { id: data.id, action: 'publication', publication });
      if (response.ok) {
        notices.set(`pub:${data.id}`, t('wr_pub_saved'));
        await ctx.reload();
        return;
      }
    } catch {
      // said below
    }
    save.disabled = false;
    said.textContent = t('wr_failed');
  });
  const line = publicationLine(ctx, data.place.publication);
  return el(
    doc,
    'details',
    // Open again after a save, so the owner sees it was kept.
    { id: 'publication', open: notice !== null },
    el(doc, 'summary', { text: t('wr_pub_summary', { state: line ?? t('wr_pub_state_none') }) }),
    form,
  );
}
