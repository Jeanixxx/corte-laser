'use strict';
(() => {
  const out = document.getElementById('offline');
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  navigator.serviceWorker.register('sw.js').then(reg => {
    navigator.serviceWorker.ready.then(() => { out.textContent = 'App guardada: ya puede abrirse sin internet.'; });
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller)
          out.textContent = 'Hay una versión nueva. Se usará cuando cierres todas las pestañas de la app y la abras de nuevo.';
      });
    });
  }).catch(() => { out.textContent = 'No se pudo preparar el modo sin internet en este navegador.'; });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
})();
