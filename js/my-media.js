// The owner's audio and video summaries of a work (D152): files made with AI, kept on the owner's computer and listed in a private file
// that only the local server provides (dist/private/my-media.json, see build/media-links.js). They are played from the local server; on
// a public site, or another computer, there is no such file and nothing is shown. Each is labelled as AI-made and unchecked.

import { isLocalHost } from './my-library.js';
import { aiBadge, el, linkTo } from './ui.js';

const ID = /^[0-9a-f]{16}$/;
const KINDS = ['audio_overview', 'debate', 'video_overview', 'audio', 'video'];
export const POSITIONS_KEY = 'trr_media_positions';

/** Reads the private list, or null when there is none (the normal case) or it is not valid. Items that fail the checks are dropped. */
export async function loadMyMedia({
  fetchImpl = globalThis.fetch?.bind(globalThis),
  baseUrl = './',
  hostname = globalThis.location?.hostname,
} = {}) {
  if (!isLocalHost(hostname)) return null;
  try {
    const response = await fetchImpl(`${baseUrl}private/my-media.json`, { cache: 'no-store' });
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return null;
    const map = await response.json();
    if (map?.format !== 1 || !Array.isArray(map.items)) return null;
    const items = map.items.filter(
      (i) =>
        ID.test(i?.id ?? '') &&
        ['audio', 'video'].includes(i.media) &&
        typeof i.source === 'string' &&
        typeof i.title === 'string' &&
        KINDS.includes(i.kind),
    );
    return items.length === 0 ? null : { format: 1, items };
  } catch {
    return null;
  }
}

/** The summaries of a work (`record` undefined), or of one of its records (a chapter). */
export function mediaOf(map, source, record = undefined) {
  return (map?.items ?? []).filter((i) => i.source === source && (record === undefined || i.record === record));
}

/** Where the reader stopped in a summary, in seconds, or null. */
export function savedPosition(id, storage = globalThis.localStorage) {
  try {
    const at = JSON.parse(storage?.getItem(POSITIONS_KEY) ?? '{}')[id];
    return Number.isFinite(at) && at > 0 ? at : null;
  } catch {
    return null;
  }
}

/** Keeps where the reader stopped (null forgets it: the summary was heard to the end). */
export function savePosition(id, seconds, storage = globalThis.localStorage) {
  try {
    const all = JSON.parse(storage?.getItem(POSITIONS_KEY) ?? '{}');
    if (seconds === null) delete all[id];
    else all[id] = Math.round(seconds);
    storage?.setItem(POSITIONS_KEY, JSON.stringify(all));
  } catch {
    // Private browsing or a full store: the place is not kept.
  }
}

/** Seconds as 4:05 or 1:02:05. */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** One summary: its kind, title and a button that opens the player below it (and closes it again). */
function mediaItem(ctx, item, storage) {
  const { doc, t } = ctx;
  const playerId = `media-player-${item.id}`;
  const kind = t(`media_kind_${item.kind}`) + (item.short ? ` · ${t('media_short')}` : '');
  const button = el(doc, 'button', {
    type: 'button',
    class: 'media-play',
    'aria-expanded': 'false',
    'aria-controls': playerId,
  });
  const label = () => {
    const at = savedPosition(item.id, storage);
    button.textContent = at === null ? t('media_play') : t('media_resume', { at: clock(at) });
  };
  label();
  const row = el(
    doc,
    'li',
    { class: 'media-item', 'data-media': item.media },
    el(doc, 'span', { class: 'media-kind', text: kind }),
    ' ',
    el(doc, 'span', { class: 'media-title', text: item.title }),
    ' ',
    button,
  );
  let player = null;
  let kept = 0;
  const keep = () => {
    if (player === null) return;
    if (player.ended) savePosition(item.id, null, storage);
    else if (player.currentTime > 5) savePosition(item.id, player.currentTime, storage);
  };
  button.addEventListener('click', () => {
    if (player !== null) {
      keep();
      player.pause();
      player.remove();
      player = null;
      button.setAttribute('aria-expanded', 'false');
      label();
      return;
    }
    player = el(doc, item.media, {
      id: playerId,
      class: 'media-player',
      controls: true,
      preload: 'metadata',
      'aria-label': item.title,
      src: `${ctx.baseUrl ?? './'}private/media/${item.id}`,
    });
    const at = savedPosition(item.id, storage);
    player.addEventListener('loadedmetadata', () => {
      if (at !== null && (!Number.isFinite(player.duration) || at < player.duration - 10)) player.currentTime = at;
    });
    player.addEventListener('timeupdate', () => {
      if (Math.abs(player.currentTime - kept) >= 5) {
        kept = player.currentTime;
        keep();
      }
    });
    player.addEventListener('pause', keep);
    player.addEventListener('ended', keep);
    // One summary at a time.
    player.addEventListener('play', () => {
      for (const other of doc.querySelectorAll('.media-player')) if (other !== player) other.pause();
    });
    row.append(player);
    button.setAttribute('aria-expanded', 'true');
    button.textContent = t('media_close');
    player.play?.()?.catch?.(() => {});
  });
  return row;
}

/**
 * "Listen and watch": the owner's summaries of a work (on its own page, grouped by the part each is about, `record` undefined) or of
 * one of its chapters (`record` its key). Null when there are none or no private list (any other computer, a public site).
 */
export function mediaBlock(ctx, source, record = undefined, storage = globalThis.localStorage) {
  const { doc, t } = ctx;
  const items = mediaOf(ctx.myMedia, source, record);
  if (items.length === 0) return null;
  const box = el(doc, 'section', { id: 'my-media', class: 'my-media', 'aria-labelledby': 'my-media-heading' });
  box.append(
    el(doc, 'h2', { id: 'my-media-heading', text: t('media_title') }),
    el(doc, 'p', { class: 'hint' }, aiBadge(doc, t), ' ', t('media_note')),
  );
  const list = (group) => el(doc, 'ul', { class: 'media-list' }, ...group.map((i) => mediaItem(ctx, i, storage)));
  if (record !== undefined) {
    box.append(list(items));
    return box;
  }
  // On the work's page: one group for each part, headed by the part's own page where there is one.
  const groups = new Map();
  for (const i of items) {
    const key = i.record ?? (i.number === null ? '' : `#${i.code}`);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  // Summaries of the whole work first, then the parts in the order listed.
  const ordered = [...groups].sort(([a], [b]) => Number(a !== '') - Number(b !== ''));
  for (const [key, group] of ordered) {
    const heading =
      key === ''
        ? t('media_whole_work')
        : key.startsWith('#')
          ? key.slice(1)
          : ctx.data?.records?.has?.(key)
            ? linkTo(doc, ctx, key)
            : key;
    box.append(el(doc, 'h3', { class: 'media-part' }, heading), list(group));
  }
  return box;
}
