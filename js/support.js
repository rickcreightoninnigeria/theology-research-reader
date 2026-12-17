// Passage checking in "My writing" (D98, stage 2): for one citation, shows exactly what would be sent to Claude, sends it only on a
// second press, and shows the answer as an AI opinion. The owner's own mark is never touched. Everything is put on the page as text.

import { dateLocale } from './i18n.js';
import { el } from './ui.js';
import { post } from './writing.js';

const MODEL_NAMES = { sonnet: 'Sonnet', opus: 'Opus' };
const PROBLEMS = {
  401: 'wr_find_sign_in',
  409: 'claude_busy',
  429: 'wr_find_limit',
  501: 'wr_find_missing',
  504: 'wr_find_slow',
};

function opinionBlock(ctx, data, opinion) {
  const { doc, t } = ctx;
  const date = new Intl.DateTimeFormat(dateLocale(ctx.uiLanguage), { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(opinion.on),
  );
  const remove = el(doc, 'button', { type: 'button', class: 'link delete-opinion', text: t('sup_delete') });
  const box = el(
    doc,
    'div',
    { class: 'opinion' },
    el(doc, 'p', { class: 'ai-label', text: t('sup_label') }),
    el(doc, 'p', {}, el(doc, 'strong', { text: t(`sup_${opinion.verdict}`) })),
    el(doc, 'p', { class: 'reason', text: opinion.reason }),
    opinion.evidence.length > 0
      ? el(
          doc,
          'ul',
          {},
          opinion.evidence.map((e) =>
            el(doc, 'li', {}, el(doc, 'q', { text: e.text }), ` — ${t(e.found ? 'sup_found' : 'sup_not_found')}`),
          ),
        )
      : null,
    opinion.earlier ? el(doc, 'p', { class: 'warning', text: t('sup_earlier') }) : null,
    el(
      doc,
      'p',
      { class: 'meta' },
      `${t('sup_by', { model: MODEL_NAMES[opinion.model] ?? opinion.model, date })} `,
      remove,
    ),
  );
  remove.addEventListener('click', async () => {
    if (!doc.defaultView.confirm(t('sup_confirm_delete'))) return;
    try {
      if ((await post(ctx, { id: data.id, action: 'support-delete', opinion: opinion.id })).ok) box.remove();
    } catch {
      // the opinion stays on the page
    }
  });
  return box;
}

/** The nodes for one citation: the button (where Claude can be asked and there is an extract) and the opinions already given. */
export function supportBlock(ctx, data, note) {
  const { doc, t } = ctx;
  const list = el(
    doc,
    'div',
    { class: 'opinions' },
    (note.opinions ?? []).map((o) => opinionBlock(ctx, data, o)),
  );
  if (!ctx.writing.claude || !note.askable) return [list];
  const status = el(doc, 'p', { class: 'hint', role: 'status' });
  const panel = el(doc, 'div', { class: 'support-preview' });
  const button = el(doc, 'button', { type: 'button', class: 'ask-support', text: t('sup_button') });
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
      const response = await post(ctx, { id: data.id, note: note.id, ...request });
      if (response.ok) return await response.json();
      // Both "busy" and "the text has changed" are conflicts; the words say which.
      const changed = (await response.text()) === 'changed';
      say('hint', t(changed ? 'sup_changed' : (PROBLEMS[response.status] ?? 'wr_find_failed')));
    } catch {
      say('hint', t('wr_find_failed'));
    }
    return null;
  };
  button.addEventListener('click', async () => {
    button.disabled = true;
    const preview = await ask({ action: 'support-preview' }, t('sup_preparing'));
    if (!preview) return close();
    say('hint', '');
    const modelId = `support-model-${note.id}`;
    const model = el(
      doc,
      'select',
      { id: modelId },
      Object.entries(MODEL_NAMES).map(([value, text]) => el(doc, 'option', { value, text })),
    );
    const send = el(doc, 'button', { type: 'button', class: 'support-send', text: t('sup_send') });
    const cancel = el(doc, 'button', { type: 'button', class: 'support-cancel', text: t('sup_cancel') });
    cancel.addEventListener('click', () => {
      say('hint', '');
      close();
      button.focus();
    });
    send.addEventListener('click', async () => {
      send.disabled = cancel.disabled = model.disabled = true;
      const result = await ask({ action: 'support', digest: preview.digest, model: model.value }, t('sup_working'));
      if (!result) return close();
      say('hint', '');
      close();
      list.prepend(opinionBlock(ctx, data, result.opinion));
    });
    panel.replaceChildren(
      el(doc, 'p', { text: t('sup_intro') }),
      el(doc, 'pre', { class: 'sent', tabindex: '0', 'aria-label': t('sup_sent'), text: preview.text }),
      el(doc, 'p', {}, el(doc, 'label', { for: modelId, text: t('sup_model') }), ' ', model),
      el(doc, 'p', {}, send, ' ', cancel),
    );
    send.focus();
  });
  return [el(doc, 'div', { class: 'support' }, el(doc, 'p', {}, button), panel, status), list];
}
