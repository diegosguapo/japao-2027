const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

const CATS = {
  all: ['Tudo', '', ''], ponto: ['Pontos turísticos', '⛩️', '#c8392b'], parque: ['Parques', '🌸', '#3d8b5a'],
  comida: ['Restaurantes', '🍜', '#d9822b'], carne: ['Wagyu / Kobe', '🥩', '#8c2f2a'], doce: ['Moti, matcha e doces', '🍡', '#6f8f2f'],
  brecho: ['Brechós', '👜', '#7b4fa3'], compras: ['Compras', '🛍️', '#2d7f9d'], hotel: ['Hotéis', '🏨', '#23375e'], transporte: ['Transporte', '🚄', '#566074'],
};
let WHO;

let DATA, P, map, layer, meMarker;
let who = store.get('who') || 'all', view = 'roteiro', date = null, cat = 'all';

/* ---------- senha ---------- */
async function load() { return (await fetch('data.enc.json', { cache: 'no-cache' })).json(); }
async function derive(pass, box) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(box.salt), iterations: box.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
async function open_(key, box) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(box.iv) }, key, b64(box.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
(async () => {
  let box;
  try { box = await load(); } catch { $('#err').textContent = 'Sem conexão. Abra uma vez com internet.'; return; }
  const saved = store.get('key');
  if (saved) try {
    const key = await crypto.subtle.importKey('raw', b64(saved), 'AES-GCM', false, ['decrypt']);
    return start(await open_(key, box));
  } catch {}
  $('#lockForm').onsubmit = async e => {
    e.preventDefault(); $('#err').textContent = 'Abrindo…';
    try {
      const key = await derive($('#pass').value, box);
      const data = await open_(key, box);
      store.set('key', btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', key)))));
      start(data);
    } catch { $('#err').textContent = 'Senha incorreta.'; }
  };
})();

/* ---------- links ---------- */
const q = p => encodeURIComponent(p.name.replace(/\s*\(.*\)/, '') + (p.approx ? ' ' + p.city.replace('Tóquio', 'Tokyo') : ''));
const apple = p => p.approx ? `https://maps.apple.com/?q=${q(p)}` : `https://maps.apple.com/?ll=${p.lat},${p.lng}&q=${q(p)}`;
const appleRoute = p => `https://maps.apple.com/?daddr=${p.approx ? q(p) : p.lat + ',' + p.lng}&dirflg=r`;
const google = p => `https://www.google.com/maps/dir/?api=1&destination=${p.approx ? q(p) : p.lat + ',' + p.lng}&travelmode=transit`;
const street = e => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${e.lat},${e.lng}`;
const link = (url, text, cls = '') => `<a class="btn ${cls}" href="${esc(url)}" target="_blank" rel="noopener">${text}</a>`;

/* ---------- peças ---------- */
const thumb = p => `<div class="thumb" style="--c:${CATS[p.cat][2]}">${CATS[p.cat][1]}${p.img ? `<img src="${esc(p.img)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</div>`;
const card = (p, kicker = '') => `<button class="stop" data-id="${p.id}">${thumb(p)}<div>${kicker ? `<small>${esc(kicker)}</small>` : ''}<h3>${esc(p.name)}</h3><p>🚉 ${esc(p.station)}${p.exits?.[0]?.ref ? ` · saída ${esc(p.exits[0].ref)}` : ''}</p></div></button>`;
const stops = list => list.map(([id, time, how, tip], i) => {
  const p = P[id];
  return `<div class="leg">🚇 ${esc(how)}<br><a href="${esc(appleRoute(p))}" target="_blank" rel="noopener">Rota ao vivo no Mapas ›</a></div>${card(p, `${i + 1} · ${time}`)}${tip ? `<p class="tip">${esc(tip)}</p>` : ''}`;
}).join('');

/* ---------- roteiro ---------- */
const visibleDays = () => DATA.days.filter(d => who === 'all' || d.who === who || d.who === 't');
const dt = s => new Date(s + 'T12:00:00');
function renderDay() {
  const days = visibleDays();
  if (!days.some(d => d.date === date)) {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' });
    date = (days.find(d => d.date >= today) || days[0]).date;
  }
  $('#dates').innerHTML = days.map(d => `<button data-d="${d.date}" class="${d.date === date ? 'on' : ''}"><small>${dt(d.date).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</small>${d.date.slice(8)}</button>`).join('');
  const d = days.find(x => x.date === date);
  $('#day').innerHTML = `<div class="dayhead"><small>${dt(d.date).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })} · ${esc(d.city)} · ${WHO[d.who]}</small><h2>${esc(d.title)}</h2></div>
    ${d.note ? `<p class="note">${esc(d.note)}</p>` : ''}
    <div class="row"><button class="btn main" data-daymap="1">🗺️ Ver o dia no mapa</button></div>
    ${stops(d.stops)}
    ${d.alt ? `<h3 class="sec">${esc(d.alt.title)}</h3>${stops(d.alt.stops)}` : ''}`;
  const on = $('#dates .on');
  $('#dates').scrollLeft = on.offsetLeft - $('#dates').clientWidth / 2;
}

/* ---------- mapa ---------- */
const chips = el => el.innerHTML = Object.entries(CATS).map(([k, c]) => `<button data-c="${k}" class="${k === cat ? 'on' : ''}">${c[1]} ${c[0]}</button>`).join('');
function ensureMap() {
  if (map) return;
  map = L.map('map', { zoomControl: false }).setView([35.67, 139.76], 12);
  map.attributionControl.addAttribution('© OpenStreetMap · OpenFreeMap');
  L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/liberty' }).addTo(map);
  layer = L.layerGroup().addTo(map);
  map.on('locationfound', e => { meMarker?.remove(); meMarker = L.marker(e.latlng, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18] }) }).addTo(map); });
  map.on('locationerror', () => alert('Não consegui acessar a localização. Libere em Ajustes > Safari > Localização.'));
}
const marker = (p, label) => L.marker([p.lat, p.lng], {
  title: p.name,
  icon: L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 36], html: `<div class="pin ${label ? 'num-pin' : ''}" style="--c:${CATS[p.cat][2]}"><span>${label || CATS[p.cat][1]}</span></div>` }),
}).on('click', () => sheet(p.id));

