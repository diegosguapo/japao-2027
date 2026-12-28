const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const ic = (n, fill) => `<i class="${fill ? 'ph-fill' : 'ph'} ph-${n}" aria-hidden="true"></i>`;

const CATS = {
  all: ['Tudo', 'map-pin', '#c13526', '旅', '📍'], ponto: ['Pontos turísticos', 'bank', '#c13526', '寺', '⛩️'], parque: ['Parques', 'tree', '#2f7d52', '園', '🌳'],
  comida: ['Restaurantes', 'bowl-food', '#c26a12', '食', '🍜'], carne: ['Wagyu / Kobe', 'cow', '#8c2f2a', '肉', '🥩'], doce: ['Moti e matcha', 'coffee', '#5d7f22', '茶', '🍵'],
  brecho: ['Brechós', 'handbag', '#71459c', '古', '👜'], compras: ['Compras', 'shopping-bag', '#1f7391', '買', '🛍️'], sylv: ['Sylvanian Families', 'house-line', '#d6457a', '森', '🐰'],
  hotel: ['Hotéis', 'bed', '#26366b', '宿', '🏨'], aeroporto: ['Aeroportos', 'airplane-tilt', '#0e7490', '空', '✈️'], transporte: ['Transporte', 'train', '#4d586e', '駅', '🚆'],
};

let DATA, P, KEY, WHO, map, layer, meMarker, metroMap, heroTimer;
let who = store.get('who') || 'all', date = null, cat = 'all', dayOnMap = null, metroCity = 'tokyo', metroTab = 'rota', rFrom = null, rTo = null, tripTab = 'voos', phraseCat = 'basico';
let rate = JSON.parse(store.get('rate') || 'null'), weather = null;

