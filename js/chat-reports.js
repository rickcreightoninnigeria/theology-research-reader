// Claude chat reports on a draft's page (D122): the box that imports a report, makes the prompt for a new chat and lists what each
// report brought; and, beside each citation, what a chat found. Everything here is AI-written and unchecked, and is labelled so; it
// never changes the owner's marks. Text from a report is shown as text only.

import { el } from './ui.js';

const RESULT = {
  found: 'wr_chat_found',
  found_with_differences: 'wr_chat_differs',
  not_found: 'wr_chat_not_found',
  not_checked: 'wr_chat_not_checked',
};
const SUPPORT = { supports: 'wr_chat_supports', partly: 'wr_chat_partly', does_not: 'wr_chat_does_not' };
const PROBLEMS = {
  'no-yaml': 'wr_chat_bad_yaml',
  yaml: 'wr_chat_bad_yaml',
  version: 'wr_chat_bad_version',
  empty: 'wr_chat_bad_empty',
  type: 'wr_chat_bad_type',
};

/** True when a chat reported finding one of this note's citations (for the "to look at" list). */
export function chatFound(data, note) {
  const found = (entries) => (entries ?? []).some((e) => e.result === 'found' || e.result === 'found_with_differences');
  return found(data.chat?.notes?.[note.id]) || (note.checks ?? []).some((c) => found(data.chat?.checks?.[c.key]));
}

/** What chats said about one citation, each under its "From a Claude chat (AI)" label. `withQuote` shows the words it is about. */
export function chatFindings(ctx, entries, { withQuote = false } = {}) {
  const { doc, t } = ctx;
  if (!entries || entries.length === 0) return null;
  return el(
    doc,
    'div',
    { class: 'chat-findings' },
    entries.map((e) => {
      const where = e.foundPage
        ? t(e.pages === 'epub' ? 'wr_chat_page_epub' : e.pages === 'pdf' ? 'wr_chat_page_pdf' : 'wr_chat_page', {
            page: e.foundPage,
          })
        : '';
      const lines = [
        [t(RESULT[e.result] ?? 'wr_chat_not_checked'), where, e.copy ? t('wr_chat_in', { copy: e.copy }) : '']
          .filter(Boolean)
          .join(' '),
        e.differences ? t('wr_chat_differences', { text: e.differences }) : '',
        SUPPORT[e.support] ? t(SUPPORT[e.support]) : '',
        e.note,
      ].filter(Boolean);
      return el(
        doc,
        'div',
        { class: 'chat-finding' },
        el(doc, 'p', {
          class: 'chat-label',
          text: e.label ? t('wr_chat_label', { where: e.label }) : t('wr_chat_label_plain'),
        }),
        withQuote
          ? el(doc, 'p', { class: 'chat-about' }, t('wr_chat_about'), ' ', el(doc, 'q', { text: e.quote }))
          : null,
        lines.map((l) => el(doc, 'p', { text: l })),
        e.sourceWords
          ? el(
              doc,
              'p',
              { class: 'chat-source' },
              t('wr_chat_source_words'),
              ' ',
              el(doc, 'q', { text: e.sourceWords }),
            )
          : null,
      );
    }),
  );
}

const folded = (doc, summary, items) =>
  items.length === 0 ? null : el(doc, 'details', {}, el(doc, 'summary', { text: summary }), el(doc, 'ul', {}, items));

/**
 * The "Chat reports" view: Import a chat report… (the computer's file window), Prompt for a new chat… (shown to copy), and each
 * report kept, with its counts, its corrections, what it left unresolved and what did not match, and a Remove button.
 */
