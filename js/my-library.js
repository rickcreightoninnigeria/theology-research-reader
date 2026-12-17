// Private library: "Open my copy" (the file, in the default program for its type) and "Show in Zotero" for the reader's own copies. The map comes from a private file that only
// the local server provides (dist/private/my-library.json, see build/library-links.js); on a public site there is no such file and the app
// shows nothing. Links are built only from identifiers that pass a strict check, so nothing from the file can inject anything into a link.

const ZOTERO_KEY = /^[A-Z0-9]{8}$/;

/** True on the reader's own machine. Only there is the private file looked for, so a public site never even asks for it. */
export const isLocalHost = (hostname) => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);

/** Reads the private map, or returns null when there is none (the normal case) or it is not valid. */
export async function loadMyLibrary({
  fetchImpl = globalThis.fetch?.bind(globalThis),
  baseUrl = './',
  hostname = globalThis.location?.hostname,
} = {}) {
  if (!isLocalHost(hostname)) return null;
  try {
    const response = await fetchImpl(`${baseUrl}private/my-library.json`, { cache: 'no-store' });
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return null;
    const map = await response.json();
    if ((map?.format !== 1 && map?.format !== 2) || typeof map.entries !== 'object' || map.entries === null)
      return null;
    return map;
  } catch {
    return null;
  }
}

/** The state of the reader's collections, from the local server, or null where there is none to ask. */
export async function loadCollectionStatus({
  fetchImpl = globalThis.fetch?.bind(globalThis),
  baseUrl = './',
  hostname = globalThis.location?.hostname,
} = {}) {
  if (!isLocalHost(hostname)) return null;
  try {
    const response = await fetchImpl(`${baseUrl}private/collections.json`, { cache: 'no-store' });
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return null;
    const status = await response.json();
    return Array.isArray(status?.collections) ? status : null;
  } catch {
    return null;
  }
}

const LENS_ID = /^[\w-]{1,60}$/;
const cleanLens = (l) =>
  l !== null && typeof l === 'object' && typeof l.id === 'string' && LENS_ID.test(l.id)
    ? {
        id: l.id,
        title: typeof l.title === 'string' && l.title.trim() ? l.title.trim().slice(0, 200) : l.id,
        port: Number.isInteger(l.port) && l.port > 0 && l.port < 65536 ? l.port : null,
      }
    : null;

/**
 * The owner's collections as this computer's server gives them (D91 stage 6): { current: { id, title } | null, open: [{ id, title, port }] }.
 * `port` is the local port of the browser version; null means the desktop app's window opens it. None on any other computer.
 */
export async function loadLenses({
  fetchImpl = globalThis.fetch?.bind(globalThis),
  baseUrl = './',
  hostname = globalThis.location?.hostname,
} = {}) {
  const none = { current: null, open: [] };
  if (!isLocalHost(hostname)) return none;
  try {
    const response = await fetchImpl(`${baseUrl}private/lenses.json`, { cache: 'no-store' });
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return none;
    const body = await response.json();
    const open = Array.isArray(body?.open) ? body.open.map(cleanLens).filter(Boolean) : [];
    return { current: cleanLens(body?.current), open };
  } catch {
    return none;
  }
}

/**
 * The address of a page (`path`, such as "/thinker/kant" or "/") in another of the owner's collections, or null when it cannot be opened
 * here. The browser version links to the collection's own port on this computer; the desktop app's window follows "/lens/<id>/…" itself.
 */
export function lensHref(lenses, id, path, { href, location = globalThis.location } = {}) {
  const lens = lenses?.open?.find((l) => l.id === id);
  if (!lens || !/^\/(?!\/)[\w.%/-]*$/.test(path)) return null;
  if (lens.port !== null) {
    if (!isLocalHost(location?.hostname)) return null;
    return `${location.protocol}//${location.hostname}:${lens.port}${path}`;
  }
  return href(`/lens/${id}${path}`);
}

/** The Zotero link for one source: [{ kind: 'zotero-item', url }], or none. */
export function linksFor(map, sourceId) {
  const entry = map?.entries?.[sourceId];
  if (entry === undefined || entry === null) return [];
  if (typeof entry.zotero?.item === 'string' && ZOTERO_KEY.test(entry.zotero.item)) {
    return [{ kind: 'zotero-item', url: `zotero://select/library/items/${entry.zotero.item}` }];
  }
  return [];
}

/** The format of the reader's own file for a source ('pdf', 'epub' and so on), or null when the server found none. */
export function openFormat(map, sourceId) {
  const format = map?.entries?.[sourceId]?.open?.format;
  return typeof format === 'string' && /^[a-z0-9]{1,6}$/.test(format) ? format : null;
}

/** The other formats the reader's own copy is kept in ('pdf', 'epub'), beside the one `openFormat` gives; [] when none. */
export function otherFormats(map, sourceId) {
  const also = map?.entries?.[sourceId]?.open?.also;
  return Array.isArray(also) ? also.filter((f) => typeof f === 'string' && /^(pdf|epub)$/.test(f)) : [];
}

