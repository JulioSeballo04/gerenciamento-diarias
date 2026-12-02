// Guarda os arquivos do app para abrir mesmo sem internet.
// Os arquivos do app vêm sempre da internet quando há conexão; a versão abaixo só limpa caches antigos.
const VERSAO = 'caderno-v7';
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

  if(url.origin === self.location.origin){
    // Arquivos do próprio app: tenta a internet primeiro (pega sempre a versão nova);
    // sem internet, usa a cópia guardada.
    const chave = req.mode === 'navigate' ? 'index.html' : req;
    e.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(r => { if(r.ok){ const copia = r.clone(); caches.open(VERSAO).then(c => c.put(chave, copia)); } return r; })
        .catch(() => caches.match(chave).then(g => g || caches.match('index.html')))
    );
    return;
  }
  // Firebase e fontes (não mudam): responde com a cópia guardada e atualiza em segundo plano.
  e.respondWith(
    caches.open(VERSAO).then(async c => {
      const guardado = await c.match(req);
      const rede = fetch(req).then(r => { if(r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => guardado);
      return guardado || rede;
    })
  );
});
