// ── SERVICE WORKER (web build only) ───────────────────────────────────────────
// Lets the web version open and run offline once it has been loaded (ported from the Bible Study Reader).
//
// Do not deploy this file as it stands. build/build-app.js copies it into the build with the two marked lines below replaced by
// the real file list and a build id, so the file changes whenever any app file changes: a changed sw.js is how the browser
// learns there is a new version.
//
//   • install   – downloads every file in PRECACHE into a cache named for the build. Files unchanged since the previous build
//                 are copied from the old cache, not downloaded again. If a required file cannot be fetched the install
//                 fails and the old version keeps running.
//   • no skipWaiting – a new build waits until every window of the app has closed, then takes over. Old and new files are
//                 never mixed in one session, and readers see no prompt.
//     One exception, for the reader's own computer: when the app is open on localhost, the page may ask a waiting build to take over
//                 at once (message "skip-waiting"), which the "A new version is ready. Reload" button does. On any other address the
//                 request is ignored.
//   • activate  – deletes caches of older builds.
//   • fetch     – same-origin GET requests only. A page load anywhere under the scope gets index.html (the app is one page
//                 with history routes). Code, strings and icons come from the cache. The collection (collection/…) is NOT
//                 cached here: the app downloads it once and keeps it in IndexedDB.

const PRECACHE = [{"url":"css/app.css","hash":"e924b6d4a749b23f"},{"url":"css/desktop.css","hash":"dfcf8eacedca46f2"},{"url":"images/favicon.svg","hash":"ce85a1175547fffd","optional":true},{"url":"images/icon-192.png","hash":"cde41bc97307f127","optional":true},{"url":"images/icon-512.png","hash":"948ee81024b83987","optional":true},{"url":"images/zotero.png","hash":"7ce44797729e4e17","optional":true},{"url":"index.html","hash":"0da8d0bf4d5421ad"},{"url":"js/ask-ai-ui.js","hash":"8b69824f23327021"},{"url":"js/ask-ai.js","hash":"02bfce91a0c11c93"},{"url":"js/ask-claude.js","hash":"6f83939b3e7debc7"},{"url":"js/backup.js","hash":"a6ffb9047542709a"},{"url":"js/chat-reports.js","hash":"f7bceed5fefcdfe3"},{"url":"js/citation-panel.js","hash":"85893f87818c2a41"},{"url":"js/cite.js","hash":"b56cc2e7945f1d50"},{"url":"js/collection.js","hash":"6753d1d82725b109"},{"url":"js/collections-view.js","hash":"e458b2057b99af1a"},{"url":"js/compare.js","hash":"458cd15813b1b7f8"},{"url":"js/cover.js","hash":"d4d295be87513653"},{"url":"js/data.js","hash":"d34253d4ee7a2989"},{"url":"js/diagnostics.js","hash":"4ab8ca533aa2512d"},{"url":"js/error-report.js","hash":"35270cedbaac9127"},{"url":"js/export.js","hash":"864d4c9a7fa56f73"},{"url":"js/format-text.js","hash":"e43320095bd102e2"},{"url":"js/i18n.js","hash":"6140f4eb7e8479be"},{"url":"js/idb.js","hash":"a4b29547918744a0"},{"url":"js/import-ui.js","hash":"56ce6576ab60d631"},{"url":"js/lists.js","hash":"aa08a16a95bc95e3"},{"url":"js/main.js","hash":"ec679a7b312f77e0"},{"url":"js/my-library.js","hash":"bb5239e7cd7f1b9a"},{"url":"js/my-media.js","hash":"d5d121857ceea9d0"},{"url":"js/page-margins.js","hash":"39a8a18ad52ab58f"},{"url":"js/page-outline.js","hash":"d58f8fa6fa9340a5"},{"url":"js/pages.js","hash":"20d2d77e5347c453"},{"url":"js/references.js","hash":"c78383c50002a590"},{"url":"js/report.js","hash":"bb871b10417b8b07"},{"url":"js/review-ui.js","hash":"2c920a3afc24e1ea"},{"url":"js/review.js","hash":"d84461824e254c61"},{"url":"js/router.js","hash":"466ea7b04108bc95"},{"url":"js/search-ui.js","hash":"800fe2a9323bb855"},{"url":"js/search.js","hash":"b1a955cf5ae76ca4"},{"url":"js/support.js","hash":"693a7d46998b83c6"},{"url":"js/thinkers-view.js","hash":"ae17632ea1997af0"},{"url":"js/timeline.js","hash":"9ff8d8a6b1e58990"},{"url":"js/title-links.js","hash":"035e19a03bba6de0"},{"url":"js/tokenise.js","hash":"5732150d8a694610"},{"url":"js/ui.js","hash":"337f30b25a112c49"},{"url":"js/vendor/jszip.min.js","hash":"7f839b2d4688b845"},{"url":"js/vendor/purify.es.mjs","hash":"5e8c53cd086a0125"},{"url":"js/viewer.js","hash":"09dec7980e45d01b"},{"url":"js/views.js","hash":"4c73b4c5cf91655c"},{"url":"js/web-app.js","hash":"7039c25bd1fbcda4"},{"url":"js/workspace-ui.js","hash":"ae20a7f040149254"},{"url":"js/workspace.js","hash":"991e7135e6373806"},{"url":"js/writing-library.js","hash":"c2b18ed1ae34716b"},{"url":"js/writing.js","hash":"87eccb936ceff603"},{"url":"js/zip-limits.js","hash":"46eec5a371abae2d"},{"url":"js/zotero-highlights.js","hash":"c433bcb4f34e84ae"},{"url":"locales/en.json","hash":"41b3130db4593a8a"},{"url":"locales/fr.json","hash":"d5a829a35868ed85"},{"url":"manifest.webmanifest","hash":"3603481788357684"}];
const BUILD_ID = '2ea20bc1bcce';

