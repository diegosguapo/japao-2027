/* Planejador de trajeto: grafo de estações (metro-graph.json) + menor tempo com custo por baldeação. */
function buildRouter(g) {
  const ST = g.st.map(([en, ja, lat, lon], id) => ({ id, en, ja, lat, lon })), LN = g.ln.map(([name, type, color, code, loop, seq], id) => ({ id, name, type, color, code, loop: !!loop, seq }));
  const nL = LN.length, key = (s, l) => s * nL + l;
  // nós = (estação, linha). Arestas: andar na linha, trocar de linha na estação, caminhar entre estações vizinhas.
  const adj = new Map(), add = (a, b, w, kind) => { (adj.get(a) || adj.set(a, []).get(a)).push([b, w, kind]); };
  const onSt = ST.map(() => []);
  for (const [a, b, t, l] of g.ed) { add(key(a, l), key(b, l), t, 'ride'); add(key(b, l), key(a, l), t, 'ride'); }
  for (const [a, b, , l] of g.ed) { if (!onSt[a].includes(l)) onSt[a].push(l); if (!onSt[b].includes(l)) onSt[b].push(l); }
  const grp = t => t === 'jrr' ? 'jr' : t, xferCost = (l1, l2) => 8 + (grp(LN[l1].type) !== grp(LN[l2].type) ? 2 : 0) + (LN[l1].type === 'shin' || LN[l2].type === 'shin' ? 9 : 0);
  ST.forEach((s, i) => { const ls = onSt[i]; for (const a of ls) for (const b of ls) if (a !== b) add(key(i, a), key(i, b), xferCost(a, b), 'xfer'); });
  for (const [a, b, w] of g.wk) for (const la of onSt[a]) for (const lb of onSt[b]) { add(key(a, la), key(b, lb), w + 2, 'walk'); add(key(b, lb), key(a, la), w + 2, 'walk'); }

  class Heap { constructor() { this.a = []; } push(x) { const a = this.a; a.push(x); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } } pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; } get size() { return this.a.length; } }

  function find(from, to) {
    if (from === to) return null;
    const dist = new Map(), prev = new Map(), h = new Heap();
    for (const l of onSt[from]) { const k = key(from, l); dist.set(k, 0); h.push([0, k]); }
    let best = null;
    while (h.size) {
      const [d, k] = h.pop(); if (d > (dist.get(k) ?? Infinity)) continue;
      if (Math.floor(k / nL) === to) { best = k; break; }
      for (const [n, w, kind] of adj.get(k) || []) { const nd = d + w; if (nd < (dist.get(n) ?? Infinity)) { dist.set(n, nd); prev.set(n, [k, kind, w]); h.push([nd, n]); } }
    }
    if (best === null) return null;
    const nodes = []; let k = best; for (;;) { const p = prev.get(k); nodes.push({ s: Math.floor(k / nL), l: k % nL, kind: p ? p[1] : 'start', w: p ? p[2] : 0 }); if (!p) break; k = p[0]; }
    nodes.reverse();
    // agrupa em etapas: viagem numa linha, baldeação (troca na mesma estação) ou caminhada
    const steps = []; let cur = null;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.kind === 'ride' || n.kind === 'start') {
        if (n.kind === 'start') { cur = { type: 'ride', line: n.l, stops: [n.s], min: 0 }; steps.push(cur); }
        else if (cur && cur.type === 'ride' && cur.line === n.l) { cur.stops.push(n.s); cur.min += n.w; }
      } else if (n.kind === 'xfer') { cur = { type: 'ride', line: n.l, stops: [n.s], min: 0 }; steps.push({ type: 'xfer', at: n.s, from: nodes[i - 1].l, to: n.l, min: n.w }); steps.push(cur); }
      else if (n.kind === 'walk') { steps.push({ type: 'walk', from: nodes[i - 1].s, to: n.s, min: n.w - 2 }); cur = { type: 'ride', line: n.l, stops: [n.s], min: 0 }; steps.push(cur); }
    }
    const rides = steps.filter(s => s.type === 'ride' && s.stops.length > 1);
    // etapas de linha que ficaram só com a estação (troca sem andar) saem
    const clean = steps.filter(s => !(s.type === 'ride' && s.stops.length < 2));
    // direção (sentido) de cada trecho
    for (const s of clean) if (s.type === 'ride') {
      const L = LN[s.line], a = s.stops[0], b = s.stops[1], seq = L.seq; let fwd = null;
      for (let i = 0; i + 1 < seq.length; i++) { if (seq[i] === a && seq[i + 1] === b) { fwd = true; break; } if (seq[i] === b && seq[i + 1] === a) { fwd = false; break; } }
      s.toward = L.loop ? b : (fwd === false ? seq[0] : seq[seq.length - 1]);
    }
    // junta etapas de linhas consecutivas que o grafo separou sem necessidade (sem baldeação entre elas)
    const total = Math.round(dist.get(best)), stops = rides.reduce((n, s) => n + s.stops.length - 1, 0);
    return { steps: clean, total, stops, changes: clean.filter(s => s.type === 'xfer' || s.type === 'walk').length };
  }

  const fold = s => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\s\-'’・.]/g, '').replace(/ou/g, 'o').replace(/uu/g, 'u');
  const idx = ST.map(s => ({ s, k: fold(s.en) + '|' + (s.ja || '') }));
  const nearest = (lat, lon, max = 2.5) => {
    let best = null, bd = 1e9;
    for (const s of ST) { const dla = (s.lat - lat) * 111, dlo = (s.lon - lon) * 91; const d = Math.hypot(dla, dlo); if (d < bd) { bd = d; best = s; } }
    return best && bd <= max ? { s: best, km: bd } : null;
  };
  const search = (q, n = 6) => {
    const f = fold(q); if (!f) return [];
    const hits = [];
    for (const { s, k } of idx) { const en = k.split('|')[0]; let r = -1; if (en === f || s.ja === q.trim()) r = 0; else if (en.startsWith(f) || (s.ja || '').startsWith(q.trim())) r = 1; else if (en.includes(f) || (s.ja || '').includes(q.trim())) r = 2; if (r >= 0) hits.push([r, s.en.length, s]); }
    hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return hits.slice(0, n).map(h => h[2]);
  };
  const linesAt = i => onSt[i].map(l => LN[l]);
  return { ST, LN, find, search, nearest, linesAt };
}
if (typeof module !== 'undefined') module.exports = { buildRouter };
