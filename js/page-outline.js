// "On this page": a short outline of a page's sections, shown in the left margin of a very wide desktop window (D102; placed and kept up
// to date by page-margins.js). It is built from the page's own section headings, so it says nothing the page does not.

import { el } from './ui.js';

const MIN_SECTIONS = 3;

/**
 * The section headings an outline lists, in page order: the page's h2s and, on a record page, the names of the record's fields (Summary,
 * Main claims …), which are its main sections. Not those of the notes panel, printed-only parts, a dialog (the citation panel) or
 * anything hidden.
 */
export function outlineHeadings(view) {
  return [...view.querySelectorAll('h2, #record-fields > dt')].filter(
    (h) =>
      !h.closest(
        '#workspace-block, .print-only, [hidden], dialog, details:not([open]) > :not(summary), .margin-left, .margin-right',
      ),
  );
}

/** A section's key: its name in small letters and hyphens ("Main claims" → "main-claims"), the same on every visit to the page. */
export function sectionKey(text) {
  return (
    String(text ?? '')
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'section'
  );
}

/**
 * Gives each heading its section key and an id it can be linked by ("s-<key>"), keeping any id it already has. Two sections with the same
 * name get "-2", "-3" … in page order.
 */
function ensureIds(headings) {
  const used = new Set();
  for (const h of headings) {
    let key = sectionKey(h.textContent);
    for (let n = 2; used.has(key); n += 1) key = `${sectionKey(h.textContent)}-${n}`;
    used.add(key);
    h.dataset.sectionKey = key;
    if (!h.id) {
      let id = `s-${key}`;
      while (h.ownerDocument.getElementById(id)) id = `${id}-x`;
      h.id = id;
    }
  }
}

/** The page's own content (not the margins) in the view, or null. */
export const pageRoot = (doc) => doc.querySelector('#view > :not(.margin-left):not(.margin-right)');

/** The sections a note can be written on: [{ key, label, element }], in page order. */
export function pageSections(doc) {
  const root = pageRoot(doc);
  if (!root) return [];
  const headings = outlineHeadings(root);
  ensureIds(headings);
  return headings.map((h) => ({ key: h.dataset.sectionKey, label: h.textContent.trim(), element: h }));
}

/** The outline as a <nav>, or null when the page has fewer than three sections. */
export function buildOutline(doc, t, view) {
  const headings = outlineHeadings(view);
  if (headings.length < MIN_SECTIONS) return null;
  ensureIds(headings);
  const nav = el(doc, 'nav', { class: 'page-outline', 'aria-labelledby': 'outline-heading' });
  nav.append(
    el(doc, 'p', { id: 'outline-heading', class: 'margin-title', text: t('outline_title') }),
    el(
      doc,
      'ul',
      {},
      headings.map((h) => el(doc, 'li', {}, el(doc, 'a', { href: `#${h.id}`, 'data-section': h.id }, h.textContent))),
    ),
  );
  // Following a link moves to the section without reloading the page (a changed address would redraw it).
  nav.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[data-section]');
    if (!link) return;
    const target = doc.getElementById(link.dataset.section);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ block: 'start' });
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    // The chosen section stays marked while it is on screen, even when it is too near the end of the page to reach the top.
    nav.dataset.chosen = link.dataset.section;
    mark(nav, link.dataset.section);
  });
  return nav;
}

function mark(nav, id) {
  for (const a of nav.querySelectorAll('a[data-section]')) {
    if (a.dataset.section === id) a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  }
}

/**
 * Marks the section being read: a section chosen in the outline while it is on screen (it may be too near the end of the page to reach the
 * top), otherwise the last heading that has passed the top quarter of the window.
 */
export function markCurrent(nav, doc, win = globalThis) {
  if (!nav) return;
  const chosen = nav.dataset.chosen && doc.getElementById(nav.dataset.chosen);
  if (chosen) {
    const { top, bottom } = chosen.getBoundingClientRect();
    if (bottom > 0 && top < win.innerHeight) return mark(nav, nav.dataset.chosen);
    delete nav.dataset.chosen;
  }
  const links = [...nav.querySelectorAll('a[data-section]')];
  let id = links[0]?.dataset.section;
  for (const a of links) {
    const h = doc.getElementById(a.dataset.section);
    if (h && h.getBoundingClientRect().top <= win.innerHeight / 4) id = a.dataset.section;
  }
  mark(nav, id);
}
