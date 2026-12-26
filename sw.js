// app: rede primeiro (atualiza quando houver internet); fotos, mapas e bibliotecas: cache primeiro
const V = 'japao-v20';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'route.js','sylvanian.json','aeroportos.json','beleza.json', 'compras.json', 'metro-graph.json', 'data.enc.json', 'metro-tokyo.enc', 'metro-osaka.enc', 'manifest.webmanifest', 'icon.png?v=2',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/@phosphor-icons/web@2.1.1/src/regular/style.css', 'https://unpkg.com/@phosphor-icons/web@2.1.1/src/fill/style.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css', 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js', 'https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.0.22/leaflet-maplibre-gl.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
const save = (req, res) => { if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); } return res; };
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  if (/awesomeapi|er-api|open-meteo|jma\.go\.jp|translate\.googleapis|mymemory/.test(r.url)) return;
  const mine = new URL(r.url).origin === location.origin;
  e.respondWith(mine
    ? fetch(r, { cache: 'no-cache' }).then(res => save(r, res)).catch(() => caches.match(r, { ignoreSearch: true }))
    : caches.match(r).then(hit => hit || fetch(r).then(res => save(r, res))));
});