const CODE_CACHE_PREFIX = 'cl-code-';
const CODE_CACHE = CODE_CACHE_PREFIX + BUILD_ID;
const MANIFEST_KEY = '__cl_manifest__';
const SHELL_URL = 'index.html';

async function previousBuilds() {
  const out = [];
  for (const name of await caches.keys()) {
    if (!name.startsWith(CODE_CACHE_PREFIX) || name === CODE_CACHE) continue;
    const cache = await caches.open(name);
    const res = await cache.match(MANIFEST_KEY);
    if (!res) continue;
    try {
      out.push({ cache, hashes: await res.json() });
    } catch {
      /* unreadable: ignore */
    }
  }
  return out;
}

async function fetchOrCopy(file, cache, previous) {
  for (const { cache: old, hashes } of previous) {
    if (hashes[file.url] !== file.hash) continue;
    const kept = await old.match(file.url);
    if (kept) {
      await cache.put(file.url, kept);
      return;
    }
  }
  const res = await fetch(file.url, { cache: 'reload' });
  if (!res.ok) throw new Error(`${file.url}: HTTP ${res.status}`);
  await cache.put(file.url, res);
}

async function precache() {
  const cache = await caches.open(CODE_CACHE);
  const previous = await previousBuilds();
  const results = await Promise.allSettled(PRECACHE.map((f) => fetchOrCopy(f, cache, previous)));
  const failed = PRECACHE.filter((f, i) => results[i].status === 'rejected');
  if (failed.some((f) => !f.optional)) {
    await caches.delete(CODE_CACHE);
    throw new Error(
      'precache failed: ' +
        failed
          .filter((f) => !f.optional)
          .map((f) => f.url)
          .join(', '),
    );
  }
  const hashes = {};
  PRECACHE.forEach((f, i) => {
    if (results[i].status === 'fulfilled') hashes[f.url] = f.hash;
  });
  await cache.put(
    MANIFEST_KEY,
    new Response(JSON.stringify(hashes), { headers: { 'Content-Type': 'application/json' } }),
  );
}

self.addEventListener('install', (event) => event.waitUntil(precache()));

const OWN_COMPUTER = new Set(['localhost', '127.0.0.1', '[::1]']);
self.addEventListener('message', (event) => {
  if (event.data?.type === 'skip-waiting' && OWN_COMPUTER.has(self.location.hostname)) self.skipWaiting();
});

async function removeOldBuilds() {
  for (const name of await caches.keys()) {
    if (name.startsWith(CODE_CACHE_PREFIX) && name !== CODE_CACHE) await caches.delete(name);
  }
}

self.addEventListener('activate', (event) => event.waitUntil(removeOldBuilds().then(() => self.clients.claim())));

function isCollectionRequest(url) {
  const scope = new URL('./', self.location.href).pathname;
  return url.pathname.startsWith(scope + 'collection/');
}

async function respond(request) {
  const url = new URL(request.url);
  if (isCollectionRequest(url)) return fetch(request);
  const code = await caches.open(CODE_CACHE);
  if (request.mode === 'navigate') {
    const shell = await code.match(SHELL_URL);
    return shell || fetch(request);
  }
  const hit = await code.match(request, { ignoreSearch: true });
  return hit || fetch(request);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(respond(request));
});