/* ---------- senha ---------- */
const derive = async (pass, box) => {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(box.salt), iterations: box.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
};
const open_ = async (key, box) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(box.iv) }, key, b64(box.data))));
(async () => {
  let box;
  try { box = await (await fetch('data.enc.json', { cache: 'no-cache' })).json(); } catch { $('#err').textContent = 'Sem conexão. Abra uma vez com internet.'; return; }
  const saved = store.get('key');
  if (saved) try {
    const key = await crypto.subtle.importKey('raw', b64(saved), 'AES-GCM', false, ['decrypt']);
    const data = await open_(key, box); KEY = key; return start(data);
  } catch {}
  $('#lockForm').onsubmit = async e => {
    e.preventDefault(); $('#err').textContent = 'Abrindo…';
    try {
      const key = await derive($('#pass').value, box), data = await open_(key, box);
      store.set('key', btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', key)))));
      KEY = key; start(data);
    } catch { $('#err').textContent = 'Senha incorreta.'; }
  };
})();

/* ---------- links ---------- */
const q = p => encodeURIComponent(p.name.replace(/\s*\(.*\)/, '') + (p.approx ? ' ' + p.city.replace('Tóquio', 'Tokyo') : ''));
const apple = p => p.approx ? `https://maps.apple.com/?q=${q(p)}` : `https://maps.apple.com/?ll=${p.lat},${p.lng}&q=${q(p)}`;
const appleRoute = p => `https://maps.apple.com/?daddr=${p.approx ? q(p) : p.lat + ',' + p.lng}&dirflg=r`;
const google = p => `https://www.google.com/maps/dir/?api=1&destination=${p.approx ? q(p) : p.lat + ',' + p.lng}&travelmode=transit`;
const street = e => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${e.lat},${e.lng}`;
const ext = (url, html, cls = '') => `<a class="btn ${cls}" href="${esc(url)}" target="_blank" rel="noopener">${html}</a>`;

/* ---------- peças ---------- */
const photo = (p, cls = '') => `<div class="ph-img ${cls}" style="--c:${CATS[p.cat][2]}"><span lang="ja" aria-hidden="true">${CATS[p.cat][3]}</span>${p.img ? `<img src="${esc(p.img)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</div>`;
const card = (p, kicker = '') => `<button class="stop" data-id="${p.id}">${photo(p)}<div>${kicker ? `<small>${esc(kicker)}</small>` : ''}<h3>${esc(p.name)}</h3><p>${ic('train-simple')} ${esc(p.station)}${p.exits?.[0]?.ref ? ` · saída ${esc(p.exits[0].ref)}` : ''}</p></div></button>`;
const poster = p => `<button class="pcard" data-id="${p.id}">${photo(p)}<div><h3>${esc(p.name)}</h3><p class="mut small">${esc(p.city)}</p></div></button>`;
const head = (title, sub, extra = '', back = true) => `<header class="head"><div class="row1">${back ? `<button class="back" data-back aria-label="Voltar">${ic('caret-left')}</button>` : ''}<h1>${title}</h1></div>${sub ? `<p>${sub}</p>` : ''}${extra}</header>`;
const whoSeg = () => `<div class="seg">${[['all', 'Todos'], ['d', WHO.d], ['f', WHO.f]].map(([k, t]) => `<button data-w="${k}" class="${who === k ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>`;
const groupsChips = gs => `<div class="chips">${gs.map(g => `<button data-jump="g-${g.k}">${ic(g.i)} ${g.t}</button>`).join('')}</div>`;

/* ---------- datas ---------- */
const dt = s => new Date(s + 'T12:00:00');
const todayJP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' });
const visibleDays = () => DATA.days.filter(d => who === 'all' || d.who === who || d.who === 't');
const currentDay = () => { const days = visibleDays(); return days.find(d => d.date >= todayJP()) || days[0]; };
const dayPhoto = d => d.stops.map(s => P[s[0]]).find(p => p.img && !['hotel', 'transporte', 'aeroporto'].includes(p.cat))?.img || P[d.city.startsWith('Osaka') ? 'dotonbori' : 'tokyotower']?.img;

/* ---------- páginas ---------- */
const PAGES = {
  inicio() {
    const left = Math.max(0, new Date(DATA.info.depart) - Date.now()), d = currentDay();
    const slides = ['fushimi', 'sensoji', 'tokyotower', 'dotonbori', 'kiyomizu', 'shibuyax'].map(i => P[i]?.img).filter(Boolean);
    const tiles = [['roteiro', 'calendar-dots', 'Roteiro', 'Dia a dia', '日', '#c13526'], ['mapa', 'map-trifold', 'Mapa', `${DATA.places.length} lugares`, '地', '#2f7d52'], ['metro', 'train-simple', 'Metrô', 'Tóquio e Osaka', '駅', '#1d7fb8'], ['restaurantes', 'bowl-steam', 'Restaurantes', 'Por estilo', '食', '#c26a12'], ['compras', 'shopping-bag', 'Compras', 'Por categoria', '買', '#1f7391'], ['viagem', 'ticket', 'Viagem', 'Voos, trens e hotéis', '旅', '#5468b0'], ['tradutor', 'translate', 'Tradutor', 'Placas e textos', '訳', '#71459c'], ['frases', 'chats-circle', 'Frases', 'Fale japonês', '話', '#b0453c'], ['moeda', 'currency-jpy', 'Conversor', 'Iene → Real', '円', '#a9771b'], ['clima', 'cloud-sun', 'Tempo', 'Previsão da semana', '天', '#1d7fb8']];
    return `<div class="hero">${slides.map((s, i) => `<div class="bg ${i ? '' : 'on'}" style="background-image:url('${esc(s)}')"></div>`).join('')}
        <p class="kana" lang="ja">日本の旅</p><h1>Japão<br>2027</h1>
        <div class="count">${left ? `<div><b>${Math.floor(left / 864e5)}</b><small>dias</small></div><div><b>${Math.floor(left / 36e5) % 24}</b><small>horas</small></div><div><b>${Math.floor(left / 6e4) % 60}</b><small>min</small></div>` : '<div style="padding:12px 18px"><b>Boa viagem!</b></div>'}</div></div>
      <div class="pad lift"><a class="weather" id="weather" href="#/clima" aria-label="Ver previsão da semana">${weatherHtml()}</a>
        <div class="sec"><h2>${d.date === todayJP() ? 'Hoje' : 'Próximo dia'}</h2><a href="#/roteiro">Ver roteiro</a></div>
        <button class="dayhead" style="width:100%" data-goday="${d.date}">${dayPhoto(d) ? `<img src="${esc(dayPhoto(d))}" alt="">` : ''}<small>${dt(d.date).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })} · ${esc(WHO[d.who])}</small><h2>${esc(d.title)}</h2></button>
        <div class="sec"><h2>Explorar</h2></div>
        <div class="tiles">${tiles.map(t => `<a class="tile" href="#/${t[0]}" data-k="${t[4]}" style="--c:${t[5]}"><span class="ic">${ic(t[1], 1)}</span><span><b>${t[2]}</b><small>${t[3]}</small></span></a>`).join('')}</div>
        <div class="sec"><h2>Moti e matcha</h2><a href="#/restaurantes">Ver tudo</a></div>
        <div class="scroll">${['nakatanido', 'suzukien', 'tsujiri', 'matcha_ginza', 'asakusamochi'].map(i => poster(P[i])).join('')}</div>
        <div class="sec"><h2>Imperdíveis</h2><a href="#/lugares">Todos</a></div>
        <div class="scroll">${['sensoji', 'shibuyax', 'fushimi', 'dotonbori', 'todaiji', 'skytree', 'teamlab', 'disneysea'].map(i => poster(P[i])).join('')}</div>
      </div>`;
  },

  roteiro() {
    const days = visibleDays();
    if (!days.some(d => d.date === date)) date = currentDay().date;
    const d = days.find(x => x.date === date);
    const stops = list => `<div class="line">${list.map(([id, time, how, tip], i) => `<div class="step"><div class="how">${esc(how)}<br><a href="${esc(appleRoute(P[id]))}" target="_blank" rel="noopener">${ic('navigation-arrow', 1)} Rota ao vivo no Mapas</a></div><span class="dot">${i + 1}</span>${card(P[id], time)}${tip ? `<p class="tip">${esc(tip)}</p>` : ''}</div>`).join('')}</div>`;
    return `${head('Roteiro', '', whoSeg() + `<div class="dates">${days.map(x => `<button data-d="${x.date}" class="${x.date === date ? 'on' : ''}"><small>${dt(x.date).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</small>${x.date.slice(8)}</button>`).join('')}</div>`, false)}
      <div class="pad"><div class="dayhead">${dayPhoto(d) ? `<img src="${esc(dayPhoto(d))}" alt="">` : ''}<small>${dt(d.date).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })} · ${esc(d.city)} · ${esc(WHO[d.who])}</small><h2>${esc(d.title)}</h2></div>
      ${d.note ? `<p class="note">${esc(d.note)}</p>` : ''}
      <div class="row"><button class="btn main full" data-daymap>${ic('map-trifold', 1)} Ver o dia no mapa</button></div>
      ${stops(d.stops)}${[d.alt || []].flat().map(a => `<div class="sec"><h2>${esc(a.title)}</h2></div>${stops(a.stops)}`).join('')}</div>`;
  },

  clima() {
        return `${head('Previsão do tempo', 'Atualiza sozinho ao abrir', `<div class="chips" style="margin:0 -18px -12px"><button data-wx="fuji" class="${wxCity === 'fuji' ? 'on' : ''}">${ic('mountains', 1)} Fuji</button>${CITIES.map((x, i) => `<button data-wx="${i}" class="${i === wxCity ? 'on' : ''}">${x[0]}</button>`).join('')}</div>`)}<div class="pad" id="wx">${wxCity === 'fuji' ? fujiHtml() : wxHtml()}</div>`;
  },

  restaurantes: () => groupPage('Restaurantes', 'Escolha pelo estilo de comida', DATA.food),
  compras: () => groupPage('Compras', 'Farmácia, skin care, roupas e mais', DATA.shop, `<p class="note">Tax-free: o Japão mudou para o sistema de reembolso em novembro de 2026. Paga-se com imposto e o valor volta na saída do país. Levem o passaporte e confirmem as regras na loja.</p>`),

  lugares() {
    return `${head('Lugares', 'Tudo o que está no mapa', `<div style="margin-top:10px"><input id="search" type="search" placeholder="Buscar lugar, comida, bairro…" aria-label="Buscar"></div>`)}<div class="pad list" id="list">${listHtml('')}</div>`;
  },

  metro() {
    const tabs = `<div class="seg">${[['rota', 'Trajeto'], ['linhas', 'Por linhas'], ['mapa', 'Mapas']].map(([k, t]) => `<button data-mtab="${k}" class="${metroTab === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    if (metroTab === 'rota') return `${head('Metrô e trem', 'Digitem de onde saem e para onde vão', tabs)}<div class="pad">${routeUi()}${metroTips()}</div>`;
    if (metroTab === 'linhas') return `${head('Metrô e trem', 'Escolham a linha de saída e a de chegada', tabs)}<div class="pad">${linesUi()}${metroTips()}</div>`;
    return `${head('Metrô e trem', 'Use dois dedos para aproximar', tabs)}
      <div class="pad"><div class="seg" style="margin:0 0 12px">${[['tokyo', 'Tóquio'], ['osaka', 'Osaka']].map(([k, t]) => `<button data-metro="${k}" class="${metroCity === k ? 'on' : ''}">${t}</button>`).join('')}</div><div id="metro" role="img" aria-label="Mapa do metrô"></div>
      ${metroTips()}</div>`;
  },

  viagem() {
    const tabs = [['voos', 'Voos'], ['trens', 'Shinkansen'], ['hoteis', 'Hotéis'], ['transfers', 'Transfers'], ['arq', 'Documentos'], ['docs', 'Meus dados']];
    // nos dados: from/to = código, fc/tc = cidade
    const pass = (s, label, train) => `<article class="pass ${train ? 'train' : ''}"><div class="top"><b>${esc(s.no)}</b><span>${esc(label)}</span></div>
      <div class="route"><div><strong>${s.from}</strong><b>${s.dep}</b><small>${s.dd} · ${esc(s.fc)}</small></div>
      <div class="mid">${ic(train ? 'train' : 'airplane-in-flight', 1)}${s.dur || ''}</div>
      <div><strong>${s.to}</strong><b>${s.arr}</b><small>${s.ad} · ${esc(s.tc)}</small></div></div>
      <div class="stub"><span>Operadora<b>${esc(s.op)}</b></span>${s.seat ? `<span>${s.seatLabel || 'Assento'}<b>${esc(s.seat)}</b></span>` : ''}${s.plane ? `<span>Aeronave<b>${esc(s.plane)}</b></span>` : ''}</div>${train ? '' : `<div class="row" style="margin:0;padding:0 16px 14px">${ext('https://www.flightradar24.com/data/flights/' + (s.no === 'AA 8481' ? 'jl11' : s.no.replace(/\s/g, '').toLowerCase()), ic('airplane-in-flight', 1) + ' Ao vivo no Flightradar24')}</div>`}</article>`;
    let body = '';
    if (tripTab === 'voos') {
      // um passageiro por vez; assentos vêm na ordem dos nomes do grupo
      const me = store.get('pax') || (who === 'f' ? 'Julia' : 'Diego');
      body = `<div class="seg" style="margin-top:14px">${['Diego', 'Julia', 'Luiza'].map(n => `<button data-pax="${n}" class="${n === me ? 'on' : ''}">${n}</button>`).join('')}</div>`
        + DATA.flights.filter(f => f.who.includes(me)).map(f => `<div class="sec"><h2>${f.title} · ${me}</h2></div>${f.segs.map(s => {
          let seat = s.seat, shared = false;
          const list = (seat || '').split(/ · | e /);
          if (list.length > 1) {
            const comDiego = f.who.includes('Diego'), meninas = list.slice(comDiego ? 1 : 0);
            if (me === 'Diego') seat = list[0]; else { seat = meninas.join(' · '); shared = meninas.length > 1; }
          }
          return pass({ ...s, seat, seatLabel: shared ? 'Assentos Julia e Luiza' : '' }, 'Econômica');
        }).join('')}`).join('')
        + `<p class="note">Bagagem conforme o bilhete: 1 peça por passageiro. Confiram terminais e portões no app da American no dia.</p>`;
    }
    if (tripTab === 'trens') body = `<div class="sec"><h2>Trens com lugar marcado</h2></div>` + DATA.trains.map(s => pass(s, s.tag || 'Família', true)).join('') + `<p class="note"><b>Aoniyoshi:</b> todos os lugares são reservados. A venda abre em 24/12 às 10h30 do Japão (23/12 às 22h30 de Brasília). Cerca de ¥1.410 por adulto. ${ext('https://www.kintetsu.co.jp/foreign/english/aoniyoshi/', 'Reservar no site da Kintetsu')}</p><p class="note">Malas com a soma das três medidas acima de 160 cm precisam de reserva no Tokaido Shinkansen. Ou despachem por takkyubin.</p>`;
    if (tripTab === 'hoteis') body = DATA.hotels.map(h => { const p = P[h.id]; return `<div class="sec"><h2>${esc(h.city)}</h2></div><article class="card"><h3>${esc(p.name)}</h3><p class="mut small">${esc(h.addr)}</p>
      <div class="stub" style="margin:12px -16px 0;padding:14px 16px 6px"><span>Check-in<b>${h.in}</b></span><span>Check-out<b>${h.out}</b></span><span>Noites<b>${h.nights}</b></span></div>
      <p class="small" style="margin-top:8px"><b>Quarto:</b> ${esc(h.room)}</p><ul class="steps">${h.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
      <div class="jpcard" lang="ja">このホテルまでお願いします<br>${esc(h.jp)}</div><p class="mut small">Mostrem ao taxista: “Para este hotel, por favor”.</p>
      <div class="row">${ext(appleRoute(p), ic('navigation-arrow', 1) + ' Como chegar', 'main')}${h.tel ? `<a class="btn" href="tel:${h.tel}">${ic('phone', 1)} Ligar</a>` : ''}<button class="btn" data-id="${h.id}">Detalhes</button></div></article>`; }).join('');
    if (tripTab === 'transfers') body = DATA.transfers.map(t => `<article class="card" style="margin-top:14px"><p class="mut small">${t.d} · ${esc(t.who)} · ${t.time}</p><h3>${esc(t.t)}</h3><ul class="steps">${t.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ul><div class="row">${ext(appleRoute(P[t.to]), ic('navigation-arrow', 1) + ' Rota ao vivo', 'main')}</div></article>`).join('');
    if (tripTab === 'arq') { body = `<div id="docList"><p class="note">Abrindo os documentos…</p></div>${seguroCard()}`; setTimeout(listDocs); }
    if (tripTab === 'docs') {
      const done = JSON.parse(store.get('todo') || '[]');
      body = `<div class="card" style="margin-top:14px"><h3>Códigos e anotações</h3><p class="mut small">Localizador, número de reserva, seguro. Fica salvo só neste iPhone, sem ir para a internet.</p><textarea id="notes" aria-label="Meus códigos">${esc(store.get('notes') || '')}</textarea></div>
        <div class="card"><h3>A resolver</h3>${DATA.info.todo.map((t, i) => `<label class="check"><input type="checkbox" data-todo="${i}" ${done.includes(t) ? 'checked' : ''}>${esc(t)}</label>`).join('')}</div>
        <div class="card"><h3>Emergência</h3><div class="row"><a class="btn main" href="tel:110">${ic('siren', 1)} Polícia 110</a><a class="btn main" href="tel:119">${ic('first-aid', 1)} Ambulância 119</a></div></div>
        <div class="card"><h3>No iPhone</h3><p class="small">No Safari: Compartilhar → “Adicionar à Tela de Início”.</p><div class="row"><button class="btn" data-logout>Sair deste aparelho</button></div></div>`;
    }
    return `${head('Viagem', 'Passagens, trens, hotéis e traslados', `<div class="chips" style="margin:0 -18px -12px">${tabs.map(([k, t]) => `<button data-trip="${k}" class="${tripTab === k ? 'on' : ''}">${t}</button>`).join('')}</div>`)}<div class="pad">${body}</div>`;
  },

  tradutor() {
    return `${head('Tradutor', 'Placas, cardápios e conversas')}<div class="pad">
      <div class="sec"><h2>Ler placas com a câmera</h2></div>
      <div class="card"><h3>${ic('camera', 1)} Tradução ao vivo</h3><p class="small">No app <b>Traduzir</b> da Apple, aba <b>Câmera</b>, de Japonês para Português. É só apontar para a placa.</p>
        <div class="row"><a class="btn main full" href="shortcuts://run-shortcut?name=Traduzir">${ic('translate', 1)} Abrir o Traduzir</a></div>
        <p class="note">Configurar uma vez em cada iPhone: app <b>Atalhos</b> → + → “Abrir App” → escolher <b>Traduzir</b> → nomear o atalho exatamente <b>Traduzir</b>. No Traduzir, baixem Japonês e Português para funcionar sem internet.</p></div>
      <div class="card"><h3>${ic('image', 1)} Traduzir uma foto</h3><p class="small">Tirem a foto aqui e segurem o dedo sobre o texto japonês; escolham “Traduzir” no menu do iPhone.</p>
        <label class="btn full" for="shot">${ic('camera', 1)} Fotografar placa ou cardápio</label><input id="shot" class="sr" type="file" accept="image/*" capture="environment"><img id="shotImg" alt="Foto para traduzir" hidden style="width:100%;border-radius:16px;margin-top:12px"></div>
      <div class="sec"><h2>Escrever e mostrar</h2></div>
      <div class="card"><div class="seg" style="margin:0"><button data-dir="pt|ja" class="on">Português → Japonês</button><button data-dir="ja|pt">Japonês → Português</button></div>
        <label for="src">Texto</label><textarea id="src" placeholder="Ex.: vocês têm este modelo em outra cor?"></textarea>
        <div class="row"><button class="btn main full" data-translate>${ic('translate', 1)} Traduzir</button></div><div id="out" aria-live="polite"></div>
        <p class="mut small" style="margin-top:10px">Tradução automática pela internet; o texto é enviado ao serviço de tradução. Não digitem dados pessoais. Frases curtas funcionam melhor.</p></div></div>`;
  },

  frases() {
    const g = DATA.phrases.find(x => x.k === phraseCat);
    return `${head('Frases em japonês', 'Toque na frase para mostrar em tela cheia', `<div class="chips" style="margin:0 -18px -12px">${DATA.phrases.map(x => `<button data-ph="${x.k}" class="${x.k === phraseCat ? 'on' : ''}">${ic(x.i)} ${x.t}</button>`).join('')}</div>`)}
      <div class="pad" style="padding-top:14px">${g.l.map(([pt, ja, ro]) => `<div class="phrase"><button class="txt" data-big="${esc(ja)}" data-pt="${esc(pt)}"><b>${esc(pt)}</b><span class="ja" lang="ja">${esc(ja)}</span><small>${esc(ro)}</small></button><button class="say" data-say="${esc(ja)}" aria-label="Ouvir ${esc(pt)}">${ic('speaker-high', 1)}</button></div>`).join('')}</div>`;
  },

  moeda() {
    return `${head('Conversor', '<span id="rateInfo">Buscando cotação…</span>')}<div class="pad">
      <div class="card money" style="margin-top:14px"><div class="seg" style="margin:0 0 12px"><button data-money="jpy" class="on">Iene → Real</button><button data-money="brl">Real → Iene</button></div>
        <label class="sr" for="amount">Valor</label><input id="amount" type="text" inputmode="decimal" placeholder="0" autocomplete="off"><p class="mut small" id="unit">ienes (¥)</p><output id="result">R$ 0,00</output>
        <div class="row" style="justify-content:center">${[100, 500, 1000, 3000, 10000].map(v => `<button class="btn" data-quick="${v}">¥${v.toLocaleString('pt-BR')}</button>`).join('')}</div></div>
      <div class="card"><h3>Pagando no cartão</h3><div class="switch"><span>Somar IOF e taxa do cartão</span><input id="useIof" type="checkbox" aria-label="Somar IOF" ${store.get('useIof') === '0' ? '' : 'checked'}></div>
        <div class="switch"><span>Percentual (confira no seu cartão)</span><input id="iof" type="number" step="0.1" min="0" inputmode="decimal" value="${esc(store.get('iof') || '3.5')}" aria-label="Percentual"></div>
        <div class="switch"><span>A etiqueta está sem imposto (税抜): somar 10%</span><input id="tax" type="checkbox" aria-label="Somar imposto japonês"></div></div>
      <div class="card"><h3>Vale a pena comprar?</h3><label for="br">Quanto custa o mesmo item no Brasil (R$)</label><input id="br" type="text" inputmode="decimal" placeholder="Ex.: 350"><p id="verdict" class="note" hidden></p></div>
      <div class="card"><h3>Para ter noção</h3><ul class="steps"><li>Bebida de máquina: ¥130–200</li><li>Onigiri no konbini: ¥150–250</li><li>Ramen: ¥1.000–1.500</li><li>Almoço com wagyu: ¥3.000–8.000</li></ul><p class="mut small">Faixas aproximadas.</p></div></div>`;
  },
};

function groupPage(title, sub, groups, extra = '') {
  return `${head(title, sub, `<div style="margin:0 -18px -12px">${groupsChips(groups)}</div>`)}<div class="pad list">${extra}
    ${groups.map(g => `<section><div class="grp" id="g-${g.k}"><span class="ic">${ic(g.i, 1)}</span><div><h2>${g.t}</h2>${g.d ? `<p class="mut small">${g.d}</p>` : ''}</div></div>
      ${g.ids.map(i => card(P[i], P[i].city)).join('')}
      ${g.chains.map(([n, jp, d]) => `<div class="chain"><div><b>${esc(n)}</b><span class="mut small">${esc(d)}</span></div>${ext('https://maps.apple.com/?q=' + encodeURIComponent(jp), ic('map-pin', 1) + ' Perto')}</div>`).join('')}</section>`).join('')}</div>`;
}
function listHtml(term) {
  const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), t = norm(term);
  const found = DATA.places.filter(p => norm(`${p.name} ${p.desc} ${p.city} ${p.station} ${CATS[p.cat][0]}`).includes(t));
  return ['Tóquio', 'Saitama', 'Hakone', 'Osaka', 'Kyoto', 'Nara', 'Kobe'].map(c => { const l = found.filter(p => p.city === c); return l.length ? `<div class="sec"><h2>${c}</h2></div>${l.map(p => card(p, CATS[p.cat][0])).join('')}` : ''; }).join('') || '<p class="note">Nada encontrado.</p>';
}

/* ---------- tempo ---------- */
const sky = c => c === 0 ? 'sun' : c < 4 ? 'cloud-sun' : c < 50 ? 'cloud-fog' : c < 70 ? 'cloud-rain' : c < 80 ? 'cloud-snow' : 'cloud-rain';
const weatherHtml = () => ['Tóquio', 'Osaka'].map((n, i) => `<div class="card">${ic(weather ? sky(weather[i].weather_code) : 'thermometer-simple', 1)}<div><b>${weather ? Math.round(weather[i].temperature_2m) + '°' : '–'}</b><span class="mut small">${n} agora</span></div></div>`).join('');
async function loadWeather() {
  try {
    const j = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=35.68,34.69&longitude=139.76,135.50&current=temperature_2m,weather_code')).json();
    weather = j.map(x => x.current); if ($('#weather')) $('#weather').innerHTML = weatherHtml();
  } catch {}
}

/* ---------- previsão: Agência Meteorológica do Japão (semana) + Open-Meteo (agora e horas) ---------- */
const CITIES = [['Tóquio', '130000', 35.68, 139.76], ['Osaka', '270000', 34.69, 135.50], ['Kyoto', '260000', 35.01, 135.77], ['Nara', '290000', 34.68, 135.83], ['Kobe', '280000', 34.69, 135.19]];
let wxCity = 0; const wxCache = {};
const jmaLook = code => { const c = +code, m = Math.floor(c / 100); return m === 1 ? (c === 100 ? ['sun', 'Sol'] : ['cloud-sun', 'Sol com nuvens']) : m === 2 ? ['cloud', 'Nublado'] : m === 3 ? ['cloud-rain', 'Chuva'] : ['cloud-snow', 'Neve']; };
const omLook = c => [sky(c), c === 0 ? 'Sol' : c < 4 ? 'Sol com nuvens' : c < 50 ? 'Neblina' : c < 70 ? 'Chuva' : c < 80 ? 'Neve' : 'Pancadas'];
const wear = min => min <= 3 ? 'Muito frio: casaco grosso, segunda pele térmica, gorro e luvas.' : min <= 8 ? 'Frio: casaco, blusa quente e segunda pele.' : min <= 14 ? 'Fresco: casaco leve e camadas.' : 'Agradável: camiseta e um agasalho leve.';
async function loadForecast() {
  const i = wxCity, [, code, lat, lon] = CITIES[i];
  if (wxCache[i] && Date.now() - wxCache[i].at < 18e5) return;
  const get = async u => { try { const r = await fetch(u, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; } };
  const [jma, om] = await Promise.all([
    get(`https://www.jma.go.jp/bosai/forecast/data/forecast/${code}.json`),
    get(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=Asia%2FTokyo&current=temperature_2m,apparent_temperature,weather_code&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=8`),
  ]);
  if (!jma && !om) { const old = store.get('wx' + i); wxCache[i] = old ? { ...JSON.parse(old), stale: true, at: 0 } : null; }
  else {
    const days = {};
    om?.daily.time.forEach((d, k) => days[d] = { look: omLook(om.daily.weather_code[k]), max: Math.round(om.daily.temperature_2m_max[k]), min: Math.round(om.daily.temperature_2m_min[k]), pop: om.daily.precipitation_probability_max[k], src: 'om' });
    try { // dados oficiais da JMA têm prioridade sobre o modelo
      const put = (date, o) => { const d = days[date.slice(0, 10)] ||= {}; for (const [k, v] of Object.entries(o)) if (v !== '' && v != null) d[k] = v; };
      const [w, t] = jma[1].timeSeries;
      w.timeDefines.forEach((d, k) => { const a = w.areas[0]; put(d, { look: a.weatherCodes[k] && jmaLook(a.weatherCodes[k]), pop: a.pops[k], src: 'jma' }); });
      t.timeDefines.forEach((d, k) => put(d, { min: t.areas[0].tempsMin[k], max: t.areas[0].tempsMax[k] }));
      const s = jma[0].timeSeries[0];
      s.timeDefines.slice(0, 2).forEach((d, k) => put(d, { look: jmaLook(s.areas[0].weatherCodes[k]), src: 'jma' }));
    } catch {}
    const now = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }).replace(' ', 'T').slice(0, 13);
    const start = om ? om.hourly.time.findIndex(x => x.slice(0, 13) >= now) : -1;
    const hours = start < 0 ? [] : om.hourly.time.slice(start, start + 24).map((x, k) => ({ h: x.slice(11, 13), t: Math.round(om.hourly.temperature_2m[start + k]), i: sky(om.hourly.weather_code[start + k]), p: om.hourly.precipitation_probability[start + k] }));
    wxCache[i] = { at: Date.now(), now: om?.current, hours, days: Object.entries(days).filter(([d]) => d >= todayJP()).sort().slice(0, 7) };
    store.set('wx' + i, JSON.stringify(wxCache[i]));
  }
  if ($('#wx') && i === wxCity) $('#wx').innerHTML = wxHtml();
}
function wxHtml() {
  const w = wxCache[wxCity], name = CITIES[wxCity][0];
  if (w === null) return '<p class="note">Sem conexão e sem previsão salva. Conectem à internet.</p>';
  if (!w) return '<p class="note">Buscando a previsão…</p>';
  const first = w.days[0]?.[1];
  return `${w.stale ? '<p class="note">Sem internet: esta é a última previsão salva.</p>' : ''}
    ${w.now ? `<div class="wxnow">${ic(sky(w.now.weather_code), 1)}<div><strong>${Math.round(w.now.temperature_2m)}°</strong><span>${name} agora · sensação ${Math.round(w.now.apparent_temperature)}°</span></div></div>` : ''}
    ${first?.min != null ? `<p class="note">${ic('coat-hanger', 1)} ${wear(+first.min)}</p>` : ''}
    ${w.hours.length ? `<div class="sec"><h2>Próximas 24 horas</h2></div><div class="scroll">${w.hours.map(h => `<div class="hour"><small>${h.h}h</small>${ic(h.i, 1)}<b>${h.t}°</b><small>${h.p ?? 0}%</small></div>`).join('')}</div>` : ''}
    <div class="sec"><h2>7 dias</h2></div><div class="card">${w.days.map(([d, x]) => `<div class="wxday"><span><b>${dt(d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</b><small>${d.slice(8)}/${d.slice(5, 7)}</small></span>${ic(x.look?.[0] || 'cloud', 1)}<span class="lbl">${x.look?.[1] || '–'}<small>${ic('drop')} ${x.pop ?? '–'}%${x.src === 'jma' ? ' · JMA' : ''}</small></span><span class="t"><b>${x.max ?? '–'}°</b><small>${x.min ?? '–'}°</small></span></div>`).join('')}</div>
    <p class="mut small">Os 7 dias marcados com JMA vêm da Agência Meteorológica do Japão; o “agora” e as horas vêm do Open-Meteo. A previsão só alcança uma semana: os dias da viagem aparecem quando estiverem a até 7 dias.</p>
    <div class="row">${ext('https://weathernews.jp/app/', 'App Weathernews')}${ext('https://tenki.jp/', 'tenki.jp')}${ext('https://www.jma.go.jp/bosai/map.html#5/34.5/137/&elem=hrpns&contents=nowc', 'Radar de chuva (JMA)')}</div>`;
}

/* ---------- índice do Fuji: estimativa de manhã (7h–11h) a partir da previsão de nuvens ---------- */
let fuji = null;
async function loadFuji() {
  if (fuji && Date.now() - fuji.at < 18e5) return;
  try {
    const u = 'https://api.open-meteo.com/v1/forecast?latitude=35.3606,35.2440&longitude=138.7274,139.0200&timezone=Asia%2FTokyo&forecast_days=16&hourly=cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation';
    const [peak, hakone] = await (await fetch(u, { cache: 'no-store' })).json();
    const days = {};
    peak.hourly.time.forEach((t, i) => {
      const h = +t.slice(11, 13), P1 = peak.hourly, H = hakone.hourly;
      if (h < 7 || h > 11 || H.cloud_cover_low[i] == null || P1.cloud_cover_mid[i] == null) return;
      // nuvem baixa em Hakone e média sobre o Fuji escondem a montanha; nuvem alta atrapalha pouco
      const cover = 1 - (1 - H.cloud_cover_low[i] / 100) * (1 - P1.cloud_cover_mid[i] / 100) * (1 - .25 * P1.cloud_cover_high[i] / 100);
      (days[t.slice(0, 10)] ||= []).push(H.precipitation[i] > .1 ? 0 : 100 * (1 - cover));
    });
    fuji = { at: Date.now(), days: Object.entries(days).filter(([d]) => d >= todayJP()).map(([d, v]) => [d, Math.round(v.reduce((a, b) => a + b, 0) / v.length)]) };
  } catch { fuji = { at: 0, days: null }; }
  if ($('#wx') && wxCity === 'fuji') $('#wx').innerHTML = fujiHtml();
}
function fujiHtml() {
  if (!fuji) return '<p class="note">Calculando a visibilidade…</p>';
  if (!fuji.days) return '<p class="note">Sem conexão. Tentem de novo com internet.</p>';
  const grade = v => v >= 70 ? ['good', 'Boa chance'] : v >= 40 ? ['mid', 'Talvez'] : ['bad', 'Difícil'];
  return `<p class="note">${ic('mountains', 1)} Chance de ver o Fuji de manhã, de Hakone. É uma estimativa pelas nuvens previstas, não uma garantia. Quanto mais longe a data, menos confiável: decidam na véspera.</p>
    <div class="card">${fuji.days.map(([d, v]) => `<div class="fuji ${grade(v)[0]}"><span><b>${dt(d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')} ${d.slice(8)}/${d.slice(5, 7)}</b>${['2027-01-19', '2027-01-20'].includes(d) ? '<small>opção do roteiro</small>' : ''}</span><i class="bar"><i style="width:${v}%"></i></i><em>${grade(v)[1]} · ${v}%</em></div>`).join('')}</div>
    <div class="row">${ext('https://isfujivisible.com/', 'O Fuji está visível agora?')}<button class="btn" data-goday="2027-01-19">Ver plano Hakone</button></div>`;
}

/* ---------- moeda ---------- */
let moneyDir = 'jpy';
async function loadRate() {
  const sources = [
    ['https://economia.awesomeapi.com.br/json/last/JPY-BRL', j => ({ v: +j.JPYBRL.bid, src: 'AwesomeAPI' })],
    ['https://open.er-api.com/v6/latest/JPY', j => ({ v: j.rates.BRL, src: 'ExchangeRate-API' })],
  ];
  for (const [url, read] of sources) try {
    const r = read(await (await fetch(url, { cache: 'no-store' })).json());
    if (r.v > 0) { rate = { ...r, saved: Date.now() }; store.set('rate', JSON.stringify(rate)); break; }
  } catch {}
  calc();
}
const num = s => { s = String(s).trim().replace(/[^\d.,]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return parseFloat(s) || 0; };
const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function calc() {
  if (!$('#amount')) return;
  if (!rate) { $('#rateInfo').textContent = 'Sem cotação. Conecte à internet.'; return; }
  const fresh = Date.now() - rate.saved < 6e5;
  $('#rateInfo').textContent = `¥1.000 = ${brl(rate.v * 1000)} · ${rate.src}${fresh ? '' : ' · salva em ' + new Date(rate.saved).toLocaleDateString('pt-BR')}`;
  const fee = ($('#useIof').checked ? 1 + num($('#iof').value) / 100 : 1), tax = $('#tax').checked ? 1.1 : 1, v = num($('#amount').value);
  const total = moneyDir === 'jpy' ? v * tax * rate.v * fee : v / (rate.v * fee * tax);
  $('#unit').textContent = moneyDir === 'jpy' ? 'ienes (¥)' : 'reais (R$)';
  $('#result').textContent = moneyDir === 'jpy' ? brl(total) : '¥ ' + Math.round(total).toLocaleString('pt-BR');
  const br = num($('#br').value), verdict = $('#verdict');
  verdict.hidden = !(br && v && moneyDir === 'jpy');
  if (!verdict.hidden) { const diff = Math.round((1 - total / br) * 100); verdict.textContent = diff > 0 ? `Vale a pena: ${diff}% mais barato que no Brasil (economia de ${brl(br - total)}).` : `No Brasil sai igual ou mais barato (${-diff}% de diferença).`; }
}

/* ---------- tradutor e voz ---------- */
let trDir = 'pt|ja';
async function translate() {
  const text = $('#src').value.trim(), [from, to] = trDir.split('|'), out = $('#out');
  if (!text) return;
  out.innerHTML = '<p class="note">Traduzindo…</p>';
  let res = '';
  try { const j = await (await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(text)}`)).json(); res = j[0].map(x => x[0]).join(''); } catch {}
  if (!res) try { const j = await (await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|${to}`)).json(); if (j.responseStatus == 200) res = j.responseData.translatedText; } catch {}
  const g = ext(`https://translate.google.com/?sl=${from}&tl=${to}&op=translate&text=${encodeURIComponent(text)}`, 'Abrir no Google Tradutor');
  out.innerHTML = res ? `<div class="jpcard" lang="${to}">${esc(res)}</div><div class="row">${to === 'ja' ? `<button class="btn main" data-big="${esc(res)}" data-pt="${esc(text)}">${ic('arrows-out', 1)} Mostrar grande</button><button class="btn" data-say="${esc(res)}">${ic('speaker-high', 1)} Ouvir</button>` : ''}<button class="btn" data-copy="${esc(res)}">${ic('copy')} Copiar</button>${g}</div>`
    : `<p class="note">Não consegui traduzir agora. Verifiquem a internet.</p><div class="row">${g}</div>`;
}
function say(text) {
  if (!('speechSynthesis' in window)) return alert('Este aparelho não lê em voz alta.');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.rate = .85; speechSynthesis.speak(u);
}
function big(ja, pt) {
  $('#big').innerHTML = `<div class="in"><p>${esc(pt)}</p><p class="ja" lang="ja">${esc(ja)}</p><button class="btn main" data-say="${esc(ja)}">${ic('speaker-high', 1)} Ouvir</button><button class="btn" data-close>Fechar</button></div>`;
  $('#big').showModal();
}

/* ---------- mapa ---------- */
function ensureMap() {
  if (map) return;
  map = L.map('map', { zoomControl: false }).setView([35.67, 139.76], 12);
  map.attributionControl.addAttribution('© OpenStreetMap · OpenFreeMap');
  L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/liberty' }).addTo(map);
  layer = L.layerGroup().addTo(map);
  map.on('locationfound', e => { meMarker?.remove(); meMarker = L.marker(e.latlng, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18] }) }).addTo(map); });
  map.on('locationerror', () => alert('Não consegui acessar a localização. Libere em Ajustes > Privacidade > Localização.'));
  let t;
  $('#rail').addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => {
    const r = $('#rail'); if (!r.children.length) return;
    const el = [...r.children].reduce((a, b) => Math.abs(b.offsetLeft - r.scrollLeft - 16) < Math.abs(a.offsetLeft - r.scrollLeft - 16) ? b : a);
    const p = P[el.dataset.id]; if (p) map.panTo([p.lat, p.lng]);
  }, 180); }, { passive: true });
}
const marker = (p, label) => L.marker([p.lat, p.lng], {
  title: p.name,
  icon: L.divIcon({ className: '', iconSize: [36, 36], iconAnchor: [18, 40], html: `<div class="pin" style="--c:${CATS[p.cat][2]}">${label ? `<b>${label}</b>` : `<span class="em" aria-hidden="true">${CATS[p.cat][4]}</span>`}</div>` }),
}).on('click', () => sheet(p.id));
function renderMap() {
  ensureMap(); layer.clearLayers(); map.invalidateSize();
  $('#cats').innerHTML = (dayOnMap ? `<button class="on" data-c="day">${ic('x')} Dia ${dayOnMap.date.slice(8)}</button>` : '') + Object.entries(CATS).map(([k, c]) => `<button data-c="${k}" class="${!dayOnMap && k === cat ? 'on' : ''}"><span aria-hidden="true">${c[4]}</span> ${c[0]}</button>`).join('');
  let pts;
  if (dayOnMap) {
    pts = dayOnMap.stops.map(s => P[s[0]]);
    pts.forEach((p, i) => marker(p, i + 1).addTo(layer));
    L.polyline(pts.map(p => [p.lat, p.lng]), { color: '#c13526', weight: 3, dashArray: '6 8' }).addTo(layer);
  } else {
    pts = DATA.places.filter(p => cat === 'all' || p.cat === cat);
    pts.forEach(p => marker(p).addTo(layer));
  }
  $('#rail').innerHTML = pts.map((p, i) => card(p, dayOnMap ? `${i + 1} · ${CATS[p.cat][0]}` : `${CATS[p.cat][0]} · ${p.city}`)).join('');
  $('#rail').scrollLeft = 0;
  const fit = !dayOnMap && cat === 'all' ? pts.filter(p => p.city === 'Tóquio' && p.cat !== 'transporte' && p.cat !== 'aeroporto' && p.id !== 'disneysea') : pts;
  if (fit.length) map.fitBounds(fit.map(p => [p.lat, p.lng]), { paddingTopLeft: [40, 90], paddingBottomRight: [40, 200], maxZoom: 16, animate: false });
  syncTools(); if (stOn || lnOn) ensureRail().then(paintRail);
}

