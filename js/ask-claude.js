// "Ask Claude" (D98), on the owner's own computer only: choose or write an instruction, see the whole text that would be sent, send
// it, and keep the reply. The text shown is the text sent. A reply is always labelled as AI-written; about a record it becomes a
// note, about a draft it is kept beside the draft on this computer.

import { dateLocale } from './i18n.js';
import { buildPrompt, describeTarget, PURPOSES } from './ask-ai.js';
import { el } from './ui.js';
import { addNote } from './workspace.js';
import { itemsOf, post, stateOf, summaryWords } from './writing.js';

export const DRAFT_PURPOSES = ['summary', 'weak', 'clarity', 'claims', 'remaining'];

const PROBLEMS = {
  401: 'wr_find_sign_in',
  409: 'claude_busy',
  413: 'claude_too_long',
  429: 'wr_find_limit',
  501: 'wr_find_missing',
  504: 'wr_find_slow',
};

/** A checked draft as plain text: headings, paragraphs with footnote numbers in square brackets, then the footnotes. */
export function draftText(data) {
  const body = data.paragraphs.map((p) => {
    let text = '';
    let from = 0;
    for (const m of p.markers.filter((x) => x.number !== null)) {
      text += `${p.text.slice(from, m.at)}[${m.number}]`;
      from = m.at;
    }
    text += p.text.slice(from);
    return p.isHeading ? `## ${text}` : p.quote ? `> ${text}` : text;
  });
  const notes = data.notes.filter((n) => n.number !== null && n.text).map((n) => `[${n.number}] ${n.text}`);
  return [...body, ...(notes.length > 0 ? ['## Footnotes', ...notes] : [])].filter((x) => x.trim()).join('\n\n');
}

/**
 * The citations the check and the owner have not settled (D143), as plain text for "Ask Claude about remaining citations": each with
 * the owner's sentence, the footnote, the quotation and what the check found. Empty when none is left.
 */
