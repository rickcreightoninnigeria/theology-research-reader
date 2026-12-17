// The owner's collections (D91 stage 6): which one this is, and a link to the home page of each of the others. Only on the owner's own
// computer, where the local server lists them; elsewhere the page says there are none and the menu does not offer it.

import { lensHref } from './my-library.js';
import { el } from './ui.js';

export function renderCollections(ctx) {
  const { doc, t, lenses } = ctx;
  const main = el(doc, 'section');
  main.append(el(doc, 'h1', { id: 'page-heading', text: t('coll_title') }));
  const others = (lenses?.open ?? [])
    .map((l) => ({ ...l, href: lensHref(lenses, l.id, '/', { href: ctx.href }) }))
    .filter((l) => l.href !== null);
  if (lenses?.current) main.append(el(doc, 'p', { text: t('coll_current', { name: lenses.current.title }) }));
  if (others.length === 0) {
    main.append(el(doc, 'p', { class: 'hint', text: t('coll_none') }));
    return main;
  }
  main.append(
    el(
      doc,
      'ul',
      { class: 'collections' },
      others.map((l) =>
        el(doc, 'li', {}, el(doc, 'a', { href: l.href, class: 'lens-link' }, t('coll_open', { name: l.title }))),
      ),
    ),
  );
  // The browser keeps each collection apart by its address; the desktop app has its own way back.
  const browser = others.some((l) => l.port !== null);
  main.append(el(doc, 'p', { class: 'hint', text: t(browser ? 'coll_note_browser' : 'coll_note_desktop') }));
  return main;
}
