// Isolated Service Worker for Decrypto Companion.
// Strict scope & cache-prefix guards prevent touching sibling GitHub Pages apps.
const APP_ID = 'dicrip-decoder-companion-v1';
const CACHE_NAME = `${APP_ID}-shell-v8`;

const DICTIONARY_FILES = [
  '00_Dictionary_Decripto_En',
  '01_Dictionary_Codenames_GaGaGames_Ru',
  '02_Dictionary_Codenames_En',
  '03_Dictionary_Codenames_Duet_En',
  '04_Dictionary_Codenames_Undercover_Ru',
  '05_Dictionary_Codenames_Undercover_En',
  '06_Dictionary_Pard_Ru',
  '07_Dictionary_vpupkin_Ru',
  '08_Dictionary_IvanZavorin_Ru',
  '09_Dictionary_deNull_Ru',
  '10_Dictionary_deNull_18_Ru',
  '11_Dictionary_deNull_En',
  '12_Dictionary_deNull_18_En',
  '13_Dictionary_Esperanto',
  '14_Dictionary_DoodleDash_Ru',
  '15_Dictionary_JustOne',
  '16_Dictionary_SoClover_En',
  '17_Dictionary_LowInk_Ru'
];

const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/script.js',
  './js/constants.js',
  './js/audio.js',
  './js/game-state.js',
  './js/ui-render.js',
  './js/lucide.min.js',
  './js/DictionarysFolder/index.js',
  ...DICTIONARY_FILES.map(name => `./js/DictionarysFolder/${name}.js`),
  './assets/sounds/click.mp3',
  './assets/sounds/switch.mp3',
  './assets/sounds/pickupСard.mp3',
  './assets/sounds/hover.mp3',
  './assets/sounds/alarm.mp3',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Precache each asset individually so a single missing optional asset cannot block offline install.
    await Promise.all(
      ASSETS.map(async asset => {
        try {
          const req = new Request(asset, { cache: 'reload' });
          const res = await fetch(req);
          if (res.ok && res.status === 200) {
            await cache.put(asset, res);
          }
        } catch (err) {
          console.warn('[SW] Precache skipped:', asset, err);
        }
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  const ownPrefix = `${APP_ID}-`;
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.startsWith(ownPrefix) && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Strictly restrict interception to this app's exact scope path on GitHub Pages.
  if (url.origin !== self.location.origin) return;
  if (!request.url.startsWith(self.registration.scope)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const rangeHeader = request.headers.get('range');

    // Normalize query-stripped key for app shell navigations (e.g. ?app=... or ?_reinstall=...)
    const cleanUrl = `${url.origin}${url.pathname}`;
    const cacheKey = new Request(cleanUrl, { method: 'GET' });

    // For document navigations, try network first when online so reinstalls/updates pull fresh HTML,
    // then fall back immediately to cached app shell when offline.
    if (request.mode === 'navigate') {
      try {
        const netRes = await fetch(request);
        if (netRes && netRes.ok && netRes.status === 200) {
          await cache.put('./index.html', netRes.clone());
          return netRes;
        }
      } catch (_) {
        // Offline — serve cached index.html
      }
      const cachedShell = (await cache.match('./index.html')) || (await cache.match('./'));
      if (cachedShell) return cachedShell;
    }

    let fullResponse = (await cache.match(cacheKey)) || (await cache.match(request, { ignoreSearch: true }));

    if (!fullResponse) {
      try {
        const networkRequest = rangeHeader
          ? new Request(request.url, { method: 'GET', headers: { Accept: request.headers.get('accept') || '*/*' } })
          : request;
        const response = await fetch(networkRequest);
        if (response && response.ok && response.status === 200) {
          await cache.put(cacheKey, response.clone());
          fullResponse = response;
        } else if (!rangeHeader) {
          return response;
        }
      } catch (error) {
        console.warn('[SW] Offline resource unavailable:', request.url, error);
      }
    }

    if (fullResponse && rangeHeader) {
      const bytes = await fullResponse.arrayBuffer();
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${bytes.byteLength}` }
        });
      }
      const start = match[1] ? Number(match[1]) : Math.max(0, bytes.byteLength - Number(match[2]));
      const end = match[2] && match[1] ? Math.min(Number(match[2]), bytes.byteLength - 1) : bytes.byteLength - 1;
      if (start >= bytes.byteLength || start > end) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${bytes.byteLength}` }
        });
      }
      const headers = new Headers(fullResponse.headers);
      headers.set('Accept-Ranges', 'bytes');
      headers.set('Content-Range', `bytes ${start}-${end}/${bytes.byteLength}`);
      headers.set('Content-Length', String(end - start + 1));
      return new Response(bytes.slice(start, end + 1), {
        status: 206,
        statusText: 'Partial Content',
        headers
      });
    }

    if (fullResponse) return fullResponse;

    if (request.mode === 'navigate') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }

    return new Response('Resource unavailable offline.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  })());
});
