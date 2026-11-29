(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  const lang = params.get('lang') === 'en' ? 'en' : 'es';
  const B = window.NW_I18N[lang], P = window.NW_P[lang];
  const MODES = ['Aéreo', 'Marítimo', 'Terrestre'];
  const COLOR = { 'Aéreo': 'var(--air)', 'Marítimo': 'var(--sea)', 'Terrestre': 'var(--land)', 'Sin precisar': 'var(--muted)' };
  const DASH = { 'Aéreo': '7 4', 'Marítimo': null, 'Terrestre': '2 4' };
  const CENTROID = { 'Guyana': [-58.9, 5.2], 'Brasil': [-60.7, 2.8], 'Venezuela': [-66.6, 7.1], 'Colombia': [-74.3, 5.5], 'Panamá': [-80.1, 8.6], 'Costa Rica': [-84.1, 9.9], 'Honduras': [-86.6, 14.8], 'Guatemala': [-90.4, 15.6], 'Belice': [-88.6, 17.2], 'Jamaica': [-77.3, 18.1], 'Haití': [-72.6, 19.0], 'República Dominicana': [-70.3, 18.8], 'Trinidad y Tobago': [-61.3, 10.5], 'México': [-92.5, 16.8], 'Surinam': [-55.9, 4.1], 'Nicaragua': [-85.2, 12.9], 'El Salvador': [-88.9, 13.7] };
  const EXTRA_EN = { 'EE.UU.': 'United States', 'Países Bajos': 'Netherlands', 'Surinam': 'Suriname', 'Brasil': 'Brazil', 'México': 'Mexico', 'Haití': 'Haiti', 'Panamá': 'Panama', 'Belice': 'Belize', 'República Dominicana': 'Dominican Republic', 'Trinidad y Tobago': 'Trinidad and Tobago' };
  const st = { modo: '', pais: '', anio: '', tab: 'casos', q: '', cmp: [], ly: { rutas: true, vol: true, pistas: true } };
  let D = null;

  // ---------- utilidades ----------
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const safeUrl = (u) => typeof u === 'string' && /^https?:\/\//.test(u);
  const link = (url, text) => { if (!safeUrl(url)) return el('span', null, text || ''); const a = el('a', null, text || url); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  const L = (o, base) => o[base + '_' + lang] ?? o[base + '_es'] ?? o[base];
  const nf = (v, d = 0) => (v == null || isNaN(+v)) ? '—' : new Intl.NumberFormat(lang, { maximumFractionDigits: d, useGrouping: 'always' }).format(+v);
  const usd = (v) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD', maximumFractionDigits: 0, useGrouping: 'always' }).format(v);
  const usdShort = (v) => { if (v >= 1e9) return lang === 'es' ? `${nf(v / 1e9, 1)} mil millones US$` : `USD ${nf(v / 1e9, 1)}B`; if (v >= 1e6) return lang === 'es' ? `${nf(v / 1e6, 1)} M US$` : `USD ${nf(v / 1e6, 1)}M`; return usd(v); };
  const paisName = (p) => lang === 'es' ? p : (EXTRA_EN[p] || ([...D.eventos, ...D.pistas_reportes].find((x) => x.pais === p && x.pais_en) || {}).pais_en || p);
  const modeName = (m) => B.mode[m] || m;
  const destName = (d) => (B.dest || {})[d || 'Sin informar'] || d;
  const year = (f) => String(f || '').slice(0, 4);
  const toDate = (f) => { const s = String(f || ''); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T00:00:00Z'); if (/^\d{4}-\d{2}$/.test(s)) return new Date(s + '-15T00:00:00Z'); if (/^\d{4}$/.test(s)) return new Date(s + '-07-01T00:00:00Z'); return null; };
  const tt = $('#tt');
  const tip = { show(ev, text) { tt.textContent = text; tt.hidden = false; tt.style.left = Math.min(ev.clientX + 12, innerWidth - tt.offsetWidth - 8) + 'px'; tt.style.top = (ev.clientY - 36) + 'px'; }, hide() { tt.hidden = true; } };
  const pill = (m) => { const p = el('span', 'pill', modeName(m)); p.style.setProperty('--c', COLOR[m] || 'var(--muted)'); return p; };

  // ---------- evidencia ----------
  const OFICIAL = /(\.gov(\.|\/|$)|\.gob(\.|\/|$)|\.mil(\.|\/|$)|dea\.gov|ice\.gov|treasury\.gov|southcom|agn\.gt|agenciagov|agenciabrasil|canu\.gov)/i;
  const ANALISIS = /(insightcrime|globalinitiative|unodc|africacenter|bisi\.org|acleddata|justsecurity|cimcon\.armada)/i;
  const evType = (url) => { let h = ''; try { h = new URL(url).hostname + new URL(url).pathname; } catch (e) { return 'pr'; } return OFICIAL.test(h) ? 'of' : ANALISIS.test(h) ? 'an' : 'pr'; };
  const isSummary = (r) => /basado solo|based (only )?on (press summaries|the headline|summaries)/i.test([r.desc_es, r.res_es, r.nota_es].filter(Boolean).join(' '));
  const evBadges = (r) => { const d = el('span', 'evs'); const t = evType(r.url); d.appendChild(el('span', 'ev ev-' + t, P['ev_' + t])); if (isSummary(r)) d.appendChild(el('span', 'ev ev-sum', P.ev_sum)); return d; };

  // ---------- filtros ----------
  const passCase = (e, o = {}) => (!st.modo || o.noModo || e.modalidad === st.modo) && (!st.pais || o.noPais || e.pais === st.pais) && (!st.anio || year(e.fecha) === st.anio);
  const passOp = (r, o = {}) => (!st.modo || o.noModo || r.modalidad === st.modo) && (!st.pais || o.noPais || r.paises.includes(st.pais)) && (!st.anio || year(r.fecha) === st.anio);
  const passStrip = (r, o = {}) => (!st.modo || st.modo === 'Aéreo') && (!st.pais || o.noPais || r.pais === st.pais) && (!st.anio || year(r.fecha) === st.anio);
  const passRoute = (r, o = {}) => (!st.modo || r.modalidad === st.modo) && (!st.pais || o.noPais || r.paises.includes(st.pais));
  const priceOf = (dest) => { const p = D.precios.precios.find((x) => x.region === dest); return p ? p.usd_kg : D.precios.promedio.usd_kg; };

  function applyStatic() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach((n) => { const k = n.getAttribute('data-t'); const v = P[k] ?? B[k]; if (typeof v === 'string') n.textContent = v; });
    document.querySelectorAll('[data-tp]').forEach((n) => { const v = P[n.getAttribute('data-tp')]; if (typeof v === 'string') n.placeholder = v; });
    document.querySelectorAll('.lang [data-lang]').forEach((a) => { if (a.dataset.lang === lang) a.setAttribute('aria-current', 'true'); });
    $('#method').replaceChildren(...B.method.map((x) => el('li', null, x)));
  }

  function buildFilters() {
    const ps = new Set([...D.eventos.map((e) => e.pais), ...D.pistas_reportes.map((e) => e.pais), ...D.operaciones.flatMap((o) => o.paises)].filter((p) => CENTROID[p] || p === 'Colombia'));
    const sp = $('#f-pais');
    sp.replaceChildren(new Option(P.all_countries, ''), ...[...ps].sort((a, b) => paisName(a).localeCompare(paisName(b), lang)).map((p) => new Option(paisName(p), p)));
    sp.value = st.pais;
    const ys = new Set([...D.eventos, ...D.operaciones, ...D.pistas_reportes].map((x) => year(x.fecha)).filter((y) => /^\d{4}$/.test(y)));
    const sa = $('#f-anio'); sa.replaceChildren(new Option(P.all_years, ''), ...[...ys].sort().reverse().map((y) => new Option(y, y))); sa.value = st.anio;
    document.querySelectorAll('#chips-modo button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.modo || '') === st.modo)));
    const parts = [st.modo && modeName(st.modo), st.pais && paisName(st.pais), st.anio].filter(Boolean);
    $('#filter-state').textContent = parts.length ? `${P.filtering} ${parts.join(' · ')}` : '';
  }

  // ---------- 1. Qué ocurre ----------
  function renderWhat() {
    const ev = D.eventos.filter((e) => passCase(e));
    const withKg = ev.filter((e) => e.kg != null);
    const tot = withKg.reduce((s, e) => s + e.kg, 0);
    const mar = withKg.filter((e) => e.modalidad === 'Marítimo').reduce((s, e) => s + e.kg, 0);
    const byC = {}; withKg.forEach((e) => { byC[e.pais] = (byC[e.pais] || 0) + e.kg; });
    const top = Object.entries(byC).sort((a, b) => b[1] - a[1])[0];
    const ref = toDate(D.meta.actualizado), cut = new Date(ref - 90 * 864e5);
    const rc = ev.filter((e) => toDate(e.fecha) >= cut).length, ro = D.operaciones.filter((o) => passOp(o) && toDate(o.fecha) >= cut).length, rp = D.pistas_reportes.filter((p) => passStrip(p) && toDate(p.fecha) >= cut).length;
    const parts = P.recent_parts(rc, ro, rp);
    const recent = parts.length > 1 ? parts.slice(0, -1).join(', ') + ` ${P.and} ` + parts.slice(-1) : parts[0];
    $('#headline').textContent = P.headline({ single: st.pais ? paisName(st.pais) : null, kg: nf(tot), top: top ? paisName(top[0]) : null, mar: tot && !st.modo ? Math.round(mar / tot * 100) : null, recent, one: rc + ro + rp === 1 });
    $('#updated').textContent = D.meta.actualizado;
    const val = withKg.reduce((s, e) => s + e.kg * priceOf(e.destino), 0);
    const ops = D.operaciones.filter((o) => passOp(o));
    const strips = D.pistas_reportes.filter((p) => passStrip(p));
    const countries = new Set([...ev.map((e) => e.pais), ...ops.flatMap((o) => o.paises.filter((p) => CENTROID[p])), ...strips.map((p) => p.pais)]);
    const k = (name, v, sub, href) => { const a = el('a', 'kpi5'); a.href = href; a.append(el('span', 'k-name', name), el('span', 'k-val', v), el('span', 'k-sub', sub)); return a; };
    $('#kpis').replaceChildren(
      k(P.k_kg, nf(tot) + ' kg', P.k_kg_s(withKg.length), '#datos'),
      k(P.k_val, tot ? usdShort(val) : '—', P.k_val_s, '#analisis'),
      k(P.k_ops, nf(ops.length), P.k_ops_s(ops.filter((o) => o.paises.includes('EE.UU.')).length), '#datos'),
      k(P.k_strips, nf(strips.length), P.k_strips_s, '#datos'),
      k(P.k_countries, nf(countries.size), P.k_countries_s, '#donde'));
    $('#readings').replaceChildren(...['a2', 'a3', 'a4'].map((key) => { const li = el('li'); li.innerHTML = B[key]; return li; })); // textos de confianza (i18n)
  }

  // ---------- 2. Dónde ----------
  function renderWhere() {
    const box = $('#map'); box.replaceChildren();
    const W = box.clientWidth || 360, H = Math.max(340, Math.round(W * 0.62));
    const frame = { type: 'Feature', geometry: { type: 'MultiPoint', coordinates: [[-93.5, -1.5], [-49, 25.5]] } };
    const proj = d3.geoMercator().fitExtent([[8, 8], [W - 8, H - 8]], frame).clipExtent([[0, 0], [W, H]]);
    const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', P.q2);
    svg.append('g').selectAll('path').data(D.geo.features).join('path').attr('d', d3.geoPath(proj))
      .attr('fill', (f) => st.pais && (f.properties.name === paisToGeo(st.pais)) ? 'var(--guy-fill)' : 'var(--land-fill)').attr('stroke', 'var(--line)').attr('stroke-width', 0.7);
    const cap = el('div', 'map-cap');
    const setCap = (nodes) => { cap.replaceChildren(...(nodes || [])); };
    if (st.ly.rutas) {
      const g = svg.append('g');
      D.rutas.filter((r) => passRoute(r)).forEach((x) => {
        const a = proj([x.o_lon, x.o_lat]), b = proj([x.d_lon, x.d_lat]);
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], k = x.modalidad === 'Aéreo' ? 0.22 : 0.12;
        const d = `M${a[0]},${a[1]} Q${mx - dy * k},${my + dx * k} ${b[0]},${b[1]}`, op = x.declive ? 0.35 : 0.85;
        g.append('path').attr('d', d).attr('fill', 'none').attr('stroke', COLOR[x.modalidad]).attr('stroke-width', 2.2).attr('stroke-opacity', op).attr('stroke-dasharray', DASH[x.modalidad]);
        g.append('path').attr('class', 'hit').attr('d', d).attr('fill', 'none').attr('stroke', 'transparent').attr('stroke-width', 14)
          .on('mousemove', (ev) => tip.show(ev, `${L(x, 'o')} → ${L(x, 'd')} · ${modeName(x.modalidad)} · ${x.estado[lang]}`)).on('mouseleave', tip.hide)
          .on('click', () => setCap([el('b', null, `${L(x, 'o')} → ${L(x, 'd')}`), document.createTextNode(` · ${modeName(x.modalidad)} · ${x.estado[lang]}. ${L(x, 'desc')}. `), link(x.url, x.fuente)]));
      });
    }
    if (st.ly.vol) {
      const byC = {}; D.eventos.filter((e) => passCase(e, { noPais: true }) && e.kg != null).forEach((e) => { byC[e.pais] = (byC[e.pais] || 0) + e.kg; });
      const max = d3.max(Object.values(byC)) || 1; const r = d3.scaleSqrt().domain([0, max]).range([0, Math.min(46, W / 16)]);
      const g = svg.append('g');
      Object.entries(byC).filter(([p]) => CENTROID[p]).sort((a, b) => b[1] - a[1]).forEach(([p, kg]) => {
        const [cx, cy] = proj(CENTROID[p]);
        g.append('circle').attr('class', 'hit').attr('cx', cx).attr('cy', cy).attr('r', Math.max(5, r(kg))).attr('fill', 'var(--accent)').attr('fill-opacity', st.pais && st.pais !== p ? 0.12 : 0.35).attr('stroke', 'var(--accent)').attr('stroke-width', 1.5)
          .on('mousemove', (ev) => tip.show(ev, `${paisName(p)}: ${nf(kg)} kg`)).on('mouseleave', tip.hide)
          .on('click', () => { st.pais = st.pais === p ? '' : p; render(); });
      });
    }
    if (st.ly.pistas) {
      const g = svg.append('g');
      D.pistas_reportes.filter((x) => x.lat != null && passStrip(x, { noPais: true })).forEach((x) => {
        const [px, py] = proj([x.lon, x.lat]), s = 5;
        g.append('path').attr('d', `M${px - s},${py - s}L${px + s},${py + s}M${px + s},${py - s}L${px - s},${py + s}`).attr('stroke', 'var(--ink)').attr('stroke-width', 2.2).attr('stroke-opacity', x.narco ? 0.9 : 0.4);
        g.append('circle').attr('class', 'hit').attr('cx', px).attr('cy', py).attr('r', 10).attr('fill', 'transparent')
          .on('mousemove', (ev) => tip.show(ev, `${paisName(x.pais)} · ${L(x, 'zona')}: ${x.pistas == null ? '—' : x.pistas}`)).on('mouseleave', tip.hide)
          .on('click', () => setCap([el('b', null, `${paisName(x.pais)} · ${L(x, 'zona')}`), document.createTextNode(` · ${x.pistas == null ? '—' : x.pistas} · ${L(x, 'accion')} · ${L(x, 'periodo')}. `), link(x.url, x.fuente)]));
      });
    }
    box.appendChild(cap);
    // ranking
    const byC = {}, nC = {}; D.eventos.filter((e) => passCase(e, { noPais: true }) && e.kg != null).forEach((e) => { byC[e.pais] = (byC[e.pais] || 0) + e.kg; nC[e.pais] = (nC[e.pais] || 0) + 1; });
    const rows = Object.entries(byC).sort((a, b) => b[1] - a[1]); const max = rows.length ? rows[0][1] : 1;
    $('#rank').replaceChildren(...rows.map(([p, kg]) => {
      const li = el('li'); const b = el('button', 'rank-row'); b.type = 'button'; if (st.pais === p) b.setAttribute('aria-pressed', 'true');
      const bar = el('span', 'rank-bar'); bar.style.width = Math.max(2, kg / max * 100) + '%';
      b.append(el('span', 'rank-name', paisName(p)), el('span', 'rank-val', nf(kg) + ' kg'), bar, el('span', 'rank-sub', P.rank_cases(nC[p])));
      b.addEventListener('click', () => { st.pais = st.pais === p ? '' : p; render(); });
      li.appendChild(b); return li;
    }));
    if (!rows.length) $('#rank').appendChild(el('li', 'note', P.none));
  }
  function paisToGeo(p) { return ({ 'Brasil': 'Brazil', 'Panamá': 'Panama', 'Haití': 'Haiti', 'Belice': 'Belize', 'República Dominicana': 'Dominican Rep.', 'Trinidad y Tobago': 'Trinidad and Tobago', 'México': 'Mexico', 'Surinam': 'Suriname' })[p] || p; }

  // ---------- 3. Qué cambió ----------
  function allRecords(o = {}) {
    const recs = [];
    D.eventos.filter((e) => passCase(e, o)).forEach((e) => recs.push({ type: 'case', fecha: e.fecha, title: `${paisName(e.pais)}${e.kg != null ? ' · ' + nf(e.kg) + ' kg' : ''}`, text: L(e, 'desc'), modo: e.modalidad, r: e, kg: e.kg }));
    D.operaciones.filter((r) => passOp(r, o)).forEach((r) => recs.push({ type: 'op', fecha: r.fecha, title: `${L(r, 'nombre')} · ${r.paises.map(paisName).join(', ')}`, text: L(r, 'res'), modo: r.modalidad, r }));
    D.pistas_reportes.filter((r) => passStrip(r, o)).forEach((r) => recs.push({ type: 'strip', fecha: r.fecha, title: `${paisName(r.pais)} · ${r.pistas == null ? '—' : r.pistas} ${lang === 'es' ? 'pistas' : 'airstrips'}`, text: `${L(r, 'zona')} · ${L(r, 'accion')} · ${L(r, 'periodo')}`, modo: 'Aéreo', r }));
    return recs.sort((a, b) => (toDate(b.fecha) || 0) - (toDate(a.fecha) || 0));
  }
  function renderChanges() {
    const ref = toDate(D.meta.actualizado), c1 = new Date(ref - 90 * 864e5), c2 = new Date(ref - 180 * 864e5), c30 = new Date(ref - 30 * 864e5);
    const recs = allRecords();
    const inA = recs.filter((x) => toDate(x.fecha) >= c1), inB = recs.filter((x) => toDate(x.fecha) >= c2 && toDate(x.fecha) < c1);
    const kgA = inA.filter((x) => x.type === 'case').reduce((s, x) => s + (x.kg || 0), 0), kgB = inB.filter((x) => x.type === 'case').reduce((s, x) => s + (x.kg || 0), 0);
    $('#delta').innerHTML = P.delta(inA.length, inB.length, nf(kgA), nf(kgB)); // texto de confianza con números formateados
    const tl = { case: P.t_case, op: P.t_op, strip: P.t_strip };
    $('#feed').replaceChildren(...recs.slice(0, 10).map((x) => {
      const li = el('li'); const head = el('div', 'feed-head');
      head.append(el('span', 'date', x.fecha), el('span', 'tag', tl[x.type]), pill(x.modo));
      if (toDate(x.fecha) >= c30) head.appendChild(el('span', 'new', P.new));
      const body = el('div', 'feed-body'); body.append(el('b', null, x.title), el('p', null, x.text));
      const foot = el('div', 'feed-foot'); foot.append(evBadges(x.r), link(x.r.url, x.r.fuente));
      li.append(head, body, foot); return li;
    }));
    if (!recs.length) $('#feed').appendChild(el('li', 'note', P.none));
    const rep = $('#report'); rep.replaceChildren(el('h3', null, P.report_h));
    const r = D.informes.slice().sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    if (r) {
      rep.append(el('p', 'note', `${P.week_of} ${r.fecha}`), el('p', 'rep-title', L(r, 'titulo')), el('p', null, L(r, 'resumen')));
      const ul = el('ul'); (r['puntos_' + lang] || r.puntos_es).forEach((p) => ul.appendChild(el('li', null, p))); rep.appendChild(ul);
      const f = el('p', 'note', P.sources + ': '); r.fuentes.forEach((s, i) => { if (i) f.append(' · '); f.append(link(s.u, s.n)); }); rep.appendChild(f);
    }
  }

  // ---------- 4. Evidencia ----------
  function renderEvidence() {
    const recs = [...D.eventos, ...D.operaciones, ...D.pistas_reportes];
    const n = { of: 0, an: 0, pr: 0 }; recs.forEach((r) => { n[evType(r.url)]++; });
    const tot = recs.length;
    $('#evbars').replaceChildren(...['of', 'an', 'pr'].map((k) => {
      const row = el('div', 'evrow'); const bar = el('span', 'evbar ev-' + k); bar.style.width = (n[k] / tot * 100) + '%';
      row.append(el('span', 'evname', P['ev_' + k]), el('span', 'evnum', `${n[k]} · ${Math.round(n[k] / tot * 100)}%`), el('span', 'evtrack')); row.lastChild.appendChild(bar); return row;
    }));
    $('#evflag').textContent = P.evflag(recs.filter(isSummary).length, tot);
  }

  // ---------- 5. Datos ----------
  function exRows() {
    const q = st.q.trim().toLowerCase();
    const match = (...xs) => !q || xs.join(' ').toLowerCase().includes(q);
    if (st.tab === 'casos') return D.eventos.filter((e) => passCase(e) && match(e.pais, paisName(e.pais), L(e, 'desc'), e.fuente, destName(e.destino))).sort((a, b) => (toDate(b.fecha) || 0) - (toDate(a.fecha) || 0));
    if (st.tab === 'operaciones') return D.operaciones.filter((r) => passOp(r) && match(L(r, 'nombre'), L(r, 'zona'), L(r, 'res'), r.paises.map(paisName).join(' '), (r['agencias_' + lang] || r.agencias_es).join(' '), r.fuente)).sort((a, b) => (toDate(b.fecha) || 0) - (toDate(a.fecha) || 0));
    return D.pistas_reportes.filter((r) => passStrip(r) && match(paisName(r.pais), L(r, 'zona'), L(r, 'agencias'), L(r, 'periodo'), r.operacion, r.fuente)).sort((a, b) => (toDate(b.fecha) || 0) - (toDate(a.fecha) || 0));
  }
  function renderExplorer() {
    document.querySelectorAll('#tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === st.tab)));
    const C = P.col, rows = exRows();
    const heads = st.tab === 'casos' ? [C.fecha, C.pais, C.via, C.detalle, C.kg, C.destino, C.evidencia] : st.tab === 'operaciones' ? [C.fecha, C.nombre, C.paises, C.via, C.detalle, C.kg, C.evidencia] : [C.fecha, C.pais, C.zona, C.pistas, C.periodo, C.agencias, C.evidencia];
    const thead = $('#ex-table thead'); thead.replaceChildren(); const htr = el('tr'); heads.forEach((h, i) => htr.appendChild(el('th', (h === C.kg || h === C.pistas) ? 'num' : null, h))); thead.appendChild(htr);
    const tb = $('#ex-table tbody'); tb.replaceChildren();
    const total = st.tab === 'casos' ? D.eventos.length : st.tab === 'operaciones' ? D.operaciones.length : D.pistas_reportes.length;
    $('#ex-count').textContent = P.ex_count(rows.length, total);
    if (!rows.length) { const tr = el('tr'); const td = el('td', 'note', P.none); td.colSpan = heads.length; tr.appendChild(td); tb.appendChild(tr); return; }
    rows.forEach((r) => {
      const tr = el('tr'); const c = (x, cls) => { const td = el('td', cls); if (x instanceof Node) td.appendChild(x); else td.textContent = x == null ? '' : x; tr.appendChild(td); return td; };
      const ev = () => { const d = el('div', 'evcell'); d.append(evBadges(r), link(r.url, r.fuente)); return d; };
      if (st.tab === 'casos') { c(r.fecha); c(paisName(r.pais)); c(pill(r.modalidad)); c(L(r, 'desc')); c(r.kg == null ? '—' : nf(r.kg), 'num'); c(destName(r.destino)); c(ev()); }
      else if (st.tab === 'operaciones') { c(r.fecha); c(L(r, 'nombre')); c(r.paises.map(paisName).join(', ')); c(pill(r.modalidad)); c(L(r, 'res')); c(r.kg == null ? '—' : nf(r.kg), 'num'); c(ev()); }
      else { c(r.fecha); c(paisName(r.pais)); c(L(r, 'zona') + (r.operacion ? ' · ' + r.operacion : '')); c(r.pistas == null ? '—' : nf(r.pistas), 'num'); c(L(r, 'periodo')); c(L(r, 'agencias')); c(ev()); }
      tb.appendChild(tr);
    });
  }
  function renderCompare() {
    const ps = [...new Set([...D.eventos.map((e) => e.pais), ...D.pistas_reportes.map((e) => e.pais)])].filter((p) => CENTROID[p]).sort((a, b) => paisName(a).localeCompare(paisName(b), lang));
    $('#cmp-chips').replaceChildren(...ps.map((p) => { const b = el('button', null, paisName(p)); b.type = 'button'; b.setAttribute('aria-pressed', String(st.cmp.includes(p)));
      b.addEventListener('click', () => { st.cmp = st.cmp.includes(p) ? st.cmp.filter((x) => x !== p) : [...st.cmp, p].slice(-3); renderCompare(); }); return b; }));
    const thead = $('#cmp-table thead'), tb = $('#cmp-table tbody'); thead.replaceChildren(); tb.replaceChildren();
    if (!st.cmp.length) { const tr = el('tr'); tr.appendChild(el('td', 'note', P.cmp_empty)); tb.appendChild(tr); return; }
    const htr = el('tr'); htr.appendChild(el('th')); st.cmp.forEach((p) => htr.appendChild(el('th', 'num', paisName(p)))); thead.appendChild(htr);
    const R = P.cmp_rows;
    const calc = (p) => {
      const ev = D.eventos.filter((e) => e.pais === p && passCase(e, { noPais: true })); const kg = ev.filter((e) => e.kg != null);
      const ops = D.operaciones.filter((o) => o.paises.includes(p) && passOp(o, { noPais: true }));
      const strips = D.pistas_reportes.filter((s) => s.pais === p && s.narco && s.pistas != null && passStrip(s, { noPais: true })).sort((a, b) => b.fecha.localeCompare(a.fecha));
      const all = [...ev, ...ops, ...D.pistas_reportes.filter((s) => s.pais === p && passStrip(s, { noPais: true }))].map((x) => x.fecha).sort().reverse();
      return { casos: nf(ev.length), kg: nf(kg.reduce((s, e) => s + e.kg, 0)), valor: usdShort(kg.reduce((s, e) => s + e.kg * priceOf(e.destino), 0)), ops: nf(ops.length), pistas: strips[0] ? `${nf(strips[0].pistas)} (${strips[0].fecha})` : '—', rutas: nf(D.rutas.filter((r) => r.paises.includes(p) && passRoute(r, { noPais: true })).length), ultimo: all[0] || '—' };
    };
    const vals = st.cmp.map(calc);
    Object.keys(R).forEach((k) => { const tr = el('tr'); tr.appendChild(el('th', null, R[k])); vals.forEach((v) => tr.appendChild(el('td', 'num', v[k]))); tb.appendChild(tr); });
  }

  // ---------- CSV ----------
  function csvCell(v, sep) { if (v == null) return ''; let s = Array.isArray(v) ? v.join('; ') : String(v); if (/^[=+\-@]/.test(s) && isNaN(+s)) s = "'" + s; return (s.includes(sep) || /["\n\r]/.test(s)) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function csvRows(kind, rows) {
    const num = (v) => (v == null || isNaN(+v)) ? '' : (lang === 'es' ? String(v).replace('.', ',') : String(v));
    if (kind === 'casos') return rows.map((e) => { const p = priceOf(e.destino), known = D.precios.precios.some((x) => x.region === e.destino); return [e.id, e.fecha, paisName(e.pais), modeName(e.modalidad), num(e.kg), destName(e.destino), e.kg != null ? p : '', e.kg != null ? Math.round(e.kg * p) : '', e.kg != null ? (known ? B.csv.base_known : B.csv.base_avg) : '', L(e, 'desc'), e.fuente, e.url]; });
    if (kind === 'operaciones') return rows.map((r) => [r.id, r.fecha, L(r, 'nombre'), r.paises.map(paisName), r['agencias_' + lang] || r.agencias_es, L(r, 'zona'), modeName(r.modalidad), num(r.kg), L(r, 'res'), r.fuente, r.url]);
    if (kind === 'pistas') return rows.map((r) => [r.id, r.fecha, paisName(r.pais), L(r, 'zona'), num(r.lat), num(r.lon), num(r.pistas), L(r, 'accion'), L(r, 'periodo'), lang === 'es' ? r.motivo : r.motivo_en, L(r, 'agencias'), r.operacion, L(r, 'nota'), r.fuente, r.url]);
    return rows.map((x) => [x.id, L(x, 'o'), L(x, 'd'), modeName(x.modalidad), x.estado[lang], x.paises.map(paisName), num(x.o_lat), num(x.o_lon), num(x.d_lat), num(x.d_lon), L(x, 'desc'), x.fuente, x.url]);
  }
  function download(kind, rows) {
    const sep = lang === 'es' ? ';' : ',';
    const lines = [B.csv[kind], ...csvRows(kind, rows)].map((r) => r.map((v) => csvCell(v, sep)).join(sep));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
    a.download = `narcowatch-${B.csv.file[kind]}-${D.meta.actualizado}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- análisis ----------
  function renderAnalysis() {
    $('#decisions').replaceChildren(...D.decisiones.slice().sort((a, b) => a.orden - b.orden).map((r) => { const li = el('li'); li.append(el('span', 'date', r.fecha), el('span', null, L(r, 'hecho') + ' ')); li.lastChild.appendChild(link(r.url, r.fuente)); return li; }));
    const ev = D.eventos.filter((e) => passCase(e) && e.kg != null);
    $('#an-value').textContent = ev.length ? usdShort(ev.reduce((s, e) => s + e.kg * priceOf(e.destino), 0)) : '—';
    $('#an-prices').replaceChildren(...D.precios.precios.map((p) => { const li = el('li'); li.append(el('span', null, lang === 'es' ? p.region : p.region_en), el('b', null, usd(p.usd_kg) + '/kg')); return li; }));
    $('#an-avg').textContent = P.an_avg(usd(D.precios.promedio.usd_kg));
    $('#an-trends').replaceChildren(...MODES.map((m) => { const rs = D.rutas.filter((r) => r.modalidad === m && passRoute(r)); const c = (s) => rs.filter((r) => r.estado.es === s).length; return el('li', null, P.trend_row(modeName(m), c('En aumento'), c('En declive'), c('Activa') + c('Indicios'))); }));
  }

  // ---------- ciclo ----------
  function render() { buildFilters(); renderWhat(); renderWhere(); renderChanges(); renderEvidence(); renderExplorer(); renderCompare(); renderAnalysis(); }
  function wire() {
    document.querySelectorAll('#chips-modo button').forEach((b) => b.addEventListener('click', () => { st.modo = b.dataset.modo || ''; render(); }));
    $('#f-pais').addEventListener('change', (e) => { st.pais = e.target.value; render(); });
    $('#f-anio').addEventListener('change', (e) => { st.anio = e.target.value; render(); });
    $('#f-reset').addEventListener('click', () => { st.modo = st.pais = st.anio = ''; st.q = ''; $('#ex-q').value = ''; render(); });
    [['ly-rutas', 'rutas'], ['ly-vol', 'vol'], ['ly-pistas', 'pistas']].forEach(([id, k]) => $('#' + id).addEventListener('change', (e) => { st.ly[k] = e.target.checked; renderWhere(); }));
    document.querySelectorAll('#tabs [data-tab]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.tab; renderExplorer(); }));
    let qt; $('#ex-q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value; renderExplorer(); }, 150); });
    $('#ex-dl').addEventListener('click', () => download(st.tab, exRows()));
    document.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.dl;
      const rows = k === 'casos' ? D.eventos.filter((e) => passCase(e)) : k === 'operaciones' ? D.operaciones.filter((r) => passOp(r)) : k === 'pistas' ? D.pistas_reportes.filter((r) => passStrip(r)) : D.rutas.filter((r) => passRoute(r));
      download(k, rows);
    }));
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => D && renderWhere(), 150); });
  }
  async function boot() {
    applyStatic(); wire();
    const names = ['eventos', 'rutas', 'decisiones', 'pistas_reportes', 'operaciones', 'informes', 'meta', 'precios'];
    try {
      const res = await Promise.all([...names.map((n) => fetch(`/data/${n}.json`).then((r) => { if (!r.ok) throw new Error(n); return r.json(); })), fetch('/data/region.geo.json').then((r) => r.json())]);
      D = {}; names.forEach((n, i) => { D[n] = res[i]; }); D.geo = res[names.length];
      render();
    } catch (e) { $('#headline').textContent = P.load_err; console.error(e); }
  }
  boot();
})();