let dayOnMap = null;
function renderMap() {
  ensureMap(); chips($('#cats')); layer.clearLayers(); map.invalidateSize();
  let pts;
  if (dayOnMap) {
    pts = dayOnMap.stops.map(s => P[s[0]]);
    pts.forEach((p, i) => marker(p, i + 1).addTo(layer));
    L.polyline(pts.map(p => [p.lat, p.lng]), { color: '#c8392b', weight: 3, dashArray: '6 8' }).addTo(layer);
    $('#cats').insertAdjacentHTML('afterbegin', `<button class="on" data-c="day">✕ Dia ${dayOnMap.date.slice(8)}</button>`);
    $('#cats').querySelectorAll('[data-c]:not([data-c=day])').forEach(b => b.classList.remove('on'));
  } else {
    pts = Object.values(P).filter(p => cat === 'all' || p.cat === cat);
    pts.forEach(p => marker(p).addTo(layer));
    if (cat === 'all') pts = pts.filter(p => p.city === 'Tóquio' && p.cat !== 'transporte' && p.id !== 'disneysea');
  }
  if (pts.length) map.fitBounds(pts.map(p => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 16 });
}

/* ---------- lugares ---------- */
function renderList() {
  chips($('#cats2'));
  const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const t = norm($('#search').value);
  const found = Object.values(P).filter(p => (cat === 'all' || p.cat === cat) && norm(`${p.name} ${p.desc} ${p.city} ${p.station} ${CATS[p.cat][0]}`).includes(t));
  $('#list').innerHTML = ['Tóquio', 'Osaka', 'Kyoto', 'Nara', 'Kobe'].map(c => {
    const l = found.filter(p => p.city === c);
    return l.length ? `<h3 class="sec">${c}</h3>${l.map(p => card(p, CATS[p.cat][0])).join('')}` : '';
  }).join('') || '<p class="note">Nada encontrado.</p>';
}

/* ---------- viagem ---------- */
function renderInfo() {
  const I = DATA.info, done = JSON.parse(store.get('todo') || '[]');
  $('#v-info').innerHTML = `
    <h3 class="sec">Hotéis</h3>
    ${I.hotels.map(h => `<div class="box"><h3>${esc(P[h.id].name)}</h3><p><b>${esc(h.when)}</b></p><p>${esc(h.note)}</p>
      <div class="jpcard" lang="ja">このホテルまでお願いします<br>${esc(h.jp)}</div>
      <p style="font-size:12px;color:var(--mut)">Mostre ao taxista: “Para este hotel, por favor”.</p>
      <div class="row">${link(appleRoute(P[h.id]), 'Rota no Mapas', 'main')}<button class="btn" data-id="${h.id}">Detalhes</button></div></div>`).join('')}
    <h3 class="sec">Voos</h3>
    ${I.flights.map(f => `<div class="box"><h3>${esc(f.who)}</h3><table>${f.legs.map(l => `<tr><td><b>${esc(l[0])}</b></td><td>${esc(l[2])}</td><td>${esc(l[1])}<br>${esc(l[3])}</td></tr>`).join('')}</table></div>`).join('')}
    <h3 class="sec">Shinkansen</h3>
    <div class="box"><table>${I.trains.map(t => `<tr><td><b>${esc(t[0])}</b></td><td>${esc(t[1])}</td><td>${esc(t[2])}</td></tr>`).join('')}</table></div>
    <h3 class="sec">A resolver</h3>
    <div class="box">${I.todo.map((t, i) => `<label class="check"><input type="checkbox" data-todo="${i}" ${done.includes(i) ? 'checked' : ''}>${esc(t)}</label>`).join('')}</div>
    <h3 class="sec">Emergência</h3>
    <div class="box"><div class="row">${link('tel:110', '👮 Polícia 110')}${link('tel:119', '🚑 Ambulância 119')}</div></div>
    <h3 class="sec">No iPhone</h3>
    <div class="box"><p>No Safari: botão Compartilhar → “Adicionar à Tela de Início”. Abra o app uma vez com Wi-Fi para o roteiro funcionar sem internet.</p>
    <div class="row"><button class="btn" id="logout">Sair deste aparelho</button></div></div>`;
}