/* ---------- estações e linhas no mapa (opcional, desligado por padrão) ---------- */
const KEY_LINES = new Set(['JR Yamanote', 'Ginza', 'Marunouchi', 'Toei Asakusa', 'Toei Oedo', 'Yurikamome', 'Rinkai', 'Tokyo Monorail', 'JR Chuo (rápida)', 'Keikyu Aeroporto', 'Narita Express', 'Keisei Sky Access', 'Shinkansen Tokaido (Nozomi)', 'Osaka Metro Midosuji', 'JR Osaka Loop', 'JR Kyoto/Kobe (rápida especial)', 'Kyoto Karasuma', 'Kintetsu Nara (expresso Nara–Namba–Kobe)']);
let stOn = store.get('stOn') === '1', lnOn = store.get('lnOn') === '1', stLayer, lnLayer, stTier, stOrder, lnPolys = [], railReady = false;
async function ensureRail() {
  await loadRouter(); if (!map || railReady) return;
  lnLayer = L.layerGroup().addTo(map); stLayer = L.layerGroup().addTo(map);
  // importância: 0 = grandes baldeações (4+ linhas), 1 = 3 linhas ou perto de hotel/lugar do roteiro, 2 = 2 linhas, 3 = as demais
  const near = new Set(DATA.places.map(p => RT.nearest(p.lat, p.lng, 1)).filter(Boolean).map(n => n.s.id));
  stTier = RT.ST.map(s => { const n = new Set(RT.linesAt(s.id).map(l => l.name)).size; return n >= 4 ? 0 : (n >= 3 || near.has(s.id)) ? 1 : n >= 2 ? 2 : 3; });
  stOrder = RT.ST.map(s => s.id).sort((x, y) => stTier[x] - stTier[y]);
  map.on('moveend', () => { if (route() === 'mapa') paintRail(); });
  railReady = true;
}
function paintRail() {
  if (!railReady) return;
  const z = map.getZoom();
  // linhas: as principais sempre; as demais só com zoom
  lnLayer.clearLayers(); lnPolys = [];
  if (lnOn) for (const Ln of RT.LN) {
    const pts = Ln.seq.map(i => [RT.ST[i].lat, RT.ST[i].lon]); if (pts.length < 2) continue; if (Ln.loop) pts.push(pts[0]);
    const key = KEY_LINES.has(Ln.name), pl = L.polyline(pts, { color: Ln.color, weight: key ? 3.5 : 2.5, opacity: key || z >= 14 ? (key ? .6 : .45) : 0, interactive: false, lineJoin: 'round' }).addTo(lnLayer);
    lnPolys.push([pl, key]);
  }
  stLayer.clearLayers();
  if (!stOn) return;
  const b = map.getBounds().pad(.15), min = [10.5, 13, 14, 15], rad = [8, 7, 6, 5], lab = [11.5, 13.5, 14.5, 15.5];
  let n = 0;
  for (const id of stOrder) {
    const t = stTier[id], s = RT.ST[id]; if (z < min[t] || !b.contains([s.lat, s.lon])) continue;
    if (++n > 230) break;
    const col = RT.linesAt(id)[0]?.color || '#26366b';
    const m = L.circleMarker([s.lat, s.lon], { radius: rad[t], color: col, weight: t === 0 ? 4 : 3, fillColor: '#fff', fillOpacity: 1, bubblingMouseEvents: false }).addTo(stLayer).on('click', () => stationSheet(id));
    if (z >= lab[t]) m.bindTooltip(esc(stName(s)), { permanent: true, direction: 'right', offset: [rad[t], 0], className: 'stl', opacity: 1 });
  }
}
function syncTools() { $$('#maptools button').forEach(b => { const on = b.dataset.tool === 'st' ? stOn : lnOn; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
async function toggleTool(k) {
  if (k === 'st') { stOn = !stOn; store.set('stOn', stOn ? '1' : '0'); } else { lnOn = !lnOn; store.set('lnOn', lnOn ? '1' : '0'); }
  syncTools(); await ensureRail(); paintRail();
}
function stationSheet(id) {
  const s = RT.ST[id], ls = [...new Map(RT.linesAt(id).map(l => [l.name, l])).values()];
  show('<button class="round close" data-close aria-label="Fechar">' + ic('x') + '</button><div class="body"><p class="mut small"><span aria-hidden="true">🚉</span> Estação</p><h2>' + esc(stName(s)) + '</h2><p class="mut" lang="ja">' + esc(s.ja || '') + '</p>'
    + '<div class="sec"><h2>Linhas</h2></div>' + ls.map(l => '<div class="st-ln">' + badge(l.id) + '<span>' + esc(l.name) + '</span></div>').join('')
    + '<div class="row"><button type="button" class="btn main" data-st-from="' + id + '">' + ic('sign-out', 1) + ' Sair daqui</button><button type="button" class="btn" data-st-to="' + id + '">' + ic('flag-checkered', 1) + ' Chegar aqui</button></div>'
    + '<div class="row">' + ext('https://maps.apple.com/?ll=' + s.lat + ',' + s.lon + '&q=' + encodeURIComponent(stName(s) + ' Station'), ic('map-pin', 1) + ' Apple Maps') + '</div>'
    + '<p class="note">As posições vêm do OpenStreetMap e as linhas no mapa são esquemáticas, ligando as estações em linha reta. Para achar a saída, sigam as placas amarelas <b>出口</b>.</p></div>');
}


/* ---------- por linhas: de uma linha para outra, com diagrama próprio ---------- */
let lnFrom = null, lnTo = null, lnFromSt = null, lnToSt = null, lnOpt = 0, lnOpts = [], lnCity = 'tokyo', lnG, lnPickKind = 'from', lnHubs = null;
const LN_BOX = { tokyo: [[35.5, 139.5], [35.82, 139.95]], kansai: [[34.55, 135.1], [35.1, 135.9]] };
const LN_CITIES = [['tokyo', 'Tóquio'], ['kansai', 'Osaka · Kyoto · Kobe']];
const lnLine = id => RT.LL.find(l => l.id === id);
const lnSt = s => esc(stName(RT.ST[s]));
function linesUi() {
  loadRouter().then(() => { if (route() === 'metro' && metroTab === 'linhas') { lnRefresh(); initLineMap(); } });
  return '<div id="lnTop"></div><div id="lnOut" aria-live="polite"><p class="small" style="text-align:center;margin:18px 0">Carregando as linhas…</p></div>'
    + '<div class="sec"><h2>Diagrama</h2></div><div class="seg" id="lnSeg" style="margin:0"></div><div id="lnmap" role="img" aria-label="Diagrama das linhas de metrô e trem"></div>'
    + '<p class="small" style="margin-top:8px">Toquem numa linha do diagrama para escolhê-la. Ele é esquemático: liga as estações em linha reta.</p>';
}
const lnPick = (k, id, st) => {
  const L = id != null ? lnLine(id) : null;
  return '<button type="button" class="lpick" data-lpick="' + k + '">' + (L ? badge(id) + '<span><b>' + esc(L.name) + '</b></span>' : '<span class="mut">Escolher a linha</span>') + ic('caret-down') + '</button>'
    + (L ? '<select id="lnSt_' + k + '" aria-label="Estação (opcional)"><option value="">Estação (opcional)</option>' + L.seq.map(s => '<option value="' + s + '"' + (st === s ? ' selected' : '') + '>' + lnSt(s) + '</option>').join('') + '</select>' : '');
};
const lnTopHtml = () => '<div class="card rt"><label>Estou na linha</label>' + lnPick('from', lnFrom, lnFromSt)
  + '<div class="swaprow"><button type="button" class="swap" data-lswap aria-label="Inverter as linhas">' + ic('arrows-down-up') + '<span>Inverter</span></button></div>'
  + '<label>Quero chegar na linha</label>' + lnPick('to', lnTo, lnToSt)
  + (lnFrom != null || lnTo != null ? '<div class="swaprow"><button type="button" class="swap" data-lclear>' + ic('x') + '<span>Limpar</span></button></div>' : '') + '</div>';
function lnOptHtml(o, i) {
  const chain = o.lines.map((c, j) => (j ? ic('caret-right') : '') + badge(c)).join(''), known = o.total != null;
  const head = '<div class="lhead"><div class="lchain">' + chain + '</div><div><b>' + (o.changes === 1 ? '1 baldeação' : o.changes + ' baldeações') + '</b>' + (known ? ' · ~' + o.total + ' min' : '') + '</div></div>';
  if (i !== lnOpt) return '<button type="button" class="card lopt" data-lopt="' + i + '">' + head + '<span class="small mut">Trocas em ' + o.xfers.map(x => lnSt(x.at)).join(' e ') + '</span></button>';
  const k = o.lines.length - 1; let h = '<div class="card lopt on">' + head + '<ol class="rt-steps">';
  o.rides.forEach((r, j) => {
    const L = lnLine(r.line);
    h += '<li class="ride" style="--lc:' + L.color + '"><span class="rt-ic">' + badge(r.line) + '</span><div><div class="rt-line">' + esc(L.name) + '</div>'
      + (r.from != null ? 'Embarquem em <b>' + lnSt(r.from) + '</b>' : j === 0 ? 'Embarquem nesta linha' : 'Peguem esta linha') + (r.toward != null ? ', ' + (L.loop ? 'sentido' : 'rumo a') + ' <b>' + lnSt(r.toward) + '</b>' : '') + (r.min != null ? ' (~' + r.min + ' min)' : '') + '.'
      + (j === k ? (r.to != null ? '<div class="rt-out">' + ic('sign-out') + ' <span>Desçam em <b>' + lnSt(r.to) + '</b></span></div>' : '') : '') + '</div></li>';
    if (j < k) {
      const x = o.xfers[j], free = (j === 0 && lnFromSt == null) || (j === k - 1 && lnToSt == null);
      h += '<li class="xfer"><span class="rt-ic">' + ic('arrows-left-right', 1) + '</span><div>Baldeação em <b>' + lnSt(x.at) + '</b>' + (x.walk ? ': caminhem ~' + x.walk + ' min até <b>' + lnSt(x.to) + '</b>' : '') + ', para a <b>' + esc(lnLine(x.into).name) + '</b>.'
        + (free && x.alts.length ? '<div class="small mut">Também dá para trocar em: ' + x.alts.map(lnSt).join(', ') + '.</div>' : '') + '</div></li>';
    }
  });
  h += '</ol>' + (lnFromSt != null && lnToSt != null ? '<div class="row"><button type="button" class="btn main" data-lgo>' + ic('list-numbers', 1) + ' Ver estação a estação</button></div>' : '<p class="small mut" style="margin-top:8px">Escolham também as estações (campos acima) para eu calcular o tempo e o sentido.</p>') + '</div>';
  return h;
}
function lnResults() {
  lnOpts = [];
  if (lnFrom == null || lnTo == null) return '<div class="card"><p class="small">Escolham a linha em que estão e a linha aonde querem chegar. Mostro quais linhas pegar e onde fazer cada baldeação, e desenho o caminho no diagrama.</p></div>';
  if (lnFrom === lnTo) return '<div class="card"><p class="small">É a mesma linha. Para ir de uma estação a outra, usem a aba <b>Trajeto</b>.</p></div>';
  lnOpts = RT.lineRoutes(lnFrom, lnTo, lnFromSt, lnToSt);
  if (!lnOpts.length) return '<div class="card"><p><b>Não achei ligação por trilhos entre essas duas linhas.</b></p><p class="small">Podem estar em regiões diferentes ou fora das linhas que carreguei. Experimentem pela aba Trajeto, com os nomes das estações.</p></div>';
  if (lnOpt >= lnOpts.length) lnOpt = 0;
  return lnOpts.map(lnOptHtml).join('') + '<p class="small rt-note">Tempos estimados, sem esperar o trem, com a caminhada das baldeações. Quando houver trens expressos, as placas da plataforma mandam mais que este roteiro. Linhas e estações vêm do OpenStreetMap.</p>';
}
function lnRefresh(noFit) {
  if (!RT || !$('#lnTop')) return;
  $('#lnTop').innerHTML = lnTopHtml(); $('#lnOut').innerHTML = lnResults();
  $('#lnSeg').innerHTML = LN_CITIES.map(([k, t]) => '<button type="button" data-lcity="' + k + '" class="' + (lnCity === k ? 'on' : '') + '">' + t + '</button>').join('');
  lnDraw(); if (!noFit) lnFit();
}
function openLinePicker(k) {
  lnPickKind = k;
  show('<button class="round close" data-close aria-label="Fechar">' + ic('x') + '</button><div class="body"><h2>' + (k === 'from' ? 'Estou na linha' : 'Quero chegar na linha') + '</h2><div style="margin-top:12px"><input id="lnQ" type="search" placeholder="Buscar (ex.: Ginza, Yamanote, Midosuji)" aria-label="Buscar linha" autocomplete="off"></div><div id="lnList">' + lnListHtml('') + '</div></div>');
}
function lnListHtml(q) {
  const f = norm(q), ord = { metro: 0, jr: 1, jrr: 1, jrx: 2, mono: 3, priv: 4, privx: 4, shin: 5 };
  return [['tokyo', 'Tóquio'], ['kansai', 'Osaka · Kyoto · Nara · Kobe'], ['shin', 'Longa distância']].map(([g, title]) => {
    const items = RT.LL.filter(l => l.city === g && (!f || norm(l.name).includes(f))).sort((a, b) => (ord[a.type] ?? 9) - (ord[b.type] ?? 9) || a.name.localeCompare(b.name));
    return items.length ? '<div class="sec"><h2>' + title + '</h2></div>' + items.map(l => '<button type="button" class="lrow" data-lsel="' + l.id + '">' + badge(l.id) + '<span>' + esc(l.name) + '</span></button>').join('') : '';
  }).join('') || '<p class="note">Nenhuma linha encontrada.</p>';
}
function lnChoose(k, id) {
  if (k === 'from') { lnFrom = id; lnFromSt = null; } else { lnTo = id; lnToSt = null; }
  const c = lnLine(id).city; if (c !== 'shin') lnCity = c;
  lnOpt = 0; lnRefresh();
}
function lnTap(c) { // toque numa linha do diagrama: primeiro a de saída, depois a de chegada
  if (lnFrom == null) lnChoose('from', c); else if (lnTo == null && c !== lnFrom) lnChoose('to', c); else { lnTo = null; lnToSt = null; lnChoose('from', c); }
}
function initLineMap() {
  const el = $('#lnmap'); if (!el) return;
  loadRouter().then(() => {
    if (!el.isConnected || metroMap) return;
    metroMap = L.map(el, { zoomControl: false, attributionControl: false, zoomSnap: .25, minZoom: 6, maxZoom: 15 });
    lnG = L.layerGroup().addTo(metroMap);
    metroMap.on('zoomend', lnDraw);
    lnRefresh();
  });
}
function lnDraw() {
  if (!metroMap || !lnG || !RT) return;
  lnG.clearLayers();
  const opt = lnOpts[lnOpt], chosen = new Set(opt ? opt.lines : [lnFrom, lnTo].filter(x => x != null)), z = metroMap.getZoom(), groups = new Map();
  for (const Ln of RT.LN) {
    const pts = Ln.seq.map(i => [RT.ST[i].lat, RT.ST[i].lon]); if (pts.length < 2) continue; if (Ln.loop) pts.push(pts[0]);
    const c = RT.canon[Ln.id]; (groups.get(c) || groups.set(c, []).get(c)).push({ pts, color: Ln.color });
  }
  for (const [c, arr] of groups) for (const x of arr) L.polyline(x.pts, { color: '#000', weight: 22, opacity: 0, bubblingMouseEvents: false }).on('click', () => lnTap(c)).addTo(lnG);
  for (const [c, arr] of groups) if (!chosen.has(c)) for (const x of arr) L.polyline(x.pts, { color: x.color, weight: 2.5, opacity: chosen.size ? .25 : .65, interactive: false }).addTo(lnG);
  for (const c of chosen) for (const x of groups.get(c) || []) {
    L.polyline(x.pts, { color: '#fff', weight: 10, opacity: .95, interactive: false }).addTo(lnG);
    L.polyline(x.pts, { color: x.color, weight: 6, opacity: 1, interactive: false }).addTo(lnG);
  }
  const dot = (s, o, label, cls) => { const m = L.circleMarker([RT.ST[s].lat, RT.ST[s].lon], Object.assign({ fillColor: '#fff', fillOpacity: 1, interactive: false }, o)).addTo(lnG); if (label) m.bindTooltip(esc(stName(RT.ST[s])), { permanent: true, direction: 'right', offset: [o.radius + 2, 0], className: 'stl ' + (cls || ''), opacity: 1 }); };
  // estações das linhas escolhidas, só com zoom
  if (z >= 12.5) for (const c of chosen) for (const s of lnLine(c).seq) dot(s, { radius: 3.5, color: lnLine(c).color, weight: 2 }, z >= 13.5);
  // grandes baldeações como referência
  lnHubs ||= RT.ST.filter(s => new Set(RT.linesAt(s.id).map(l => l.name)).size >= 4).map(s => s.id);
  const mark = new Set(opt ? opt.xfers.flatMap(x => [x.at, x.to]) : []);
  for (const s of lnHubs) if (!mark.has(s) && RT.ST[s].lat > 0) dot(s, { radius: 5, color: '#59606f', weight: 2 }, z >= 11.5);
  if (opt) {
    opt.xfers.forEach(x => { dot(x.at, { radius: 9, color: '#171b28', weight: 4 }, true, 'stl-x'); if (x.to !== x.at) dot(x.to, { radius: 9, color: '#171b28', weight: 4 }, true, 'stl-x'); });
    if (lnFromSt != null) dot(lnFromSt, { radius: 9, color: '#2f9e44', weight: 5 }, true, 'stl-x');
    if (lnToSt != null) dot(lnToSt, { radius: 9, color: '#c13526', weight: 5 }, true, 'stl-x');
  }
}
function lnFit() {
  if (!metroMap) return;
  const opt = lnOpts[lnOpt], box = LN_BOX[lnCity] || LN_BOX.tokyo;
  const pts = opt ? [...opt.xfers.flatMap(x => [x.at, x.to]), lnFromSt, lnToSt].filter(s => s != null).map(s => [RT.ST[s].lat, RT.ST[s].lon]) : [];
  if (pts.length > 1 && new Set(pts.map(String)).size > 1) metroMap.fitBounds(pts, { padding: [50, 50], maxZoom: 13, animate: false });
  else if (pts.length) metroMap.setView(pts[0], 12.5, { animate: false });
  else metroMap.fitBounds(box, { animate: false });
}

/* ---------- planejador de trajeto ---------- */
const metroTips = () => `<div class="card" style="margin-top:14px"><h3>Como se orientar</h3><ul class="steps"><li>Cada linha tem uma cor e uma letra; cada estação, um número (Asakusa = G19).</li><li>Sigam as placas amarelas 出口 para achar a saída e confiram o número antes de subir.</li><li>Encostem o Suica do iPhone na catraca na entrada e na saída.</li><li>JR, Yurikamome e Rinkai não são metrô: têm catracas próprias, mas o Suica funciona.</li></ul></div>`;
let RT = null, rLoading = null, rSug = { from: [], to: [] };
const loadRouter = () => RT ? Promise.resolve(RT) : (rLoading ||= fetch('metro-graph.json').then(r => r.json()).then(g => (RT = buildRouter(g))));
const stName = s => s.en || s.ja, lineTxt = l => RT.LN[l].name;
const lum = hex => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const badge = l => { const L = RT.LN[l], fg = lum(L.color) > .35 ? '#1a1a1a' : '#fff'; return '<span class="rt-badge" style="background:' + L.color + ';color:' + fg + '">' + (L.code.length > 4 ? ic('train-simple', 1) : esc(L.code)) + '</span>'; };
const walkTxt = km => km < .1 ? 'ao lado' : km < 1 ? '~' + Math.round(km * 1000 / 10) * 10 + ' m a pé' : '~' + km.toFixed(1).replace('.', ',') + ' km a pé';
const pickStation = (kind, item) => { if (kind === 'from') rFrom = item; else rTo = item; };
function suggest(q) {
  if (!RT) return [];
  const out = RT.search(q, 5).map(s => ({ sid: s.id, label: stName(s), sub: s.ja + ' · ' + [...new Set(RT.linesAt(s.id).map(l => l.name))].slice(0, 3).join(', ') }));
  const nq = norm(q);
  if (nq.length >= 2) for (const p of DATA.places) {
    if (out.length >= 9) break;
    if (!norm(p.name).includes(nq)) continue;
    const n = RT.nearest(p.lat, p.lng); if (!n) continue;
    out.push({ sid: n.s.id, label: p.name, place: p, km: n.km, sub: 'Lugar · estação ' + stName(n.s) + ', ' + walkTxt(n.km) });
  }
  return out;
}
const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function showSug(kind, q) {
  const box = $('#sug' + (kind === 'from' ? 'From' : 'To')); if (!box) return;
  rSug[kind] = q.trim().length >= 2 ? suggest(q) : [];
  box.innerHTML = rSug[kind].map((x, i) => '<button type="button" data-pick="' + kind + ':' + i + '"><b>' + esc(x.label) + '</b><span>' + esc(x.sub) + '</span></button>').join('') || (q.trim().length >= 2 ? '<p class="small">Não achei. Tentem o nome em inglês (ex.: Asakusa, Shinjuku) ou em japonês.</p>' : '');
}
function routeUi() {
  loadRouter().then(() => { if (route() === 'metro' && metroTab === 'rota') updateRoute(); });
  const hotels = DATA.places.filter(p => p.cat === 'hotel').slice(0, 4);
  return '<div class="card rt"><label for="rFrom">De onde vocês saem</label><div class="fld"><input id="rFrom" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Estação ou lugar (ex.: Ariake)" value="' + esc(rFrom?.label || '') + '"><button type="button" data-gps aria-label="Usar minha localização">' + ic('crosshair') + '</button></div><div id="sugFrom" class="sug"></div>'
    + '<div class="swaprow"><button type="button" class="swap" data-swap aria-label="Inverter origem e destino">' + ic('arrows-down-up') + '<span>Inverter</span></button></div>'
    + '<label for="rTo">Para onde vão</label><div class="fld"><input id="rTo" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Estação ou lugar (ex.: Asakusa)" value="' + esc(rTo?.label || '') + '"></div><div id="sugTo" class="sug"></div>'
    + (hotels.length ? '<p class="small" style="margin-top:12px">Atalhos: toque para usar o hotel</p><div class="rt-chips">' + hotels.map(h => '<button type="button" data-chip="' + esc(h.id) + '">' + ic('bed') + esc(h.name) + '</button>').join('') + '</div>' : '')
    + '</div><div id="rOut" aria-live="polite">' + routeHtml() + '</div>';
}
function routeHtml() {
  if (!RT) return '<p class="small" style="text-align:center;margin:18px 0">Carregando as linhas…</p>';
  if (!rFrom || !rTo) return '<div class="card"><p class="small">Escolham a origem e o destino. Mostro as estações, as baldeações e onde descer. Funciona sem internet depois da primeira abertura.</p></div>';
  if (rFrom.sid === rTo.sid) return '<div class="card"><p class="small">Origem e destino ficam na mesma estação.</p></div>';
  const r = RT.find(rFrom.sid, rTo.sid);
  if (!r) return '<div class="card"><p><b>Não achei caminho por trilhos.</b></p><p class="small">Pode ser um trecho fora das linhas que carreguei. Usem o botão do Maps abaixo.</p>' + mapsBtns() + '</div>';
  const S = RT.ST, ch = r.steps.filter(s => s.type === 'xfer').length;
  let h = '<div class="card rt-sum"><div class="big">~' + r.total + ' min</div><div class="small">' + (ch ? ch + (ch === 1 ? ' baldeação' : ' baldeações') : 'sem baldeação') + ' · ' + r.stops + (r.stops === 1 ? ' parada' : ' paradas') + '</div></div>';
  h += '<ol class="rt-steps">';
  if (rFrom.place) h += '<li class="walk"><span class="rt-ic">' + ic('person-simple-walk', 1) + '</span><div>Saiam de <b>' + esc(rFrom.label) + '</b> e andem até a estação <b>' + esc(stName(S[rFrom.sid])) + '</b> (' + walkTxt(rFrom.km) + ').</div></li>';
  for (const s of r.steps) {
    if (s.type === 'ride') {
      const a = S[s.stops[0]], b = S[s.stops.at(-1)], mid = s.stops.slice(1, -1).map(i => stName(S[i])), n = s.stops.length - 1, L = RT.LN[s.line];
      h += '<li class="ride" style="--lc:' + L.color + '"><span class="rt-ic">' + badge(s.line) + '</span><div><div class="rt-line">' + esc(L.name) + '</div>Embarquem em <b>' + esc(stName(a)) + '</b>, ' + (L.loop ? 'sentido <b>' + esc(stName(S[s.toward])) + '</b>' : 'rumo a <b>' + esc(stName(S[s.toward])) + '</b>') + '.'
        + (n > 1 ? '<details><summary>' + n + ' paradas · ~' + Math.round(s.min) + ' min</summary><p>' + (mid.length ? 'Passam por: ' + mid.map(esc).join(', ') + '.' : '') + '</p></details>' : '<div class="small">1 parada · ~' + Math.round(s.min) + ' min</div>')
        + '<div class="rt-out">' + ic('sign-out') + ' <span>Desçam em <b>' + esc(stName(b)) + '</b></span></div></div></li>';
    } else if (s.type === 'xfer') h += '<li class="xfer"><span class="rt-ic">' + ic('arrows-left-right', 1) + '</span><div>Baldeação em <b>' + esc(stName(S[s.at])) + '</b>: sigam as placas da linha <b>' + esc(lineTxt(s.to)) + '</b> (~' + Math.round(s.min) + ' min com as caminhadas).</div></li>';
    else h += '<li class="walk"><span class="rt-ic">' + ic('person-simple-walk', 1) + '</span><div>Caminhem de <b>' + esc(stName(S[s.from])) + '</b> até <b>' + esc(stName(S[s.to])) + '</b> (~' + Math.max(2, s.min) + ' min). Pode haver saída pela rua.</div></li>';
  }
  if (rTo.place) h += '<li class="walk"><span class="rt-ic">' + ic('flag-checkered', 1) + '</span><div>Da estação <b>' + esc(stName(S[rTo.sid])) + '</b> até <b>' + esc(rTo.label) + '</b>: ' + walkTxt(rTo.km) + '. Sigam as placas amarelas <b>出口</b> e confiram a saída no Maps.</div></li>';
  else h += '<li class="walk"><span class="rt-ic">' + ic('flag-checkered', 1) + '</span><div>Cheguem em <b>' + esc(stName(S[rTo.sid])) + '</b>. Sigam as placas amarelas <b>出口</b> até a saída certa.</div></li>';
  h += '</ol>' + mapsBtns() + '<p class="small rt-note">Tempo estimado, sem contar a espera pelo trem. A tarifa o Suica desconta sozinho na saída. Quando houver trens expressos, as placas da plataforma mandam mais que este roteiro. Linhas e estações vêm do OpenStreetMap.</p>';
  return h;
}
function mapsBtns() {
  const a = RT.ST[rFrom.sid], b = RT.ST[rTo.sid], o = encodeURIComponent((a.en || a.ja) + ' Station Japan'), d = encodeURIComponent((b.en || b.ja) + ' Station Japan');
  return '<div class="row"><a class="btn full" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&origin=' + o + '&destination=' + d + '&travelmode=transit">' + ic('map-trifold', 1) + ' Conferir horários e tarifa no Google Maps</a></div>';
}
function updateRoute() { const o = $('#rOut'); if (o) o.innerHTML = routeHtml(); }
function choose(kind, item) {
  pickStation(kind, item);
  const inp = $(kind === 'from' ? '#rFrom' : '#rTo'); if (inp) inp.value = item.label;
  const box = $('#sug' + (kind === 'from' ? 'From' : 'To')); if (box) box.innerHTML = '';
  updateRoute();
  if (kind === 'from' && !rTo) $('#rTo')?.focus();
}
function useGps() {
  if (!navigator.geolocation) return alert('Este aparelho não deu a localização.');
  navigator.geolocation.getCurrentPosition(pos => {
    loadRouter().then(() => { const n = RT.nearest(pos.coords.latitude, pos.coords.longitude, 6); if (!n) return alert('Vocês parecem estar longe das estações que conheço.'); choose('from', { sid: n.s.id, label: 'Minha localização', place: { name: 'Minha localização' }, km: n.km }); });
  }, () => alert('Não consegui a localização. Liguem a localização do Safari ou digitem a estação.'), { enableHighAccuracy: true, timeout: 12000 });
}

/* ---------- metrô ---------- */
const metroCache = {};
async function renderMetro() {
  if (metroTab === 'linhas') return initLineMap();
  if (metroTab !== 'mapa') return;
  const city = metroCity, el = $('#metro');
  try {
    if (!metroCache[city]) {
      const buf = await (await fetch(`metro-${city}.enc`)).arrayBuffer();
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, KEY, buf.slice(12));
      const url = URL.createObjectURL(new Blob([plain], { type: 'image/jpeg' })), img = new Image();
      img.src = url; await img.decode(); metroCache[city] = { url, w: img.width, h: img.height };
    }
  } catch { el.innerHTML = '<p class="note">Não foi possível abrir o mapa. Conectem à internet e tentem de novo.</p>'; return; }
  if (!el.isConnected || metroMap) return;
  const { url, w, h } = metroCache[city], bounds = [[0, 0], [h, w]];
  metroMap = L.map(el, { crs: L.CRS.Simple, minZoom: -5, maxZoom: 1, zoomSnap: 0, attributionControl: false });
  L.imageOverlay(url, bounds).addTo(metroMap);
  metroMap.fitBounds(bounds); metroMap.setMaxBounds([[-h * .2, -w * .2], [h * 1.2, w * 1.2]]);
  metroMap.setView([h / 2, w / 2], metroMap.getZoom() + .9, { animate: false });
}

/* ---------- documentos (arquivos criptografados com a mesma senha) ---------- */
let openPdf = null;
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function openEnc(id) {
  const r = await fetch(`docs/${id}.enc`, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status);
  const buf = await r.arrayBuffer();
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, KEY, buf.slice(12))));
}
// baixa tudo ao abrir o app, para os documentos funcionarem sem internet
async function saveDocsOffline() {
  try { for (const d of await openEnc('index')) if (!await caches.match(`docs/${d.id}.enc`)) await fetch(`docs/${d.id}.enc`); } catch {}
}
async function listDocs() {
  let list;
  try { list = await openEnc('index'); } catch { const el = $('#docList'); if (el) el.innerHTML = '<p class="note">Os documentos ainda não foram adicionados, ou falta internet na primeira vez.</p>'; return; }
  const el = $('#docList'); if (!el) return;
  el.innerHTML = [...new Set(list.map(d => d.group))].map(g => `<div class="sec"><h2>${esc(g)}</h2></div>${list.filter(d => d.group === g).map(d =>
    `<article class="card" style="margin-top:10px"><h3>${esc(d.title)}</h3><p class="mut small">${esc(d.sub)}</p><div class="row"><button class="btn main full" data-doc="${d.id}" data-name="${esc(g + ' ' + d.title)}">${ic('file-text', 1)} Abrir</button></div></article>`).join('')}`).join('');
}
async function showDoc(id, name) {
  const close = `<button class="round close" data-close aria-label="Fechar">${ic('x')}</button>`;
  show(`${close}<div class="body"><h2>${esc(name)}</h2><p class="note">Abrindo…</p></div>`);
  try {
    const d = await openEnc(id); openPdf = { bytes: unb64(d.pdf), name: id + '.pdf' };
    show(`${close}<div class="body"><h2>${esc(name)}</h2><div class="row"><button class="btn main full" data-share>${ic('share-network', 1)} Enviar ou salvar o PDF</button></div>
      ${d.pages.map((p, i) => `<img src="data:image/jpeg;base64,${p}" alt="${esc(name)}, página ${i + 1}" style="width:100%;margin-top:12px;border-radius:8px;background:#fff">`).join('')}</div>`);
  } catch { show(`${close}<div class="body"><p class="note">Não foi possível abrir. Conectem à internet e tentem de novo.</p></div>`); }
}
async function shareDoc() {
  if (!openPdf) return;
  const file = new File([openPdf.bytes], openPdf.name, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = openPdf.name; a.click();
}
const seguroCard = () => `<div class="sec"><h2>Precisou do seguro?</h2></div><article class="card"><h3>Central Amex, 24 horas</h3>
  <p class="small">Do Japão, liguem para +1 312 356 5951 (também aceita chamada a cobrar). Informem nome completo, número do bilhete, onde estão, um telefone e o que aconteceu. Guardem notas e recibos.</p>
  <div class="row"><a class="btn main" href="tel:+13123565951">${ic('phone', 1)} Ligar</a><a class="btn" href="mailto:aexp.gns.claims@axa-assistance.us">${ic('envelope', 1)} E-mail</a></div></article>`;

/* ---------- ficha e menu ---------- */
function show(html) { const s = $('#sheet'); s.innerHTML = html; if (!s.open) s.showModal(); s.scrollTop = 0; }
function sheet(id) {
  const p = P[id];
  const visits = DATA.days.flatMap(d => d.stops.filter(s => s[0] === id).map(s => ({ d, time: s[1], how: s[2], tip: s[3] })));
  show(`<button class="round close" data-close aria-label="Fechar">${ic('x')}</button>${photo(p, 'sheet-img')}
    <div class="body"><p class="mut small"><span aria-hidden="true">${CATS[p.cat][4]}</span> ${CATS[p.cat][0]} · ${esc(p.city)}</p><h2>${esc(p.name)}</h2><p style="margin-top:8px">${esc(p.desc)}</p>
      <div class="row">${ext(appleRoute(p), ic('navigation-arrow', 1) + ' Como chegar', 'main')}${ext(apple(p), ic('map-pin', 1) + ' Apple Maps')}${ext(google(p), 'Google Maps')}${ext('https://www.google.com/search?tbm=isch&q=' + q(p), ic('images') + ' Fotos')}</div>
      ${p.approx ? '<p class="note">Posição aproximada no mapa. Os botões buscam pelo nome: confiram o endereço antes de ir.</p>' : ''}
      ${p.best ? `<p class="note">${esc(p.best)}</p>` : ''}
      <div class="sec"><h2>Metrô e trem</h2></div><p><b>${esc(p.station)}</b><br><span class="mut">${esc(p.line)}</span></p>
      ${(p.exits || []).filter(e => e.ref || e.name).map((e, i) => `<div class="sign"><div><strong>${esc(e.ref || '出口')}</strong><span><b>出口 ${i ? 'Outra saída' : 'Saída mais próxima'}</b>${esc(e.name)} · ~${e.m} m em linha reta</span></div><a href="${esc(street(e))}" target="_blank" rel="noopener">${ic('camera', 1)} Ver a saída no Street View</a></div>`).join('')}
      ${visits.length ? `<div class="sec"><h2>No roteiro</h2></div>${visits.map(v => `<div class="card"><b>${dt(v.d.date).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })} · ${esc(v.time)}</b><p class="small">${esc(v.how)}</p>${v.tip ? `<p class="tip" style="margin-top:8px">${esc(v.tip)}</p>` : ''}</div>`).join('')}` : ''}
    </div>`);
}
function menu() {
  const items = [['inicio', 'house', 'Início'], ['roteiro', 'calendar-dots', 'Roteiro'], ['mapa', 'map-trifold', 'Mapa'], ['metro', 'train-simple', 'Metrô'], ['restaurantes', 'bowl-steam', 'Restaurantes'], ['compras', 'shopping-bag', 'Compras'], ['viagem', 'ticket', 'Viagem'], ['tradutor', 'translate', 'Tradutor'], ['frases', 'chats-circle', 'Frases'], ['moeda', 'currency-jpy', 'Conversor'], ['clima', 'cloud-sun', 'Tempo'], ['lugares', 'magnifying-glass', 'Buscar']];
  show(`<div class="body"><h2>Menu</h2><nav class="menu">${items.map(([r, i, t]) => `<a href="#/${r}" data-close><span class="ic">${ic(i, 1)}</span>${t}</a>`).join('')}</nav><div class="row"><button class="btn full" data-close>Fechar</button></div></div>`);
}

/* ---------- navegação ---------- */
const route = () => { const r = location.hash.slice(2); return r === 'mapa' || PAGES[r] ? r : 'inicio'; };
function render(keepScroll) {
  const r = route(), y = scrollY;
  clearInterval(heroTimer); metroMap?.remove(); metroMap = null;
  $('#page').hidden = r === 'mapa'; $('#mapwrap').hidden = r !== 'mapa';
  $$('#tabs a').forEach(a => { const on = a.hash === '#/' + r; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  $('#menuBtn').classList.toggle('on', !['inicio', 'roteiro', 'mapa', 'metro'].includes(r));
  if (r === 'mapa') { $('#page').innerHTML = ''; return renderMap(); }
  $('#page').innerHTML = `<div class="${keepScroll ? '' : 'in'}">${PAGES[r]()}</div>`;
  scrollTo(0, keepScroll ? y : 0);
  if (r === 'inicio') { let i = 0; heroTimer = setInterval(() => { const s = $$('.hero .bg'); if (!s.length || matchMedia('(prefers-reduced-motion:reduce)').matches) return; s[i].classList.remove('on'); i = (i + 1) % s.length; s[i].classList.add('on'); }, 5000); }
  if (r === 'roteiro') { const on = $('.dates .on'); $('.dates').scrollLeft = on.offsetLeft - $('.dates').clientWidth / 2; }
  if (r === 'metro') renderMetro();
  if (r === 'clima') wxCity === 'fuji' ? loadFuji() : loadForecast();
  if (r === 'moeda') { calc(); loadRate(); }
}
// pedido da família (27/12): a DisneySea passou para o dia 18 e o dia de Ikebukuro para o 19
function swapDisney(data) {
  const i = data.days.findIndex(d => d.date === '2027-01-18'), j = data.days.findIndex(d => d.date === '2027-01-19');
  if (i < 0 || j < 0 || data.days[j].title !== 'Tokyo DisneySea') return;
  const [passeio, fuji] = (data.days[i].note || '').split('🏨'), disney = data.days[j];
  const ikebukuro = { ...data.days[i], date: disney.date, note: passeio.trim().replace('use no dia 18', 'use no dia 19') };
  if (ikebukuro.alt) ikebukuro.alt = { ...ikebukuro.alt, title: ikebukuro.alt.title.replace('18 ou 20', '19 ou 20') };
  data.days[i] = { ...disney, date: data.days[i].date, note: [fuji ? '🏨' + fuji : '', disney.note || ''].join(' ').trim() };
  data.days[j] = ikebukuro;
  if (data.info?.todo) data.info.todo = data.info.todo.map(t => t.replace('DisneySea (19/01)', 'DisneySea (18/01)'));
}

// pedido da família (27/12): dia 19 é do Monte Fuji (Hakone) e a Universal saiu do roteiro
function fujiSemUniversal(data) {
  const d19 = data.days.find(d => d.date === '2027-01-19'), d22 = data.days.find(d => d.date === '2027-01-22');
  if (d19?.title === 'Ikebukuro em família' && d19.alt?.stops) {
    const ikebukuro = d19.stops, beams = data.places.some(p => p.id === 'bz_beams_japan');
    d19.stops = [...d19.alt.stops, ...(beams ? [['bz_beams_japan', 'Noite', 'Na volta, em Shinjuku. Fecha às 20h: só se chegarem a tempo.']] : [])];
    d19.alt = { title: 'Plano B (céu fechado): Ikebukuro em família', stops: ikebukuro };
    d19.title = 'Monte Fuji: Hakone';
    d19.note = 'Olhem o índice em Menu → Tempo → Fuji na véspera. Se o céu estiver fechado, façam Ikebukuro (plano B) e tentem Hakone no dia 20.';
  }
  if (d22?.title.startsWith('Universal')) {
    d22.title = 'Osaka: dia livre';
    d22.note = 'Sem compromisso marcado: a Universal saiu do roteiro.';
    d22.stops = d22.stops.filter(s => s[0] !== 'usj').map(s => s[0] === 'matsusaka' ? [s[0], s[1], 'Midosuji de Umeda até Namba. Só se sobrar energia.'] : s);
  }
  if (data.info?.todo) data.info.todo = data.info.todo.filter(t => !t.startsWith('Universal (')).map(t => t.replace(/^Hakone: /, 'Hakone (19/01): '));
}

// pedido da família (27/12): o Castelo de Osaka saiu do dia 24, que estava cheio, e foi para o 22
function casteloNoDia22(data) {
  const d22 = data.days.find(d => d.date === '2027-01-22'), d24 = data.days.find(d => d.date === '2027-01-24');
  if (d22?.title !== 'Osaka: dia livre' || !d24?.stops.some(s => s[0] === 'castle')) return;
  d22.title = 'Osaka: Castelo e tarde livre';
  d22.stops = [['castle', 'Manhã', 'JR Loop de Osaka até Osakajokoen ou Morinomiya (cerca de 10 min).', 'Sem pressa: subam na torre e passeiem pelo parque.'],
    ...d22.stops.map(s => s[0] === 'matsusaka' ? [s[0], s[1], 'Metrô até Namba. Só se sobrar energia.'] : s)];
  d24.title = d24.title.replace(', Castelo', '');
  d24.stops = d24.stops.filter(s => s[0] !== 'castle').map(s => s[0] === 'shinsekai' ? [s[0], s[1], 'De Nara, Kintetsu até Tsuruhashi e JR Loop até Shin-Imamiya (cerca de 50 min).', s[3]] : s);
}

async function start(data) {
  // arquivos públicos com lugares de fontes oficiais (lojas Sylvanian, aeroportos), juntados aos dados da família
  for (const f of ['sylvanian.json', 'aeroportos.json', 'beleza.json', 'compras.json']) try {
    const s = await (await fetch(f, { cache: 'no-cache' })).json(), have = new Set(data.places.map(p => p.id));
    s.places.forEach(p => { if (!have.has(p.id)) data.places.push(p); });
    const g = s.group && (data.shop || []).find(x => x.k === s.group);
    if (g) s.places.forEach(p => { if (!g.ids.includes(p.id)) g.ids.push(p.id); });
    for (const [k, ids] of Object.entries(s.groups || {})) { const g2 = [...(data.shop || []), ...(data.food || [])].find(x => x.k === k); if (g2) ids.forEach(i => { if (!g2.ids.includes(i)) g2.ids.push(i); }); }
    for (const [k, list] of Object.entries(s.chains || {})) { const g2 = [...(data.shop || []), ...(data.food || [])].find(x => x.k === k); if (g2) list.forEach(c => { if (!g2.chains.some(o => o[0] === c[0])) g2.chains.push(c); }); }
    for (const [k, d] of Object.entries(s.gdesc || {})) { const g2 = (data.shop || []).find(x => x.k === k); if (g2 && !g2.d) g2.d = d; }
    for (const [day, adds] of Object.entries(s.stops || {})) { const d = data.days.find(x => x.date === day); if (d) adds.forEach(([after, st]) => { if (d.stops.some(x => x[0] === st[0])) return; const i = d.stops.findIndex(x => x[0] === after); d.stops.splice(i < 0 ? d.stops.length : i + 1, 0, st); }); }
    data.places.forEach(p => { if (s.notes?.[p.id] && !p.desc.includes(s.notes[p.id])) p.desc += ' ' + s.notes[p.id]; });
  } catch {}
  swapDisney(data);
  fujiSemUniversal(data);
  casteloNoDia22(data);
  data.places.forEach(p => { if (p.id.startsWith('sylv_')) p.cat = 'sylv'; else if (p.id.startsWith('a_')) p.cat = 'aeroporto'; });
  DATA = data; P = Object.fromEntries(data.places.map(p => [p.id, p])); WHO = data.info.who;
  $('#lock').hidden = true; $('#app').hidden = false;
  saveDocsOffline();
  addEventListener('hashchange', () => { $('#sheet').close(); if (route() !== 'mapa') dayOnMap = null; render(); });
  render(); loadWeather(); loadRate();
}

document.addEventListener('click', e => {
  if (e.target === $('#sheet')) return $('#sheet').close();
  const t = e.target.closest('button, a'); if (!t || !DATA) return;
  const d = t.dataset;
  if ('close' in d) t.closest('dialog')?.close();
  else if (t.id === 'menuBtn') menu();
  else if (t.id === 'locate') map.locate({ setView: true, maxZoom: 16, enableHighAccuracy: true });
  else if ('back' in d) history.length > 1 ? history.back() : location.hash = '#/inicio';
  else if (d.tool) toggleTool(d.tool);
  else if (d.stFrom != null || d.stTo != null) { const k = d.stFrom != null ? 'from' : 'to', s = RT.ST[+(d.stFrom ?? d.stTo)]; pickStation(k, { sid: s.id, label: stName(s) }); metroTab = 'rota'; $('#sheet').close(); if (location.hash === '#/metro') render(); else location.hash = '#/metro'; }
  else if (d.doc) showDoc(d.doc, d.name);
  else if ('share' in d) shareDoc();
  else if (d.id) sheet(d.id);
  else if (d.pax) { store.set('pax', d.pax); render(true); }
  else if (d.w) { who = d.w; store.set('who', who); date = null; render(); }
  else if (d.d) { date = d.d; render(true); }
  else if (d.goday) { date = d.goday; location.hash = '#/roteiro'; }
  else if ('daymap' in d) { dayOnMap = visibleDays().find(x => x.date === date); location.hash = '#/mapa'; }
  else if (d.c) { if (d.c !== 'day') cat = d.c; dayOnMap = null; renderMap(); }
  else if (d.jump) document.getElementById(d.jump).scrollIntoView({ behavior: 'smooth' });
  else if (d.wx !== undefined) { wxCity = d.wx === 'fuji' ? 'fuji' : +d.wx; render(); }
  else if (d.metro) { metroCity = d.metro; render(true); }
  else if (d.lpick) openLinePicker(d.lpick);
  else if (d.lsel != null) { lnChoose(lnPickKind, +d.lsel); $('#sheet').close(); }
  else if (d.lopt != null) { lnOpt = +d.lopt; lnRefresh(); }
  else if ('lswap' in d) { [lnFrom, lnTo, lnFromSt, lnToSt] = [lnTo, lnFrom, lnToSt, lnFromSt]; lnOpt = 0; lnRefresh(); }
  else if ('lclear' in d) { lnFrom = lnTo = lnFromSt = lnToSt = null; lnOpt = 0; lnRefresh(); }
  else if (d.lcity) { lnCity = d.lcity; lnRefresh(); }
  else if ('lgo' in d) { pickStation('from', { sid: lnFromSt, label: stName(RT.ST[lnFromSt]) }); pickStation('to', { sid: lnToSt, label: stName(RT.ST[lnToSt]) }); metroTab = 'rota'; render(); }
  else if (d.mtab) { metroTab = d.mtab; render(); }
  else if (d.pick) { const [k, i] = d.pick.split(':'); const it = rSug[k][+i]; if (it) choose(k, it); }
  else if ('swap' in d) { [rFrom, rTo] = [rTo, rFrom]; $('#rFrom').value = rFrom?.label || ''; $('#rTo').value = rTo?.label || ''; updateRoute(); }
  else if ('gps' in d) useGps();
  else if (d.chip) { const h = P[d.chip]; if (!h) return; const n = RT?.nearest(h.lat, h.lng); if (!n) return; const it = { sid: n.s.id, label: h.name, place: h, km: n.km }; choose(!rFrom ? 'from' : 'to', it); }
  else if (d.trip) { tripTab = d.trip; render(); }
  else if (d.ph) { phraseCat = d.ph; render(); }
  else if (d.say) say(d.say);
  else if (d.big) big(d.big, d.pt);
  else if (d.copy) navigator.clipboard?.writeText(d.copy).then(() => t.textContent = 'Copiado');
  else if ('translate' in d) translate();
  else if (d.dir) { trDir = d.dir; $$('[data-dir]').forEach(b => b.classList.toggle('on', b === t)); $('#out').innerHTML = ''; $('#src').placeholder = d.dir === 'pt|ja' ? 'Ex.: vocês têm este modelo em outra cor?' : 'Colem aqui o texto em japonês'; }
  else if (d.money) { moneyDir = d.money; $$('[data-money]').forEach(b => b.classList.toggle('on', b === t)); $('#amount').value = ''; calc(); }
  else if (d.quick) { moneyDir = 'jpy'; $$('[data-money]').forEach(b => b.classList.toggle('on', b.dataset.money === 'jpy')); $('#amount').value = d.quick; calc(); }
  else if ('logout' in d) { try { localStorage.removeItem('key'); } catch {} location.reload(); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'search') $('#list').innerHTML = listHtml(t.value);
  else if (t.id === 'rFrom' || t.id === 'rTo') { const k = t.id === 'rFrom' ? 'from' : 'to'; if (k === 'from') rFrom = null; else rTo = null; showSug(k, t.value); updateRoute(); }
  else if (t.id === 'lnQ') $('#lnList').innerHTML = lnListHtml(t.value);
  else if (t.id === 'lnSt_from' || t.id === 'lnSt_to') { const v = t.value === '' ? null : +t.value; if (t.id === 'lnSt_from') lnFromSt = v; else lnToSt = v; lnOpt = 0; lnRefresh(); }
  else if (t.id === 'notes') store.set('notes', t.value);
  else if (['amount', 'iof', 'br', 'tax', 'useIof'].includes(t.id)) { if (t.id === 'iof') store.set('iof', t.value); if (t.id === 'useIof') store.set('useIof', t.checked ? '1' : '0'); calc(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'shot' && e.target.files[0]) { const i = $('#shotImg'); i.src = URL.createObjectURL(e.target.files[0]); i.hidden = false; }
  if (e.target.dataset.todo !== undefined) store.set('todo', JSON.stringify($$('[data-todo]:checked').map(c => c.parentElement.textContent)));
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
