// Guarda os arquivos do app para abrir mesmo sem internet.
// Ao mudar qualquer arquivo do app, aumente o número da versão abaixo.
const VERSAO = 'caderno-v4';
const ARQUIVOS = [
  './', 'index.html', 'styles.css', 'app.js', 'firebase-config.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const podeGuardar = url =>
  url.origin === self.location.origin ||
  url.href.startsWith('https://www.gstatic.com/firebasejs/') ||
  url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';

self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(!podeGuardar(url)) return; // login e banco de dados vão direto para o Firebase

  if(req.mode === 'navigate'){
    // Página: tenta a internet primeiro para pegar atualizações; sem internet, usa a cópia guardada.
    e.respondWith(
      fetch(req).then(r => { const copia = r.clone(); caches.open(VERSAO).then(c => c.put('index.html', copia)); return r; })
        .catch(() => caches.match('index.html'))
    );
    return;
  }
  // Demais arquivos: responde com a cópia guardada e atualiza em segundo plano.
  e.respondWith(
    caches.open(VERSAO).then(async c => {
      const guardado = await c.match(req);
      const rede = fetch(req).then(r => { if(r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => guardado);
      return guardado || rede;
    })
  );
});