/* ---------- ficha do lugar ---------- */
function sheet(id) {
  const p = P[id];
  const when = DATA.days.filter(d => d.stops.some(s => s[0] === id)).map(d => `${d.date.slice(8)}/01`);
  $('#sheet').innerHTML = `<button class="close" aria-label="Fechar">✕</button>
    <div class="hero" style="--c:${CATS[p.cat][2]}">${CATS[p.cat][1]}${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.name)}" onerror="this.remove()">` : ''}</div>
    <div class="body"><h2>${esc(p.name)}</h2>
      <p style="color:var(--mut);font-size:13px">${CATS[p.cat][0]} · ${esc(p.city)}${when.length ? ' · dias ' + when.join(', ') : ''}</p>
      <p style="margin-top:8px">${esc(p.desc)}</p>
      ${p.approx ? '<p class="note">Posição aproximada no mapa. Os botões abaixo buscam pelo nome: confira o endereço antes de ir.</p>' : ''}
      ${p.best ? `<p class="note">⭐ ${esc(p.best)}</p>` : ''}
      <p style="margin-top:12px">🚉 <b>${esc(p.station)}</b><br><span style="color:var(--mut)">${esc(p.line)}</span></p>
      ${(p.exits || []).filter(e => e.ref || e.name).map((e, i) => `<div class="sign"><div><strong>${esc(e.ref || '出口')}</strong><span><b>出口 ${i ? 'Outra saída' : 'Saída mais próxima'}</b>${esc(e.name)} · ~${e.m} m em linha reta</span></div><a href="${esc(street(e))}" target="_blank" rel="noopener">📷 Ver a saída no Street View ›</a></div>`).join('')}
      <div class="row">${link(apple(p), ' Abrir no Mapas', 'main')}${link(appleRoute(p), '🚇 Como chegar')}${link(google(p), 'Google Maps')}${link('https://www.google.com/search?tbm=isch&q=' + q(p), 'Mais fotos')}</div>
    </div>`;
  if (!$('#sheet').open) $('#sheet').showModal();
  $('#sheet').scrollTop = 0;
}

/* ---------- navegação ---------- */
function render() {
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'v-' + view);
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  document.querySelectorAll('#who button').forEach(b => b.classList.toggle('on', b.dataset.w === who));
  ({ roteiro: renderDay, mapa: renderMap, lugares: renderList, info: renderInfo })[view]();
}
function start(data) {
  DATA = data; P = Object.fromEntries(data.places.map(p => [p.id, p]));
  WHO = data.info.who;
  for (const k of ['d', 'f']) document.querySelector(`#who [data-w=${k}]`).textContent = WHO[k];
  $('#lock').hidden = true; $('#app').hidden = false;
  const days = Math.ceil((new Date(data.info.depart) - Date.now()) / 864e5);
  $('#count').textContent = days > 0 ? `faltam ${days} dias` : 'boa viagem! 🎌';
  render();
}
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (e.target === $('#sheet')) return $('#sheet').close();
  if (!t) return;
  const d = t.dataset;
  if (t.classList.contains('close')) $('#sheet').close();
  else if (d.v) { view = d.v; dayOnMap = null; render(); scrollTo(0, 0); }
  else if (d.w) { who = d.w; store.set('who', who); date = null; dayOnMap = null; render(); }
  else if (d.d) { date = d.d; renderDay(); }
  else if (d.daymap) { dayOnMap = DATA.days.find(x => x.date === date && (who === 'all' || x.who === who || x.who === 't')); view = 'mapa'; render(); scrollTo(0, 0); }
  else if (d.c) { dayOnMap = null; if (d.c !== 'day') cat = d.c; view === 'mapa' ? renderMap() : renderList(); }
  else if (d.id) sheet(d.id);
  else if (t.id === 'locate') map.locate({ setView: true, maxZoom: 16, enableHighAccuracy: true });
  else if (t.id === 'logout') { try { localStorage.removeItem('key'); } catch {} location.reload(); }
});
$('#search').addEventListener('input', renderList);
document.addEventListener('change', e => {
  if (e.target.dataset.todo === undefined) return;
  store.set('todo', JSON.stringify([...document.querySelectorAll('[data-todo]:checked')].map(c => +c.dataset.todo)));
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
