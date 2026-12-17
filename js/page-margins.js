// The side margins of a very wide desktop window (D102–D104). Left: "On this page" with the page's status, Cite and Open my copy under it,
// the pages visited recently, and the people and works the page links to. Right: the notes and bookmarks. Everything here repeats what the
// page already holds or does (the buttons press the page's own), so nothing new is claimed; a suggested item keeps its suggested marker.
// The stylesheet shows the margins only on a wide window with a mouse; elsewhere they are hidden and the notes stay at the foot of the page.

import { buildOutline, markCurrent, outlineHeadings } from './page-outline.js';
import { el } from './ui.js';

// The left margin appears from about 1300 pixels, the notes in the right margin from about 1500 (D105).
export const LEFT_WIDE = '(min-width: 81.25rem) and (hover: hover)';
export const NOTES_WIDE = '(min-width: 93.75rem) and (hover: hover)';
const TRAIL_KEY = 'cl_trail';
const TRAIL_KEEP = 12;
const TRAIL_SHOWN = 6;
const RELATED_SHOWN = 30;

// ---------- the trail of pages visited ----------

/** The pages visited, most recent first: [{ path, title }]. Kept per collection, because each collection has its own address. */
export function readTrail(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage.getItem(TRAIL_KEY) ?? '[]');
    return Array.isArray(list)
      ? list.filter((v) => typeof v?.path === 'string' && v.path.startsWith('/') && typeof v.title === 'string')
      : [];
  } catch {
    return [];
  }
}

/** Puts a page at the head of the trail (once only). */
export function rememberVisit(visit, storage = globalThis.localStorage) {
  const list = [visit, ...readTrail(storage).filter((v) => v.path !== visit.path)].slice(0, TRAIL_KEEP);
  try {
    storage.setItem(TRAIL_KEY, JSON.stringify(list));
  } catch {
    // not kept: the trail simply stays as it was
  }
}

function trailNav(doc, t, href, currentPath, storage) {
  const visits = readTrail(storage)
    .filter((v) => v.path !== currentPath)
    .slice(0, TRAIL_SHOWN);
  if (visits.length === 0) return null;
  return el(
    doc,
    'nav',
    { class: 'page-trail', 'aria-labelledby': 'trail-heading' },
    el(doc, 'p', { id: 'trail-heading', class: 'margin-title', text: t('trail_title') }),
    el(
      doc,
      'ul',
      {},
      visits.map((v) => el(doc, 'li', {}, el(doc, 'a', { href: href(v.path), 'data-link': '' }, v.title))),
    ),
  );
}

// ---------- the right margin ----------

const stripIds = (node) => {
  node.removeAttribute?.('id');
  for (const e of node.querySelectorAll?.('[id]') ?? []) e.removeAttribute('id');
  return node;
};

/** "This page": the page's status markers, and buttons that press the page's own Cite and Open my copy. Null when there is none. */
function quickSection(doc, t, page) {
  const badges = page.querySelector('.title-row .badges');
  const cite = page.querySelector('details.cite');
  const open = page.querySelector('#open-my-copy');
  // Every button that opens the reader's copy: the main one, the same copy in another format, and "at this chapter".
  const openers = [...page.querySelectorAll('.open-copy button[data-short]')].filter((b) => !b.closest('.margin-left'));
  if (!badges && !cite && !open) return null;
  // No heading of its own: it stands under the outline as part of it. Screen readers still hear its name.
  const box = el(doc, 'div', { class: 'margin-quick', role: 'group', 'aria-label': t('side_page') });
  if (badges) box.append(stripIds(badges.cloneNode(true)));
  const row = el(doc, 'p', { class: 'margin-buttons' });
  const status = el(doc, 'p', { class: 'hint margin-status', role: 'status' });
  if (cite) {
    const b = el(doc, 'button', { type: 'button', class: 'quick-cite', text: t('cite_button') });
    b.addEventListener('click', () => {
      cite.open = true;
      cite.scrollIntoView({ block: 'start' });
      cite.querySelector('summary')?.focus({ preventScroll: true });
    });
    row.append(b);
  }
  for (const source of openers) {
    // Short for the narrow margin ("EPUB↗", "PDF↗", D139); the page's own words stay as the tooltip and for screen readers.
    const full = source.textContent;
    const short = source.dataset.short === 'chapter' ? t('side_open_chapter') : `${source.dataset.short}↗`;
    const b = el(doc, 'button', { type: 'button', class: 'quick-open', title: full, 'aria-label': full, text: short });
    b.addEventListener('click', () => {
      source.click();
      // The page says whether the file opened; the same words are shown here, beside the button pressed.
      const said = page.querySelector('#my-copies-status');
      const copy = () => (status.textContent = said?.textContent ?? '');
      setTimeout(copy, 400);
      setTimeout(copy, 1500);
    });
    row.append(' ', b);
  }
  if (row.childNodes.length > 0) box.append(row, status);
  return box;
}

