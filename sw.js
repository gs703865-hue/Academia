/* Ferro XP: permite abrir o app sem internet. Ao mudar qualquer arquivo daqui, troque o número da versão. */
const CACHE = 'ferroxp-v4';
const LOCAL = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
const CDN = [
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.106.1/dist/umd/supabase.js'
];
const ROOT = new URL('./', self.location).href;
const fromCDN = async (cache, url) => {
  const r = await fetch(url, {mode:'cors', credentials:'omit'});
  if (r.ok) await cache.put(url, r.clone());
  return r;
};

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(LOCAL.map(u => new Request(u, {cache:'reload'})));
  // falha em uma biblioteca não impede a instalação: ela é guardada no próximo uso
  await Promise.all(CDN.map(u => fromCDN(cache, u).catch(() => {})));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ferroxp-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url), clean = url.origin + url.pathname;
  const isApp = clean === ROOT || clean === ROOT + 'index.html';

  // A página: tenta a versão mais nova; com sinal ruim, usa a guardada depois de 2,5 s
  if (req.mode === 'navigate' && isApp) {
    const net = fetch(req).then(async r => {
      if (r.ok && !r.redirected) await (await caches.open(CACHE)).put(ROOT, r.clone());
      return r;
    });
    e.waitUntil(net.catch(() => {}));
    e.respondWith((async () => {
      const cached = await caches.match(ROOT, {cacheName:CACHE});
      if (!cached) return net;
      const slow = new Promise(ok => setTimeout(ok, 2500, null));
      const r = await Promise.race([net.catch(() => null), slow]);
      return r && r.ok ? r : cached;
    })());
    return;
  }

  if (CDN.includes(req.url)) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(req.url, {ignoreVary:true})) || fromCDN(cache, req.url);
    })());
    return;
  }

  // Ícones e manifesto. O restante (inclusive o banco no Supabase) vai direto para a rede.
  if (url.origin === self.location.origin && LOCAL.slice(1).some(f => clean === ROOT + f))
    e.respondWith(caches.match(clean, {cacheName:CACHE}).then(r => r || fetch(req)));
});
