/* Guarda la app en el navegador para abrirla sin internet.
   VERSION se reemplaza en cada publicación (ver .github/workflows/pages.yml).
   Una versión nueva entra al cerrar todas las pestañas de la app: así no cambia a media feria. */
const VERSION = 'dev';
const CACHE = 'laserqueue-' + VERSION;
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'data.js', 'pwa.js', 'manifest.webmanifest',
  'vendor/polygon-clipping.umd.min.js', 'fonts/fredoka-latin-600-normal.woff', 'icons/icono-192.png', 'icons/icono-512.png',
  'img/logo.webp', 'img/mark.webp'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
/* Solo cuando el dueño toca "Actualizar ahora". */
self.addEventListener('message', e => { if (e.data === 'activar') self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('laserqueue-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(e.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(e.request)));
});