/** "Related": the people and works the page links to (each once), and its links to the owner's other collections. Null when none. */
function relatedSection(doc, t, page, currentPath, href) {
  const own = href(currentPath);
  const seen = new Set();
  const pick = (selector) =>
    [...page.querySelectorAll(selector)].filter((a) => {
      const target = a.getAttribute('href');
      if (!target || target === own || seen.has(target) || a.closest('.margin-left, .margin-right, #workspace-block'))
        return false;
      seen.add(target);
      return a.textContent.trim() !== '';
    });
  const people = pick('a[href*="/thinker/"]:not(.lens-link), a[href*="/scholar/"]:not(.lens-link)');
  const works = pick('a[href*="/publication/"]:not(.lens-link)');
  const elsewhere = [...page.querySelectorAll('#elsewhere a.lens-link')];
  if (people.length + works.length + elsewhere.length === 0) return null;
  const box = el(doc, 'section', { class: 'margin-related', 'aria-labelledby': 'related-heading' });
  box.append(el(doc, 'h2', { id: 'related-heading', class: 'margin-title', text: t('side_related') }));
  const group = (title, links) => {
    if (links.length === 0) return;
    const shown = links.slice(0, RELATED_SHOWN);
    box.append(
      el(doc, 'h3', { text: title }),
      el(
        doc,
        'ul',
        {},
        shown.map((a) => {
          const copy = el(
            doc,
            'a',
            { href: a.getAttribute('href') },
            a.textContent.replace(/^[\s←→↗]+|[\s←→↗]+$/g, ''),
          );
          if (a.hasAttribute('data-link')) copy.setAttribute('data-link', '');
          return el(doc, 'li', {}, copy);
        }),
      ),
      links.length > shown.length
        ? el(doc, 'p', { class: 'hint', text: t('side_more', { count: links.length - shown.length }) })
        : '',
    );
  };
  group(t('side_people'), people);
  group(t('side_works'), works);
  group(t('side_elsewhere'), elsewhere);
  return box;
}

// ---------- putting it together ----------

/**
 * Adds the margins to the page shown in `viewEl` and keeps them up to date as parts of the page arrive. Returns a function that removes
 * them and stops watching (call it before the next page is shown).
 */
