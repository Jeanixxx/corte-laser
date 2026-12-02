'use strict';
(() => {
  const out = document.getElementById('offline');
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  let asked = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload(); });
  const offer = worker => {
    document.getElementById('update').hidden = false;
    document.getElementById('update-btn').onclick = () => { asked = true; worker.postMessage('activar'); };
  };
  navigator.serviceWorker.register('sw.js').then(reg => {
    navigator.serviceWorker.ready.then(() => { out.textContent = 'App guardada: ya puede abrirse sin internet.'; });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
      });
    });
  }).catch(() => { out.textContent = 'No se pudo preparar el modo sin internet en este navegador.'; });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
})();
