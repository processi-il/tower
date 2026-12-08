// Service worker di Tower Climb.
//
// Versione della cache: arriva dal parametro `?v=` con cui main.js registra questo file
// (vale `__VERSIONE__-__BUILD__` di vite.config.js: versione di package.json più un identificativo
// che cambia a ogni build). A ogni rilascio l'indirizzo del service worker cambia, il browser lo
// reinstalla e le cache delle versioni precedenti vengono eliminate.
// Se il parametro manca si usa VERSIONE_PREDEFINITA, da aumentare a mano.
const VERSIONE_PREDEFINITA = '4';
const VERSIONE = new URL(self.location.href).searchParams.get('v') || VERSIONE_PREDEFINITA;
const CACHE_NAME = `tower-climb-${VERSIONE}`;
const PREFISSO_CACHE = 'tower-climb-';
const ASSETS = ['./', './index.html', './manifest.webmanifest'];
const TIMEOUT_RETE_HTML_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(PREFISSO_CACHE) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function salvaInCache(request, response) {
  const copia = response.clone();
  caches
    .open(CACHE_NAME)
    .then((c) => c.put(request, copia))
    .catch(() => {});
}

// Pagina: rete per prima (così un nuovo rilascio arriva subito), ma dopo 3 s si usa la copia in cache
function rispondiPagina(request) {
  const rete = fetch(request).then((res) => {
    if (res && res.status === 200) salvaInCache(request, res);
    return res;
  });

  const inCache = () =>
    caches
      .match(request)
      .then((c) => c || caches.match('./index.html') || caches.match('./'));

  const scaduto = new Promise((resolve) => {
    setTimeout(() => resolve(null), TIMEOUT_RETE_HTML_MS);
  }).then(() => inCache());

  // Vince la rete; se è lenta o fallisce, vale la copia in cache (se esiste)
  return Promise.race([
    rete,
    scaduto.then((c) => c || rete),
  ]).catch(() => inCache().then((c) => c || Response.error()));
}

// Asset con hash (/assets/, /fonts/): cache per prima
function rispondiAsset(request) {
  return caches.match(request).then((cached) => {
    if (cached) return cached;
    return fetch(request)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') salvaInCache(request, res);
        return res;
      })
      .catch(() => Response.error());
  });
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/src/') || url.pathname.startsWith('/@')) return;

  const isHtml =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html');

  event.respondWith(isHtml ? rispondiPagina(event.request) : rispondiAsset(event.request));
});