export function attachMargins({ doc, t, win = globalThis, viewEl, href, currentPath, storage = win.localStorage }) {
  const page = viewEl.firstElementChild;
  if (!page) return () => {};
  const left = el(doc, 'div', { class: 'margin-left' });
  const right = el(doc, 'aside', { class: 'margin-right', 'aria-label': t('side_label') });
  const outlineSlot = el(doc, 'div');
  const quickSlot = el(doc, 'div', { class: 'margin-quick-slot' });
  const notesSlot = el(doc, 'div', { class: 'margin-notes-slot' });
  const layerSlot = el(doc, 'div', { class: 'margin-notes' });
  const relatedSlot = el(doc, 'div');
  const trail = trailNav(doc, t, href, currentPath, storage);
  // Left: the outline with the page's status and buttons under it, the pages visited, then the page's links (which may run long).
  // Right: the notes alone, which need the room.
  left.append(outlineSlot, quickSlot, trail ?? '', relatedSlot);
  right.append(notesSlot, layerSlot);
  // The left margin first, so a keyboard or screen reader reaches it before the content it lists; the right one after the page.
  viewEl.prepend(left);
  viewEl.append(right);

  let nav = null;
  let signature = '';
  const refresh = () => {
    const headings = outlineHeadings(page);
    const links = [...page.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    const next = [
      ...headings.map((h) => h.textContent),
      ...links,
      page.querySelector('#open-my-copy') ? 'open' : '',
    ].join('\n');
    if (next === signature) return;
    signature = next;
    nav = buildOutline(doc, t, page);
    outlineSlot.replaceChildren(...(nav ? [nav] : []));
    quickSlot.replaceChildren(...[quickSection(doc, t, page)].filter(Boolean));
    relatedSlot.replaceChildren(...[relatedSection(doc, t, page, currentPath, href)].filter(Boolean));
    markCurrent(nav, doc, win);
    placeNotes();
  };

  // The notes move into the right margin on a wide window and go back to their place in the page otherwise. In the margin the list of
  // notes stands apart from the bookmark bar and the form (which stay in view), and each note stands level with the part of the page it
  // belongs to (D105): the page as a whole (its title), a section, a claim or a quotation.
  const wide = win.matchMedia?.(NOTES_WIDE);
  let home = null;
  let listHome = null;
  const placeNotes = () => {
    const notes = doc.getElementById('workspace-block');
    if (!notes) return;
    if (wide?.matches && notes.parentElement !== notesSlot) {
      home = doc.createComment('notes');
      notes.before(home);
      notesSlot.append(notes);
    } else if (!wide?.matches && notes.parentElement === notesSlot && home) {
      returnList();
      home.replaceWith(notes);
      home = null;
    }
    if (wide?.matches) takeList();
    layoutNotes();
  };
  // The notes block redraws its list after every change; the new list is taken into the margin each time.
  const takeList = () => {
    const block = doc.getElementById('workspace-block');
    const list = block?.querySelector('#notes-list');
    if (!list) return;
    for (const old of layerSlot.querySelectorAll('#notes-list')) old.remove();
    listHome = doc.createComment('notes-list');
    list.before(listHome);
    layerSlot.append(list);
  };
  const returnList = () => {
    const list = layerSlot.querySelector('#notes-list');
    if (list && listHome?.isConnected) listHome.replaceWith(list);
    else list?.remove();
    listHome = null;
    for (const li of doc.querySelectorAll('#notes-list > li')) li.style.removeProperty('top');
  };
  const anchorOf = (target) => {
    const inSection = /#s:([a-z0-9-]+)$/.exec(target ?? '');
    const found = inSection
      ? page.querySelector(`[data-section-key="${inSection[1]}"]`)
      : target
        ? doc.getElementById(target)
        : null;
    return found && page.contains(found) ? found : (page.querySelector('#page-heading') ?? page);
  };
  const GAP = 10;
  const layoutNotes = () => {
    const list = layerSlot.querySelector('#notes-list');
    if (!wide?.matches || !list) return;
    const top = right.getBoundingClientRect().top;
    const block = doc.getElementById('workspace-block');
    // Notes start below the bar and the form as they stand at the top of the page.
    let floor = block ? block.offsetHeight + GAP : 0;
    const items = [...list.children]
      .map((li, order) => ({ li, order, want: anchorOf(li.dataset.target).getBoundingClientRect().top - top }))
      .sort((a, b) => a.want - b.want || a.order - b.order);
    for (const item of items) {
      const y = Math.max(item.want, floor);
      item.li.style.top = `${Math.round(y)}px`;
      floor = y + item.li.offsetHeight + GAP;
    }
    list.style.minHeight = `${Math.round(floor)}px`;
  };
  wide?.addEventListener?.('change', placeNotes);
  // Pictures and late sections change where things stand; so does the window's width.
  const resized = win.ResizeObserver ? new win.ResizeObserver(() => layoutNotes()) : null;
  resized?.observe(page);
  win.addEventListener('resize', layoutNotes);
  // The note form follows the section being read until the reader chooses for themselves.
  const followSection = () => {
    const select = doc.getElementById('note-target');
    if (!wide?.matches || !select || select.dataset.chosen === 'yes' || !nav) return;
    const key = doc.getElementById(nav.querySelector('a[aria-current]')?.dataset.section ?? '')?.dataset.sectionKey;
    const option = key ? [...select.options].find((o) => o.value.endsWith(`#s:${key}`)) : null;
    select.value = option ? option.value : select.options[0].value;
  };

  let timer = null;
  const observer = new win.MutationObserver(() => {
    win.clearTimeout(timer);
    timer = win.setTimeout(refresh, 150);
  });
  observer.observe(page, { childList: true, subtree: true });
  // The notes block in the margin redraws itself after a note is added, changed or deleted.
  const notesWatch = new win.MutationObserver(() => {
    if (!wide?.matches) return;
    if (notesSlot.querySelector('#notes-list')) takeList();
    layoutNotes();
    followSection();
  });
  notesWatch.observe(notesSlot, { childList: true, subtree: true });
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    win.requestAnimationFrame(() => {
      ticking = false;
      markCurrent(nav, doc, win);
      followSection();
    });
  };
  win.addEventListener('scroll', onScroll, { passive: true });
  refresh();
  return () => {
    observer.disconnect();
    notesWatch.disconnect();
    resized?.disconnect();
    win.removeEventListener('resize', layoutNotes);
    win.clearTimeout(timer);
    win.removeEventListener('scroll', onScroll);
    wide?.removeEventListener?.('change', placeNotes);
    left.remove();
    right.remove();
  };
}