/** Which kind of position the reader's own file can be opened at: 'page' (a PDF), 'section' (an EPUB) or null. */
export function positionKind(map, sourceId) {
  const open = map?.entries?.[sourceId]?.open;
  if (open?.pages === true) return 'page';
  if (open?.sections === true) return 'section';
  return null;
}

/** The printed page named by a quotation's locator ("p. 13", "pp. 12-14", "printed p. 40"), or null. */
export function pageFromLocator(locator) {
  const text = String(locator ?? '');
  const printed = /printed pp?\.\s*(\d{1,4})\b/i.exec(text) ?? /(?<!PDF\s)\bpp?\.\s*(\d{1,4})\b/.exec(text);
  return printed ? Number(printed[1]) : null;
}

/** The printed page a claim cites at the end of its text, "(p. 26)" or "(pp. 12-14)", or null. */
export function pageFromClaim(text) {
  const m = /\((?:[^()]*;\s*)?pp?\.\s*(\d{1,4})(?:[-–]\d{1,4})?[^()]*\)\.?\s*$/.exec(String(text ?? ''));
  return m ? Number(m[1]) : null;
}

/** Where the reader opens their own copies (D115): 'viewer' (the computer's default program, the first choice) or 'zotero'. */
export const OPEN_IN_KEY = 'cl_open_in';

export function openInChoice(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(OPEN_IN_KEY) === 'zotero' ? 'zotero' : 'viewer';
  } catch {
    return 'viewer';
  }
}

export function setOpenInChoice(choice, storage = globalThis.localStorage) {
  try {
    storage?.setItem(OPEN_IN_KEY, choice === 'zotero' ? 'zotero' : 'viewer');
  } catch {
    // private browsing: the choice lasts for this page only
  }
}

/** True when this source's copy is one Zotero keeps (a PDF or EPUB in its storage folder), so Zotero can open it. */
export const zoteroCanOpen = (map, sourceId) => map?.entries?.[sourceId]?.open?.zotero === true;

/** True when this source's copy should open in Zotero: the reader chose Zotero, and Zotero keeps the copy. */
export const opensInZotero = (map, sourceId, storage = globalThis.localStorage) =>
  zoteroCanOpen(map, sourceId) && openInChoice(storage) === 'zotero';

const ZOTERO_OPEN = /^zotero:\/\/open-pdf\/library\/items\/[A-Z0-9]{8}(\?page=\d{1,6})?$/;

/**
 * Asks the local server to open the reader's own file in the computer's default program, at `page` (a printed page number, PDFs) or
 * `section` (a chapter title, EPUBs) when given; or, when the reader chose Zotero and Zotero keeps the copy, in Zotero at the PDF page
 * (a chapter of an EPUB opens where Zotero left it). `format` asks for another format of the same copy (see otherFormats), opened
 * whole. Resolves { ok, message, zotero? }.
 */
export async function openCopy(
  map,
  sourceId,
  {
    page = null,
    section = null,
    quote = null,
    format = null,
    fetchImpl = globalThis.fetch?.bind(globalThis),
    baseUrl = './',
    storage = globalThis.localStorage,
    follow = (url) => globalThis.location?.assign(url),
  } = {},
) {
  if (openFormat(map, sourceId) === null || typeof map.openToken !== 'string') return { ok: false, message: 'none' };
  // Another format of the copy (`format`) opens whole in the computer's own program.
  const other = typeof format === 'string' && otherFormats(map, sourceId).includes(format) ? format : null;
  const zotero = other === null && opensInZotero(map, sourceId, storage);
  const request = { source: sourceId, ...(zotero ? { in: 'zotero' } : {}), ...(other ? { format: other } : {}) };
  if (Number.isInteger(page)) request.page = page;
  if (typeof section === 'string' && section !== '') request.section = section;
  if (typeof quote === 'string' && quote !== '') request.quote = quote;
  try {
    const response = await fetchImpl(`${baseUrl}private/open`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-open-token': map.openToken },
      body: JSON.stringify(request),
    });
    if (!response.ok) return { ok: false, message: await response.text() };
    if (!zotero) return { ok: true, message: '' };
    // Zotero opens its own attachment when the page follows the link the server built (D115).
    const url = (await response.json())?.zotero;
    if (typeof url !== 'string' || !ZOTERO_OPEN.test(url)) return { ok: false, message: 'zotero' };
    follow(url);
    return { ok: true, message: '', zotero: true };
  } catch {
    return { ok: false, message: 'unreachable' };
  }
}

/** The address of the reader's own cover image for a source (a Calibre cover.jpg), or null. Only the local server provides it. */
export function coverUrl(map, sourceId, baseUrl = './') {
  if (map?.entries?.[sourceId]?.cover !== true || !/^[\w.-]{1,120}$/.test(sourceId)) return null;
  return `${baseUrl}private/cover/${encodeURIComponent(sourceId)}.jpg`;
}

/** True when the quotation's words were found in the reader's own copy, so it can be opened at the quotation. */
export function isLocated(map, quoteId) {
  return Array.isArray(map?.located) && map.located.includes(quoteId);
}
