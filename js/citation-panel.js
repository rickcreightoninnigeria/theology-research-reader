// The citation panel of "Read the draft" (D124): pressing a citation's number shows what Citations holds for it without leaving the
// text. On a wide window with a mouse (the desktop layout) it is a panel beside the text, which stays open while the reader reads on and
// follows each number pressed; elsewhere it is a popup over the text. The citation's own block is moved into the panel while it is shown
// and put back afterwards, so that marks and notes made there are the same ones Citations shows. A footnote with no citation shows its
// text. Previous and Next step through the numbers in the order of the text, or, opened from "To fix" (D141), through only the
// citations listed there.

import { el } from './ui.js';

const WIDE = '(min-width: 60rem) and (hover: hover)';

/** The number an entry is known by ("Footnote 40" → "40"), or null. */
const numberOf = (entry) => /(\d+)\s*$/.exec(entry.label ?? '')?.[1] ?? null;

/**
 * `order`: the numbers in the text, [{ id, kind: 'cite' | 'plain', button, label, text }]; `blockFor(id)`: the citation's block in
 * Citations; `goTo(id, button)`: what "Go to all Citations" does. Returns { element, open(id, { within }), close({ focus }), isOpen() };
 * `within` is another list of entries (like `order`) for Previous and Next to step through instead.
 */
export function citationPanel(ctx, { order, blockFor, goTo }) {
  const { doc, t } = ctx;
  const title = el(doc, 'h2', { id: 'cite-panel-title', tabindex: '-1' });
  const body = el(doc, 'div', { class: 'cite-panel-body' });
  const button = (text, cls) => el(doc, 'button', { type: 'button', class: cls, text });
  const prev = button(t('wr_panel_prev'), 'cite-panel-prev');
  const next = button(t('wr_panel_next'), 'cite-panel-next');
  const closeTop = button(t('wr_panel_close'), 'cite-panel-close');
  const closeFoot = button(t('wr_panel_close'), 'cite-panel-close');
  const all = button(t('wr_panel_all'), 'cite-panel-all');
  // A footnote's number can be typed to go straight to it (D143).
  const jump = el(doc, 'input', {
    type: 'text',
    id: 'cite-panel-jump',
    class: 'cite-panel-jump',
    inputmode: 'numeric',
    size: '4',
    autocomplete: 'off',
  });
  const jumpGo = el(doc, 'button', { type: 'submit', class: 'cite-panel-go', text: t('wr_panel_go') });
  const jumpForm = el(
    doc,
    'form',
    { class: 'cite-panel-jump-form' },
    el(doc, 'label', { for: 'cite-panel-jump', text: t('wr_panel_jump') }),
    ' ',
    jump,
    ' ',
    jumpGo,
  );
  const dialog = el(
    doc,
    'dialog',
    { id: 'cite-panel', class: 'cite-panel', 'aria-labelledby': 'cite-panel-title' },
    el(
      doc,
      'div',
      { class: 'cite-panel-bar' },
      title,
      el(doc, 'p', { class: 'cite-panel-nav' }, prev, ' ', next, ' ', closeTop),
      jumpForm,
    ),
    body,
    el(doc, 'p', { class: 'cite-panel-foot' }, all, ' ', closeFoot),
  );
  let current = null;
  let moved = null;
  // What Previous and Next step through: the numbers in the text, or the list the panel was opened from.
  let list = order;

  const putBack = () => {
    if (moved) moved.holder.replaceWith(moved.block);
    moved = null;
    body.replaceChildren();
  };
  const isOpen = () => dialog.open;
  const close = ({ focus = true } = {}) => {
    if (!dialog.open) return;
    putBack();
    dialog.close();
    doc.body.classList.remove('cite-panel-open');
    const was = current;
    current = null;
    if (focus) was?.button.focus({ preventScroll: true });
  };
  const fill = (entry) => {
    putBack();
    title.textContent = entry.label;
    if (entry.kind === 'cite') {
      const block = blockFor(entry.id);
      if (block) {
        // A mark of where the block belongs in Citations, so that it goes back exactly there.
        const holder = doc.createComment('');
        block.replaceWith(holder);
        moved = { block, holder };
        body.append(block);
      }
    } else body.append(el(doc, 'p', { class: 'cite-panel-note', text: entry.text }));
    all.hidden = entry.kind !== 'cite';
    jump.value = numberOf(entry) ?? '';
    jump.removeAttribute('aria-invalid');
    const at = list.indexOf(entry);
    prev.disabled = at <= 0;
    next.disabled = at < 0 || at >= list.length - 1;
  };
  const open = (id, { within = null } = {}) => {
    if (within) list = within;
    else if (!dialog.open) list = order;
    const entry = list.find((o) => o.id === id);
    if (!entry) return;
    current = entry;
    fill(entry);
    const wide = doc.defaultView?.matchMedia?.(WIDE).matches ?? false;
    if (!dialog.open) {
      if (wide) {
        dialog.show();
        doc.body.classList.add('cite-panel-open');
      } else dialog.showModal();
    }
    body.scrollTop = 0;
    dialog.scrollTop = 0;
    // The number pressed stays in sight beside the panel; the panel's title takes the focus.
    if (wide) entry.button.scrollIntoView({ block: 'center' });
    title.focus({ preventScroll: true });
  };
  const step = (by) => {
    const at = list.indexOf(current);
    const to = list[at + by];
    if (to) open(to.id);
  };
  jumpForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const wanted = jump.value.trim();
    const match = (o) => wanted !== '' && numberOf(o) === wanted;
    // Within the list it was opened from where the number is there; otherwise among all the numbers in the text.
    const target = list.find(match) ?? order.find(match);
    if (!target) {
      jump.setAttribute('aria-invalid', 'true');
      return;
    }
    if (!list.includes(target)) list = order;
    open(target.id);
  });
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  closeTop.addEventListener('click', () => close());
  closeFoot.addEventListener('click', () => close());
  all.addEventListener('click', () => {
    const was = current;
    close({ focus: false });
    if (was) goTo(was.id, was.button);
  });
  // Esc closes it (the popup's own "cancel" too, so that the block goes back), and so does a click outside the popup.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog && !doc.body.classList.contains('cite-panel-open')) close();
  });
  return { element: dialog, open, close, isOpen };
}