export function chatPanel(ctx, data, { post, reload, failed = (c) => c.t('wr_failed') }) {
  const { doc, t } = ctx;
  const reports = data.chat?.reports ?? [];
  const status = el(doc, 'p', { class: 'hint', role: 'status', id: 'chat-status' });
  const promptBox = el(doc, 'div', { id: 'chat-prompt', hidden: true });
  const say = (cls, text) => {
    status.className = cls;
    status.textContent = text;
  };
  const importButton = el(doc, 'button', { type: 'button', id: 'chat-import', text: t('wr_chat_import') });
  importButton.addEventListener('click', async () => {
    importButton.disabled = true;
    say('working', t('wr_chat_importing'));
    let problem = 'wr_failed';
    try {
      const response = await post(ctx, { id: data.id, action: 'chat-import' });
      if (response.ok) {
        const result = await response.json();
        importButton.disabled = false;
        say('hint', '');
        if (result.imported) await reload();
        return;
      }
      const reason = await response.text();
      problem =
        response.status === 409
          ? 'wr_choose_busy'
          : response.status === 501
            ? 'wr_choose_no_window'
            : (PROBLEMS[reason] ?? problem);
    } catch {
      // said below
    }
    importButton.disabled = false;
    say('hint', problem === 'wr_failed' ? failed(ctx) : t(problem));
  });
  const promptButton = el(doc, 'button', { type: 'button', id: 'chat-prompt-button', text: t('wr_chat_prompt') });
  promptButton.addEventListener('click', async () => {
    say('hint', '');
    try {
      const response = await post(ctx, { id: data.id, action: 'chat-prompt' });
      if (!response.ok) throw new Error('failed');
      const { prompt } = await response.json();
      const area = el(doc, 'textarea', {
        id: 'chat-prompt-text',
        rows: '14',
        readonly: true,
        'aria-label': t('wr_chat_prompt'),
      });
      area.value = String(prompt ?? '');
      const copy = el(doc, 'button', { type: 'button', id: 'chat-prompt-copy', text: t('wr_chat_copy') });
      const copied = el(doc, 'span', { class: 'hint', role: 'status' });
      copy.addEventListener('click', async () => {
        try {
          await doc.defaultView.navigator.clipboard.writeText(area.value);
          copied.textContent = ` ${t('wr_chat_copied')}`;
        } catch {
          area.select();
          copied.textContent = ` ${t('wr_chat_copy_by_hand')}`;
        }
      });
      promptBox.replaceChildren(
        el(doc, 'p', { class: 'hint', text: t('wr_chat_prompt_hint') }),
        area,
        el(doc, 'p', {}, copy, copied),
      );
      promptBox.hidden = false;
    } catch {
      say('hint', failed(ctx));
    }
  });

  const list = el(
    doc,
    'ul',
    { id: 'chat-report-list' },
    reports.map((r) => {
      const remove = el(doc, 'button', { type: 'button', class: 'chat-remove', text: t('wr_chat_remove') });
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        const ok = (await post(ctx, { id: data.id, action: 'chat-remove', name: r.name }).catch(() => null))?.ok;
        if (ok) await reload();
        else {
          remove.disabled = false;
          say('hint', failed(ctx));
        }
      });
      if (r.problem)
        return el(
          doc,
          'li',
          { class: 'chat-report' },
          el(doc, 'p', { class: 'chat-report-name', text: r.name }),
          el(doc, 'p', { class: 'warning', text: t(PROBLEMS[r.problem] ?? 'wr_chat_bad_yaml') }),
          el(doc, 'p', {}, remove),
        );
      return el(
        doc,
        'li',
        { class: 'chat-report' },
        el(doc, 'p', { class: 'chat-report-name', text: r.name }),
        el(doc, 'p', {
          class: 'hint',
          text: [r.label, r.model, r.draftFile ? t('wr_chat_from_draft', { file: r.draftFile }) : '']
            .filter(Boolean)
            .join(' · '),
        }),
        el(doc, 'p', {
          text: t('wr_chat_counts', { entries: r.entries, matched: r.matched, unmatched: r.unmatched.length }),
        }),
        folded(
          doc,
          t('wr_chat_unmatched', { n: r.unmatched.length }),
          r.unmatched.map((u) =>
            el(doc, 'li', {}, el(doc, 'q', { text: u.quote }), ` (${[u.work, u.page].filter(Boolean).join(', ')})`),
          ),
        ),
        folded(
          doc,
          t('wr_chat_corrections', { n: r.corrections.length }),
          r.corrections.map((c) =>
            el(
              doc,
              'li',
              {},
              `${c.change} (${t(c.made === 'yes' ? 'wr_chat_made' : 'wr_chat_suggested')}) `,
              c.quote ? el(doc, 'q', { text: c.quote }) : '',
            ),
          ),
        ),
        folded(
          doc,
          t('wr_chat_unresolved', { n: r.unresolved.length }),
          r.unresolved.map((u) => el(doc, 'li', {}, u.quote ? [el(doc, 'q', { text: u.quote }), ': '] : '', u.why)),
        ),
        el(doc, 'p', {}, remove),
      );
    }),
  );

  return el(
    doc,
    'div',
    { id: 'chat-reports', class: 'chat-reports' },
    el(doc, 'p', { class: 'hint', text: t('wr_chat_intro') }),
    el(doc, 'p', { class: 'chat-actions' }, importButton, ' ', promptButton),
    status,
    promptBox,
    reports.length === 0 ? el(doc, 'p', { class: 'hint', text: t('wr_chat_none') }) : list,
  );
}