export function remainingText(t, data) {
  const out = [];
  for (const note of data.notes) {
    const items = itemsOf(t, data, note);
    const state = stateOf(items, data.verdicts ?? {});
    if (state !== 'look' && state !== 'fix') continue;
    const open = items.filter((i) => data.verdicts?.[i.key]?.verdict !== 'ok');
    const found =
      state === 'fix'
        ? [t('wr_mark_fix'), ...open.map((i) => data.verdicts?.[i.key]?.note).filter(Boolean)]
        : summaryWords(
            t,
            open.flatMap((i) => i.flags),
          );
    out.push(
      [
        `### ${note.label}`,
        note.paragraph ? `${t('claude_remaining_sentence')}: ${note.paragraph}` : null,
        note.text ? `${t('claude_remaining_note')}: ${note.text}` : null,
        ...open.filter((i) => i.check?.text).map((i) => `${t('claude_remaining_quote')}: “${i.check.text}”`),
        `${t('claude_remaining_found')}: ${found.join(' ')}`,
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
  return out.join('\n\n');
}

export function draftPrompt({ t, instruction, preamble, data, purpose = null }) {
  const remaining = purpose === 'remaining' ? remainingText(t, data) : '';
  return [
    preamble,
    instruction,
    remaining
      ? `## ${t('claude_remaining_heading')}\n\n${remaining}`
      : purpose === 'remaining'
        ? t('claude_remaining_none')
        : '',
    `${t('claude_draft_label')}: ${data.name}`,
    draftText(data),
  ]
    .filter((x) => x !== null && x.trim() !== '')
    .join('\n\n');
}

async function loadPrompts(ctx) {
  const fetchImpl = ctx.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const response = await fetchImpl(`${ctx.baseUrl}private/writing/_prompts.json`, { cache: 'no-store' });
  if (!response.ok) throw new Error('No prompts');
  return response.json();
}

/**
 * The form itself. `kind` is "record" or "draft"; `compose({ instruction, preamble })` gives the text to send; `request` is what
 * goes with it; `answered(reply, asked)` keeps and shows the answer.
 */
function askForm(ctx, { kind, purposes, compose, preambleText, request, answered }) {
  const { doc, t } = ctx;
  const builtIn = (p) => ({
    name: t(kind === 'record' ? `ask_purpose_${p}` : `claude_draft_${p}`),
    text: t(kind === 'record' ? `ask_purpose_${p}_prompt` : `claude_draft_${p}_prompt`),
  });
  let own = [];
  let system = null;

  const select = el(doc, 'select', { id: 'claude-purpose' });
  const instruction = el(doc, 'textarea', { id: 'claude-instruction', rows: '4' });
  const preamble = el(doc, 'input', { type: 'checkbox', id: 'claude-preamble' });
  preamble.checked = true;
  const name = el(doc, 'input', { type: 'text', id: 'claude-name', maxlength: '80' });
  const saveNew = el(doc, 'button', { type: 'button', id: 'claude-save-new', text: t('claude_save_new') });
  const change = el(doc, 'button', { type: 'button', id: 'claude-save', text: t('claude_save') });
  const remove = el(doc, 'button', { type: 'button', id: 'claude-delete', text: t('claude_delete_prompt') });
  const promptStatus = el(doc, 'span', { class: 'hint', role: 'status' });
  const sent = el(doc, 'pre', { class: 'sent', id: 'claude-sent', tabindex: '0', 'aria-label': t('wr_find_sent') });
  const send = el(doc, 'button', { type: 'button', id: 'claude-send', text: t('wr_find_send'), disabled: true });
  const status = el(doc, 'p', { class: 'hint', id: 'claude-status', role: 'status' });

  const chosen = () => own.find((p) => `own:${p.id}` === select.value) ?? null;
  const asked = () => chosen()?.name ?? builtIn(select.value).name;
  const text = () =>
    compose({
      instruction: instruction.value.trim(),
      preamble: preamble.checked ? preambleText : null,
      purpose: chosen() ? null : select.value,
    });
  const preview = () => {
    // Nothing can be sent until everything that goes with it is shown.
    sent.textContent = system === null ? '' : `${system}\n\n${text()}`;
    send.disabled = system === null || instruction.value.trim() === '';
  };
  const pick = () => {
    const mine = chosen();
    instruction.value = mine?.text ?? builtIn(select.value).text;
    name.value = mine?.name ?? '';
    change.hidden = remove.hidden = mine === null;
    preview();
  };
  const fill = (value) => {
    const option = (v, label) => el(doc, 'option', { value: v, text: label });
    select.replaceChildren(
      ...purposes.map((p) => option(p, builtIn(p).name)),
      ...(own.length > 0
        ? [
            el(
              doc,
              'optgroup',
              { label: t('claude_own') },
              own.map((p) => option(`own:${p.id}`, p.name)),
            ),
          ]
        : []),
    );
    select.value = value;
    pick();
  };
  const refresh = async (value = purposes[0]) => {
    const reply = await loadPrompts(ctx);
    system = reply.system;
    own = reply.prompts.filter((p) => p.for === kind);
    fill(value);
  };
  const keepPrompt = async (body, value) => {
    promptStatus.textContent = '';
    try {
      const response = await post(ctx, body);
      if (!response.ok) throw new Error('refused');
      const { id } = await response.json();
      await refresh(value(id));
      promptStatus.textContent = ` ${t('wr_saved')}`;
    } catch {
      promptStatus.textContent = ` ${t('wr_failed')}`;
    }
  };
  const prompt = (id) => ({ id, for: kind, name: name.value.trim(), text: instruction.value.trim() });
  saveNew.addEventListener('click', () => {
    if (!name.value.trim()) {
      promptStatus.textContent = ` ${t('claude_needs_name')}`;
      return name.focus();
    }
    keepPrompt({ action: 'prompt-save', prompt: prompt(undefined) }, (id) => `own:${id}`);
  });
  change.addEventListener('click', () =>
    keepPrompt({ action: 'prompt-save', prompt: prompt(chosen().id) }, (id) => `own:${id}`),
  );
  remove.addEventListener('click', () => {
    if (ctx.confirm && !ctx.confirm(t('claude_confirm_delete_prompt'))) return;
    keepPrompt({ action: 'prompt-delete', promptId: chosen().id }, () => purposes[0]);
  });
  select.addEventListener('change', pick);
  preamble.addEventListener('change', preview);
  instruction.addEventListener('input', preview);
  send.addEventListener('click', async () => {
    send.disabled = true;
    status.className = 'working';
    status.textContent = t('wr_find_working');
    const question = { name: asked(), instruction: instruction.value.trim() };
    let problem = 'wr_find_failed';
    try {
      const response = await post(ctx, { ...request, ...question, action: 'ask', text: text() });
      if (response.ok) {
        const { reply } = await response.json();
        await answered(reply, question);
        status.className = 'hint';
        status.textContent = t('claude_saved');
        send.disabled = false;
        return;
      }
      problem = PROBLEMS[response.status] ?? problem;
    } catch {
      // said below
    }
    status.className = 'hint';
    status.textContent = t(problem);
    send.disabled = false;
  });
  change.hidden = remove.hidden = true;
  refresh().catch(() => (status.textContent = t('wr_failed')));

  const labelled = (label, node) => [el(doc, 'label', { for: node.id, text: t(label) }), node];
  return el(
    doc,
    'div',
    { class: 'claude-form' },
    ...labelled('claude_purpose', select),
    ...labelled('claude_instruction', instruction),
    el(
      doc,
      'p',
      {},
      preamble,
      ' ',
      el(doc, 'label', { for: 'claude-preamble', class: 'inline', text: t('ask_preamble_label') }),
    ),
    el(
      doc,
      'details',
      { class: 'claude-prompts' },
      el(doc, 'summary', { text: t('claude_keep') }),
      ...labelled('claude_name', name),
      el(doc, 'p', {}, saveNew, ' ', change, ' ', remove, promptStatus),
    ),
    el(doc, 'p', { class: 'hint', text: t(`claude_intro_${kind}`) }),
    sent,
    el(doc, 'p', {}, send),
    status,
  );
}

const replyText = (doc, text) => el(doc, 'div', { class: 'claude-reply', text });

/** The block on a record or publication page, or null where Claude cannot be asked. */
export function askClaudeBlock(ctx, { id }) {
  const { doc, t } = ctx;
  if (!ctx.writing?.claude || !ctx.idb) return null;
  const target = describeTarget(ctx, id);
  if (target === null) return null;
  const box = el(
    doc,
    'details',
    { class: 'ask-ai', id: 'ask-claude' },
    el(doc, 'summary', { text: t('claude_button') }),
  );
  const answer = el(doc, 'div', { id: 'claude-answer' });
  let built = false;
  // Nothing is asked of the server until the block is opened.
  box.addEventListener('toggle', () => {
    if (!box.open || built) return;
    built = true;
    box.append(
      askForm(ctx, {
        kind: 'record',
        purposes: PURPOSES,
        preambleText: t('ask_preamble'),
        compose: ({ instruction, preamble }) => buildPrompt({ t, purpose: null, instruction, target, preamble }),
        request: {},
        answered: async (reply, question) => {
          answer.replaceChildren(el(doc, 'p', { class: 'ai-label', text: t('claude_label') }), replyText(doc, reply));
          await addNote({ idb: ctx.idb, target: id, text: reply, ai: { by: 'Claude', asked: question.instruction } });
          doc.getElementById('workspace-block')?.dispatchEvent(new doc.defaultView.CustomEvent('notes-changed'));
        },
      }),
      answer,
    );
  });
  return box;
}

/** What goes in a draft's "Ask Claude" view: the form, where Claude can be asked, and the replies kept so far. */
export function draftClaude(ctx, data) {
  const { doc, t } = ctx;
  const list = el(doc, 'div', { id: 'claude-replies' });
  const day = (iso) =>
    new Intl.DateTimeFormat(dateLocale(ctx.uiLanguage), { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(iso),
    );
  const entry = (r) => {
    const remove = el(doc, 'button', { type: 'button', class: 'reply-delete', text: t('ws_delete') });
    const article = el(
      doc,
      'article',
      { class: 'note' },
      el(doc, 'h3', { text: [r.name, day(r.on)].filter(Boolean).join(' · ') }),
      el(doc, 'p', { class: 'ai-label', text: t('claude_label') }),
      r.earlier ? el(doc, 'p', { class: 'warning', role: 'note', text: t('claude_earlier') }) : null,
      el(doc, 'details', {}, el(doc, 'summary', { text: t('claude_asked') }), el(doc, 'p', { text: r.instruction })),
      replyText(doc, r.reply),
      el(doc, 'p', {}, remove),
    );
    remove.addEventListener('click', async () => {
      if (ctx.confirm && !ctx.confirm(t('claude_confirm_delete_reply'))) return;
      const response = await post(ctx, { id: data.id, action: 'reply-delete', reply: r.id }).catch(() => null);
      if (response?.ok) article.remove();
    });
    return article;
  };
  const draw = (replies) => list.replaceChildren(...replies.map(entry));
  draw(data.replies ?? []);
  const form = ctx.writing.claude
    ? askForm(ctx, {
        kind: 'draft',
        purposes: DRAFT_PURPOSES,
        preambleText: t('claude_draft_preamble'),
        compose: (parts) => draftPrompt({ t, data, ...parts }),
        request: { id: data.id },
        answered: async () => {
          const fetchImpl = ctx.fetchImpl ?? globalThis.fetch.bind(globalThis);
          const response = await fetchImpl(`${ctx.baseUrl}private/writing/${data.id}.json`, { cache: 'no-store' });
          draw((await response.json()).replies);
          list.querySelector('article')?.scrollIntoView({ block: 'nearest' });
        },
      })
    : null;
  return [form, list].filter(Boolean);
}
