#!/usr/bin/env node
// Generador de la plataforma NarcoWatch: crea páginas estáticas bilingües a partir de db/*.json.
// Uso, desde la raíz del repositorio:
//   python3 -I scripts/migrate_v2.py && node scripts/build/build.js
// Variables: NW_BASE (ruta base, por defecto "/beta") y NW_OUT (carpeta de salida, por defecto "beta").
'use strict';
const fs = require('fs');
const path = require('path');
const d3 = require('../../assets/d3.v7.9.0.min.js');
const S = require('./strings.js');

const ROOT = path.resolve(__dirname, '..', '..');
const BASE = process.env.NW_BASE ?? '/beta';
const OUT = path.join(ROOT, process.env.NW_OUT || 'beta');
const SITE = 'https://narcowatch.org';
const BETA = BASE !== '';
const LANGS = ['es', 'en'];

const db = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'db', n + '.json'), 'utf8'));
const INC = db('incidents'), OPS = db('operations'), STATS = db('statistics'), REPS = db('reports'), CTRY = db('countries'), ORGS = db('organizations'), SRCS = db('sources'), REVS = db('revisions'), VER = db('verification');
const RUTAS = db('rutas'), DECS = db('decisiones'), PRECIOS = db('precios'), META = db('meta');
const GEO = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'region.geo.json'), 'utf8'));
const SRC = Object.fromEntries(SRCS.map((s) => [s.id, s]));
const ORG = Object.fromEntries(ORGS.map((o) => [o.id, o]));
const CBY = Object.fromEntries(CTRY.map((c) => [c.iso3, c]));
const CNAME = Object.fromEntries(CTRY.map((c) => [c.nombre_es, c]));
const REF = META.actualizado; // fecha de referencia de los periodos
const TODAY = new Date().toISOString().slice(0, 10);
const VERSION = REF.replace(/-/g, '.');
const MODES = ['Aéreo', 'Marítimo', 'Terrestre'];

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = (L, v, d = 0) => (v == null || isNaN(+v)) ? '' : new Intl.NumberFormat(L, { maximumFractionDigits: d, useGrouping: 'always' }).format(+v);
const usdShort = (L, v) => v >= 1e6 ? (L === 'es' ? `${nf(L, v / 1e6, 1)} M US$` : `USD ${nf(L, v / 1e6, 1)}M`) : new Intl.NumberFormat(L, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
const toDate = (f) => { const s = String(f || ''); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T00:00:00Z'); if (/^\d{4}-\d{2}$/.test(s)) return new Date(s + '-15T00:00:00Z'); if (/^\d{4}$/.test(s)) return new Date(s + '-07-01T00:00:00Z'); return null; };
const fmtDate = (L, f) => { const s = String(f || ''); if (!s) return ''; const d = toDate(s); if (!d) return s; const o = /^\d{4}-\d{2}-\d{2}$/.test(s) ? { day: 'numeric', month: 'short', year: 'numeric' } : /^\d{4}-\d{2}$/.test(s) ? { month: 'short', year: 'numeric' } : { year: 'numeric' }; return new Intl.DateTimeFormat(L === 'es' ? 'es' : 'en-GB', { ...o, timeZone: 'UTC' }).format(d); };
const loc = (o, k, L) => o[`${k}_${L}`] ?? o[`${k}_es`] ?? o[k] ?? '';
const cName = (L, p) => { const c = CNAME[p]; return c ? (L === 'es' ? c.nombre_es : c.nombre_en) : p; };
const cByIso = (L, i) => { const c = CBY[i]; return c ? (L === 'es' ? c.nombre_es : c.nombre_en) : i; };
const u = (L, p) => `${BASE}/${L}${p}`;
const priceOf = (dest) => (PRECIOS.precios.find((x) => x.region === dest) || {}).usd_kg || PRECIOS.promedio.usd_kg;
const write = (rel, content) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };
const kgTxt = (L, r) => r.cantidad == null ? `<span class="nd">${S[L].not_published}</span>` : `<span class="num">${nf(L, r.cantidad)}&nbsp;${esc(r.unidad || 'kg')}</span>`;
const modePill = (L, m) => `<span class="pill m-${esc(slugMode(m))}">${esc(S[L].modes[m] || m)}</span>`;
const slugMode = (m) => ({ 'Aéreo': 'air', 'Marítimo': 'sea', 'Terrestre': 'land' })[m] || 'na';
const verifBadge = (L, v) => `<span class="badge v-${esc(v)}" title="${esc(S[L].verif_d[v] || '')}">${esc(S[L].verif[v] || v)}</span>`;
const srcBadge = (L, t) => `<span class="badge s-${esc(t)}">${esc(S[L].src_types[t] || t)}</span>`;
const extLink = (url, text) => /^https?:\/\//.test(url || '') ? `<a href="${esc(url)}" rel="noopener noreferrer" target="_blank">${esc(text)}</a>` : esc(text);
const incSrcType = (r) => { const t = (r.fuentes || []).map((s) => SRC[s]?.tipo); return t.includes('oficial') ? 'oficial' : t.includes('analisis') ? 'analisis' : 'prensa'; };
const periodStart = (p) => { const r = toDate(REF); if (p === '90d') return new Date(r - 90 * 864e5); if (p === '12m') return new Date(r - 365 * 864e5); return null; };
const inPeriod = (f, p) => { const s = periodStart(p); return !s || (toDate(f) || 0) >= s; };
const iso10 = (d) => d.toISOString().slice(0, 10);

// ---------- plantilla ----------
function layout(L, o) {
  const T = S[L];
  const other = T.other;
  const navItems = Object.entries(T.nav).map(([p, n]) => `<li><a href="${u(L, p)}"${o.section === p ? ' aria-current="page"' : ''}>${esc(n)}</a></li>`).join('');
  const title = o.title ? `${o.title} · NarcoWatch` : `NarcoWatch · ${T.nav['/']}`;
  const canonical = `${SITE}${BETA ? '' : ''}/${L}${o.path}`;
  return `<!doctype html>
<html lang="${L}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(o.desc || T.site_desc)}">
${BETA ? '<meta name="robots" content="noindex, nofollow">' : ''}
<link rel="canonical" href="${esc(canonical)}">
<link rel="alternate" hreflang="${L}" href="${esc(`${SITE}/${L}${o.path}`)}">
<link rel="alternate" hreflang="${other}" href="${esc(`${SITE}/${other}${o.path}`)}">
<meta property="og:site_name" content="NarcoWatch"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(o.desc || T.site_desc)}">
<meta property="og:image" content="${SITE}/assets/og-${L}.png"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/ibm-plex-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${BASE}/static/platform.css">
${o.jsonld ? `<script type="application/ld+json">${JSON.stringify(o.jsonld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body data-lang="${L}" data-base="${BASE}" data-period="all">
<a class="skip" href="#main">${esc(T.skip)}</a>
${BETA ? `<div class="beta">${esc(T.beta)}</div>` : ''}
<header class="hdr">
  <div class="wrap hdr-in">
    <a class="brand" href="${u(L, '/')}"><svg width="24" height="24" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="11.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 13h20M13 1.5c4 3.5 4 19.5 0 23M13 1.5c-4 3.5-4 19.5 0 23" fill="none" stroke="currentColor" stroke-width="1.1" opacity=".55"/><circle cx="18" cy="9" r="2.4" fill="var(--accent)"/></svg><span>NarcoWatch</span></a>
    <div class="search" role="search">
      <label class="sr" for="q">${esc(T.search_label)}</label>
      <input id="q" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(T.search_ph)}" role="combobox" aria-expanded="false" aria-controls="q-list" aria-autocomplete="list" aria-describedby="q-hint">
      <span id="q-hint" class="sr">${esc(T.search_hint)}</span>
      <div id="q-list" class="q-list" role="listbox" hidden></div>
    </div>
    <a class="lang-sw" href="${u(other, o.path)}" hreflang="${other}" lang="${other}">${other.toUpperCase()}<span class="sr"> — ${esc(T.other_name)}</span></a>
    <details class="menu-m"><summary>${esc(T.menu)}</summary><nav aria-label="${esc(T.menu)}"><ul>${navItems}</ul></nav></details>
  </div>
  <nav class="nav" aria-label="${esc(T.menu)}"><div class="wrap"><ul>${navItems}</ul></div></nav>
</header>
<main id="main" class="wrap">
${o.body}
</main>
<footer class="ftr"><div class="wrap">
  <p><b>NarcoWatch</b> · ${esc(T.footer)}</p>
  <p class="links"><a href="/privacidad">${esc(T.privacy)}</a> <span>${esc(T.contact)}: contacto@narcowatch.org</span> <a href="${u(L, '/data/')}">CC BY 4.0</a></p>
</div></footer>
<script>window.NW_STR=${JSON.stringify({ types: S[L].types, none: S[L].search_none, results: null, copied: S[L].i_copied, all: S[L].all, active: S[L].active, none_records: S[L].none_records, page_of: null, prev: S[L].prev, next: S[L].next, not_published: S[L].not_published })};</script>
<script src="${BASE}/static/platform.js" defer></script>
${o.scripts || ''}
</body>
</html>`;
}

// ---------- mapa (SVG generado en el servidor) ----------
function mapSvg(L, opts = {}) {
  const W = 800, H = 500;
  const frame = { type: 'Feature', geometry: { type: 'MultiPoint', coordinates: [[-93.5, -1.5], [-49, 25.5]] } };
  const proj = d3.geoMercator().fitExtent([[6, 6], [W - 6, H - 6]], frame).clipExtent([[0, 0], [W, H]]);
  const gp = d3.geoPath(proj);
  const hl = opts.highlight;
  const geoName = { GUY: 'Guyana', SUR: 'Suriname', VEN: 'Venezuela', COL: 'Colombia', BRA: 'Brazil', PAN: 'Panama', CRI: 'Costa Rica', HND: 'Honduras', GTM: 'Guatemala', BLZ: 'Belize', JAM: 'Jamaica', HTI: 'Haiti', DOM: 'Dominican Rep.', TTO: 'Trinidad and Tobago', MEX: 'Mexico', NIC: 'Nicaragua', SLV: 'El Salvador', ECU: 'Ecuador' };
  const land = GEO.features.map((f) => `<path d="${gp(f)}" class="land${hl && geoName[hl] === f.properties.name ? ' hl' : ''}"/>`).join('');
  let routes = '';
  if (opts.routes !== false) {
    routes = RUTAS.filter((r) => !hl || r.paises.includes(CBY[hl]?.nombre_es)).map((x) => {
      const a = proj([x.o_lon, x.o_lat]), b = proj([x.d_lon, x.d_lat]);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], k = x.modalidad === 'Aéreo' ? 0.22 : 0.12;
      return `<path class="rt m-${slugMode(x.modalidad)}${x.declive ? ' decl' : ''}" d="M${a[0].toFixed(1)},${a[1].toFixed(1)} Q${(mx - dy * k).toFixed(1)},${(my + dx * k).toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}"><title>${esc(`${loc(x, 'o', L)} → ${loc(x, 'd', L)} · ${S[L].modes[x.modalidad]} · ${S[L].trend[x.estado.es] || x.estado[L]}`)}</title></path>`;
    }).join('');
  }
  const periods = opts.periods || ['all'];
  let bubbles = '';
  for (const p of periods) {
    const by = {};
    INC.filter((r) => r.cuenta_en_estadisticas && r.cantidad != null && inPeriod(r.fecha_evento, p)).forEach((r) => { by[r.iso3] = (by[r.iso3] || 0) + r.cantidad; });
    const max = Math.max(1, ...Object.values(INC.filter((r) => r.cantidad != null).reduce((a, r) => { a[r.iso3] = (a[r.iso3] || 0) + r.cantidad; return a; }, {})));
    const rs = d3.scaleSqrt().domain([0, max]).range([0, 44]);
    bubbles += `<g data-p="${p}"${p === 'all' ? '' : ' display="none"'}>` + Object.entries(by).filter(([i]) => CBY[i]?.centroide).sort((a, b) => b[1] - a[1]).map(([i, kg]) => {
      const [cx, cy] = proj(CBY[i].centroide);
      return `<a href="${u(L, `/countries/${CBY[i].slug}/`)}"><circle class="bub" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${Math.max(5, rs(kg)).toFixed(1)}"><title>${esc(`${cByIso(L, i)}: ${nf(L, kg)} kg`)}</title></circle></a>`;
    }).join('') + '</g>';
  }
  let strips = '';
  if (opts.strips) {
    strips = STATS.filter((s) => s.tipo === 'pistas_reporte' && s.lat != null && (!hl || s.iso3 === hl)).map((s) => { const [x, y] = proj([s.lon, s.lat]); return `<path class="x${s.narco ? '' : ' faint'}" d="M${x - 5},${y - 5}L${x + 5},${y + 5}M${x + 5},${y - 5}L${x - 5},${y + 5}"><title>${esc(`${cByIso(L, s.iso3)} · ${loc(s, 'zona', L)}: ${s.valor ?? '—'} · ${loc(s, 'periodo', L)}`)}</title></path>`; }).join('');
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="map-svg" role="img" aria-labelledby="${opts.id || 'map'}-t"><title id="${opts.id || 'map'}-t">${esc(opts.label || S[L].map_h)}</title>${land}<g class="routes">${routes}</g>${bubbles}<g>${strips}</g></svg>`;
}

// ---------- gráfico de barras horizontal (SVG) ----------
function barChart(L, o) {
  const rows = o.rows, W = 640, rowH = 30, ml = o.ml || 170, mr = 90, H = rows.length * rowH + 8;
  const max = Math.max(1, ...rows.map((r) => r.v || 0)); const x = (v) => ml + (W - ml - mr) * (v / max);
  const bars = rows.map((r, i) => `<g transform="translate(0,${i * rowH + 4})"><text x="${ml - 8}" y="${rowH / 2 + 4}" text-anchor="end" class="lbl">${esc(r.label)}</text><rect x="${ml}" y="5" height="${rowH - 12}" width="${Math.max(1, x(r.v || 0) - ml).toFixed(1)}" class="bar${r.cls ? ' ' + r.cls : ''}"/><text x="${(x(r.v || 0) + 6).toFixed(1)}" y="${rowH / 2 + 4}" class="val">${esc(r.txt ?? nf(L, r.v))}</text></g>`).join('');
  const tbl = `<details class="alt"><summary>${L === 'es' ? 'Ver como tabla' : 'View as table'}</summary><table><thead><tr><th>${esc(o.c1)}</th><th class="num">${esc(o.c2)}</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${esc(r.txt ?? nf(L, r.v))}</td></tr>`).join('')}</tbody></table></details>`;
  return `<figure class="chart"><figcaption><b>${esc(o.title)}</b><span>${esc(o.meta)}</span></figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title)}">${bars}</svg>${tbl}<p class="fig-note">${o.note}</p></figure>`;
}

// ---------- piezas ----------
const incRow = (L, r) => {
  const st = incSrcType(r);
  const insts = r.instituciones.join('|');
  const text = [r.id, loc(r, 'titulo', L), loc(r, 'resumen', L), cName(L, r.pais), r.instituciones.map((i) => ORG[i] ? loc(ORG[i], 'nombre', L) : i).join(' '), r.fuentes.map((s) => SRC[s]?.nombre).join(' ')].join(' ');
  return `<tr data-date="${esc(iso10(toDate(r.fecha_evento)))}" data-f-pais="${esc(r.pais)}" data-f-region="${esc(r.region)}" data-f-modo="${esc(r.modalidad)}" data-f-sustancia="${esc(r.sustancia)}" data-f-tipo="${esc(r.categoria)}" data-f-inst="${esc(insts)}" data-f-fuente="${esc(st)}" data-f-verif="${esc(r.verificacion)}" data-text="${esc(text)}">
<td class="mono"><a href="${u(L, `/incidents/${r.id}/`)}">${esc(r.id)}</a></td><td class="nowrap">${esc(fmtDate(L, r.fecha_evento))}</td><td>${esc(cName(L, r.pais))}</td><td>${modePill(L, r.modalidad)}</td><td><a href="${u(L, `/incidents/${r.id}/`)}">${esc(loc(r, 'titulo', L))}</a></td><td class="num">${kgTxt(L, r)}</td><td>${verifBadge(L, r.verificacion)} ${srcBadge(L, st)}</td></tr>`;
};
const latestItems = (L) => {
  const items = [];
  INC.forEach((r) => items.push({ pub: r.fecha_publicacion, ev: r.fecha_evento, kind: 'incident', title: loc(r, 'titulo', L), url: u(L, `/incidents/${r.id}/`), country: cName(L, r.pais), mode: r.modalidad, id: r.id }));
  OPS.forEach((o) => items.push({ pub: o.fecha_publicacion, ev: o.fecha, kind: 'operation', title: loc(o, 'nombre', L), url: u(L, `/operations/#${o.id}`), country: o.paises.map((p) => cName(L, p)).join(', '), mode: o.modalidad, id: o.id }));
  REPS.forEach((r) => items.push({ pub: r.fecha, ev: r.fecha, kind: 'report', title: loc(r, 'titulo', L), url: u(L, `/reports/${r.id}/`), country: cName(L, 'Guyana'), id: r.id }));
  return items.sort((a, b) => b.pub.localeCompare(a.pub) || (toDate(b.ev) || 0) - (toDate(a.ev) || 0));
};
const latestLi = (L, x) => `<li><div class="li-meta"><span class="tag">${esc(S[L].types[x.kind] || x.kind)}</span>${x.mode ? modePill(L, x.mode) : ''}<span>${esc(x.country)}</span><span class="dim">${esc(S[L].col.event_date)}: ${esc(fmtDate(L, x.ev))} · ${esc(S[L].col.pub_date)}: ${esc(fmtDate(L, x.pub))}</span></div><a href="${x.url}">${esc(x.title)}</a></li>`;

// ---------- páginas ----------
function pageHome(L) {
  const T = S[L];
  const periods = ['90d', '12m', 'all'];
  const kpiSet = (p) => {
    const inc = INC.filter((r) => r.cuenta_en_estadisticas && inPeriod(r.fecha_evento, p));
    const kg = inc.filter((r) => r.cantidad != null);
    const ops = OPS.filter((o) => inPeriod(o.fecha, p));
    const cs = new Set([...inc.map((r) => r.iso3), ...ops.flatMap((o) => o.iso3)].filter((i) => CBY[i]?.centroide));
    const val = kg.reduce((s, r) => s + r.cantidad * priceOf(r.destino), 0);
    const from = periodStart(p); const q = from ? `?desde=${iso10(from)}` : '';
    const k = (name, v, href) => `<a class="kpi" href="${href}"><span class="k-n">${esc(name)}</span><span class="k-v">${v}</span></a>`;
    return `<div class="kpis" data-p="${p}"${p === 'all' ? '' : ' hidden'}>${k(T.k_kg, `${nf(L, kg.reduce((s, r) => s + r.cantidad, 0))}&nbsp;kg`, u(L, `/incidents/${q}`))}${k(T.k_cases, nf(L, inc.length), u(L, `/incidents/${q}`))}${k(T.k_ops, nf(L, ops.length), u(L, `/operations/${q}`))}${k(T.k_countries, nf(L, cs.size), u(L, '/countries/'))}${k(T.k_value, kg.length ? usdShort(L, val) : '—', u(L, '/analysis/#valor'))}</div>`;
  };
  const tableRows = (p) => { const by = {}; INC.filter((r) => r.cuenta_en_estadisticas && r.cantidad != null && inPeriod(r.fecha_evento, p)).forEach((r) => { by[r.iso3] = (by[r.iso3] || 0) + r.cantidad; }); return Object.entries(by).sort((a, b) => b[1] - a[1]).map(([i, kg]) => `<tr data-p="${p}"${p === 'all' ? '' : ' hidden'}><td><a href="${u(L, `/countries/${CBY[i].slug}/`)}">${esc(cByIso(L, i))}</a></td><td class="num">${nf(L, kg)} kg</td></tr>`).join(''); };
  const latest = latestItems(L).slice(0, 6).map((x) => latestLi(L, x)).join('');
  const ctry = CTRY.filter((c) => c.centroide).map((c) => { const n = INC.filter((r) => r.iso3 === c.iso3).length; return `<li><a href="${u(L, `/countries/${c.slug}/`)}"><b>${esc(L === 'es' ? c.nombre_es : c.nombre_en)}</b><span>${n} ${esc(n === 1 ? (L === 'es' ? 'caso' : 'incident') : S[L].types.incident.toLowerCase())}</span></a></li>`; }).join('');
  const rep = REPS.slice().sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 2).map((r) => `<li><span class="tag">${esc(T.rep_weekly)}</span> <a href="${u(L, `/reports/${r.id}/`)}">${esc(loc(r, 'titulo', L))}</a> <span class="dim">${esc(fmtDate(L, r.fecha))}</span></li>`).join('')
    + `<li><span class="tag tag-an">${esc(T.analysis_label)}</span> <a href="${u(L, '/analysis/#globo')}">${esc(T.an_balloon_h)}</a></li><li><span class="tag tag-an">${esc(T.analysis_label)}</span> <a href="${u(L, '/analysis/#valor')}">${esc(T.an_value_h)}</a></li>`;
  const body = `
<section class="home-top">
  <h1 class="h1">${esc(L === 'es' ? 'Narcotráfico transnacional en Centroamérica, el Caribe y las Guayanas' : 'Transnational drug trafficking in Central America, the Caribbean and the Guianas')}</h1>
  <p class="lead">${esc(T.site_desc)}</p>
  <div class="home-search"><label for="q2" class="sr">${esc(T.search_label)}</label><input id="q2" type="search" data-proxy="q" placeholder="${esc(T.search_ph)}" autocomplete="off"></div>
  <div class="bar-row"><p class="upd">${esc(T.updated)}: <b class="mono">${esc(fmtDate(L, REF))}</b></p>
  <div class="period" role="group" aria-label="${esc(T.period)}"><span class="lbl">${esc(T.period)}</span>${periods.map((p) => `<a href="?periodo=${p}" data-period-link="${p}">${esc(T.periods[p])}</a>`).join('')}</div></div>
  ${periods.map(kpiSet).join('')}
  <p class="note">${esc(T.k_note)}</p>
</section>
<section class="sec" aria-labelledby="h-map"><h2 id="h-map">${esc(T.map_h)}</h2><p class="note">${esc(T.map_note)}</p>
  <div class="map-wrap">${mapSvg(L, { periods, strips: false, id: 'home' })}</div>
  <div class="legend"><span><i class="lg bub"></i>${L === 'es' ? 'Cocaína incautada por país' : 'Cocaine seized by country'}</span><span><i class="lg m-air"></i>${esc(T.modes['Aéreo'])}</span><span><i class="lg m-sea"></i>${esc(T.modes['Marítimo'])}</span><span><i class="lg m-land"></i>${esc(T.modes['Terrestre'])}</span></div>
  <details class="alt"><summary>${esc(T.map_table)}</summary><table><thead><tr><th>${esc(T.col.country)}</th><th class="num">${esc(T.col.kg)}</th></tr></thead><tbody>${periods.map(tableRows).join('')}</tbody></table></details>
</section>
<div class="two">
<section class="sec" aria-labelledby="h-latest"><h2 id="h-latest">${esc(T.latest_h)}</h2><ul class="latest">${latest}</ul><p><a class="more" href="${u(L, '/latest/')}">${esc(T.all_latest)} →</a></p></section>
<section class="sec" aria-labelledby="h-ctry"><h2 id="h-ctry">${esc(T.countries_h)}</h2><ul class="ctry-grid">${ctry}</ul><p><a class="more" href="${u(L, '/countries/')}">${esc(T.all_countries)} →</a></p></section>
</div>
<div class="two">
<section class="sec" aria-labelledby="h-rep"><h2 id="h-rep">${esc(T.reports_h)}</h2><ul class="plain">${rep}</ul></section>
<section class="sec cta" aria-labelledby="h-data"><h2 id="h-data">${esc(T.data_h)}</h2><p>${esc(T.data_cta)}</p><p><a class="btn" href="${u(L, '/data/')}">${esc(T.go_data)}</a></p></section>
</div>`;
  return layout(L, { path: '/', section: '/', body, jsonld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'NarcoWatch', url: SITE + '/', inLanguage: L } });
}

function filterForm(L, kinds, count) {
  const T = S[L];
  const opt = (vals, lab) => `<option value="">${esc(T.all)}</option>` + vals.map((v) => `<option value="${esc(v)}">${esc(lab ? lab(v) : v)}</option>`).join('');
  const regions = [...new Set(INC.map((r) => r.region))].sort();
  const countries = [...new Set([...INC.map((r) => r.pais), ...OPS.flatMap((o) => o.paises)])].sort((a, b) => cName(L, a).localeCompare(cName(L, b), L));
  const insts = [...new Set([...INC.flatMap((r) => r.instituciones), ...OPS.flatMap((o) => o.instituciones)])].sort((a, b) => loc(ORG[a], 'nombre', L).localeCompare(loc(ORG[b], 'nombre', L), L));
  const regLab = (r) => L === 'es' ? r : ({ 'Guayanas': 'The Guianas', 'Sudamérica': 'South America', 'Centroamérica': 'Central America', 'Caribe': 'Caribbean', 'Norteamérica': 'North America' })[r] || r;
  const f = {
    desde: `<label>${esc(T.f_from)}<input type="date" name="desde" min="2020-01-01" max="${REF}"></label>`,
    hasta: `<label>${esc(T.f_to)}<input type="date" name="hasta" min="2020-01-01" max="${REF}"></label>`,
    pais: `<label>${esc(T.f_country)}<select name="pais">${opt(countries, (v) => cName(L, v))}</select></label>`,
    region: `<label>${esc(T.f_region)}<select name="region">${opt(regions, regLab)}</select></label>`,
    modo: `<label>${esc(T.f_mode)}<select name="modo">${opt(['Aéreo', 'Marítimo', 'Terrestre', 'Sin precisar'], (v) => T.modes[v])}</select></label>`,
    sustancia: `<label>${esc(T.f_substance)}<select name="sustancia">${opt(['cocaína'], (v) => T.substances[v])}</select></label>`,
    tipo: `<label>${esc(T.f_type)}<select name="tipo">${opt(['incautacion'], (v) => T.cat[v])}</select></label>`,
    inst: `<label>${esc(T.f_inst)}<select name="inst">${opt(insts, (v) => loc(ORG[v], 'nombre', L))}</select></label>`,
    fuente: `<label>${esc(T.f_srctype)}<select name="fuente">${opt(['oficial', 'analisis', 'prensa'], (v) => T.src_types[v])}</select></label>`,
    verif: `<label>${esc(T.f_verif)}<select name="verif">${opt(['varias_fuentes', 'fuente_unica', 'basado_en_resumen'], (v) => T.verif[v])}</select></label>`,
    q: `<label class="wide">${esc(T.f_q)}<input type="search" name="q" autocomplete="off"></label>`,
  };
  return `<form class="filters" data-filter-form aria-label="${esc(T.filters)}" onsubmit="return false">${kinds.map((k) => f[k]).join('')}<button type="reset" class="btn-sec" data-reset>${esc(T.reset)}</button></form>
<div class="f-status" aria-live="polite"><span data-count>${count || ''}</span> <span data-active></span></div>`;
}

function pageIncidents(L) {
  const T = S[L];
  const rows = INC.slice().sort((a, b) => (toDate(b.fecha_evento) || 0) - (toDate(a.fecha_evento) || 0));
  const csv = rows.map((r) => ({ id: r.id, fecha_evento: r.fecha_evento, fecha_publicacion: r.fecha_publicacion, pais: cName(L, r.pais), region: r.region, modalidad: T.modes[r.modalidad], categoria: T.cat[r.categoria], sustancia: T.substances[r.sustancia], cantidad: r.cantidad, unidad: r.unidad, destino: r.destino, titulo: loc(r, 'titulo', L), verificacion: T.verif[r.verificacion], fuentes: r.fuentes.map((s) => SRC[s]?.url).join(' '), url: `${SITE}/${L}/incidents/${r.id}/` }));
  const body = `<h1 class="h1">${esc(T.inc_h)}</h1><p class="lead">${esc(T.inc_intro)}</p>
${filterForm(L, ['desde', 'hasta', 'pais', 'region', 'modo', 'sustancia', 'tipo', 'inst', 'fuente', 'verif', 'q'], T.results(rows.length, rows.length))}
<p><button type="button" class="btn-sec" data-dl="incidentes">${esc(T.download_view)}</button></p>
<div class="tbl"><table data-filter-table data-page-size="25"><caption class="sr">${esc(T.inc_h)}</caption><thead><tr><th>${esc(T.col.id)}</th><th>${esc(T.col.event_date)}</th><th>${esc(T.col.country)}</th><th>${esc(T.col.mode)}</th><th>${esc(T.col.title)}</th><th class="num">${esc(T.col.kg)}</th><th>${esc(T.col.verif)}</th></tr></thead><tbody>${rows.map((r) => incRow(L, r)).join('')}</tbody></table></div>
<p class="empty" data-empty hidden>${esc(T.none_records)}</p><nav class="pager" data-pager aria-label="pagination"></nav>
<script type="application/json" id="rows-data">${JSON.stringify(csv).replace(/</g, '\\u003c')}</script>`;
  return layout(L, { path: '/incidents/', section: '/incidents/', title: T.inc_h, body });
}

function pageIncident(L, r) {
  const T = S[L];
  const url = `${SITE}/${L}/incidents/${r.id}/`;
  const hist = REVS.filter((v) => v.registro === r.id || v.registro === '*').sort((a, b) => a.fecha.localeCompare(b.fecha));
  const cite = T.cite_tpl({ year: r.fecha_publicacion.slice(0, 4), title: loc(r, 'titulo', L), id: r.id, pub: fmtDate(L, r.fecha_publicacion), url, today: fmtDate(L, TODAY) });
  const insts = r.instituciones.length ? r.instituciones.map((i) => `<li>${esc(loc(ORG[i], 'nombre', L))}</li>`).join('') : `<li class="nd">${esc(T.unknown)}</li>`;
  const srcs = r.fuentes.map((s) => { const x = SRC[s]; return `<li>${srcBadge(L, x.tipo)} ${extLink(x.url, x.nombre || x.dominio)} <span class="dim">${esc(x.dominio)}</span></li>`; }).join('');
  const lims = (r[`limitaciones_${L}`] || []).length ? r[`limitaciones_${L}`].map((x) => `<li>${esc(x)}</li>`).join('') : `<li>${esc(T.i_no_limits)}</li>`;
  const ops = r.operaciones_relacionadas.map((id) => { const o = OPS.find((x) => x.id === id); return `<li><a href="${u(L, `/operations/#${id}`)}" class="mono">${esc(id)}</a> ${esc(loc(o, 'nombre', L))}</li>`; }).join('');
  const dest = r.destino && r.destino !== 'Sin informar' ? (L === 'es' ? r.destino : ({ 'EE.UU.': 'United States', 'Europa': 'Europe', 'EE.UU. y Europa': 'US and Europe' })[r.destino] || r.destino) : `<span class="nd">${esc(T.unknown)}</span>`;
  const dl = (k, v) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
  const body = `<nav class="crumbs" aria-label="breadcrumb"><a href="${u(L, '/incidents/')}">${esc(T.nav['/incidents/'])}</a> / <span class="mono">${esc(r.id)}</span></nav>
<article class="record">
<header><p class="mono id">${esc(r.id)}</p><h1 class="h1">${esc(loc(r, 'titulo', L))}</h1>
<p class="rec-meta">${modePill(L, r.modalidad)} ${verifBadge(L, r.verificacion)} <span class="badge ed">${esc(T.editorial[r.estado_editorial])}</span></p></header>
<p class="label-fact">${esc(T.fact_label)}</p>
<p class="summary">${esc(loc(r, 'resumen', L))}</p>
<section><h2>${esc(T.i_facts)}</h2><dl class="facts">
${dl(T.i_event, esc(fmtDate(L, r.fecha_evento)))}${dl(T.i_pub, esc(fmtDate(L, r.fecha_publicacion)))}${dl(T.i_upd, esc(fmtDate(L, r.fecha_actualizacion)))}
${dl(T.i_country, `<a href="${u(L, `/countries/${CBY[r.iso3]?.slug}/`)}">${esc(cName(L, r.pais))}</a>`)}${dl(T.i_region, esc(r.region))}${dl(T.i_mode, esc(T.modes[r.modalidad]))}
${dl(T.i_cat, esc(T.cat[r.categoria]))}${dl(T.i_subst, esc(T.substances[r.sustancia]))}${dl(T.i_qty, kgTxt(L, r))}${dl(T.i_dest, dest)}
</dl></section>
<div class="two">
<section><h2>${esc(T.i_inst)}</h2><ul>${insts}</ul></section>
<section><h2>${esc(T.i_sources)}</h2><ul class="srcs">${srcs}</ul></section>
</div>
<div class="two">
<section><h2>${esc(T.i_verif)}</h2><p>${verifBadge(L, r.verificacion)} ${esc(T.verif_d[r.verificacion])}</p></section>
<section><h2>${esc(T.i_limits)}</h2><ul>${lims}</ul></section>
</div>
${ops ? `<section><h2>${esc(T.i_related_ops)}</h2><ul>${ops}</ul></section>` : ''}
<section><h2>${esc(T.i_history)}</h2><ol class="hist">${hist.map((h) => `<li><span class="mono">${esc(h.fecha)}</span> ${esc(loc(h, 'nota', L))}</li>`).join('')}</ol></section>
<section class="cite"><h2>${esc(T.i_cite)}</h2><p id="cite-text">${esc(cite)}</p><p><button type="button" class="btn-sec" data-copy="#cite-text">${esc(T.i_copy)}</button></p>
<h2>${esc(T.i_share)}</h2><p><code id="perma">${esc(url)}</code> <button type="button" class="btn-sec" data-copy="#perma">${esc(T.i_copy_link)}</button></p></section>
</article>`;
  const jsonld = { '@context': 'https://schema.org', '@type': 'Event', name: loc(r, 'titulo', L), startDate: r.fecha_evento, location: { '@type': 'Country', name: cName(L, r.pais) }, description: loc(r, 'resumen', L), identifier: r.id, url };
  return layout(L, { path: `/incidents/${r.id}/`, section: '/incidents/', title: `${r.id} · ${loc(r, 'titulo', L)}`, desc: loc(r, 'resumen', L).slice(0, 160), body, jsonld });
}

function pageLatest(L) {
  const T = S[L];
  const items = latestItems(L);
  const body = `<h1 class="h1">${esc(T.nav['/latest/'])}</h1><p class="lead">${esc(L === 'es' ? 'Todo lo publicado en el observatorio, del más reciente al más antiguo. Cada entrada muestra la fecha del hecho y la fecha en que se incorporó.' : 'Everything published on the observatory, newest first. Each entry shows the event date and the date it was added.')}</p><ul class="latest">${items.map((x) => latestLi(L, x)).join('')}</ul>`;
  return layout(L, { path: '/latest/', section: '/latest/', title: T.nav['/latest/'], body });
}

function pageCountries(L) {
  const T = S[L];
  const cards = CTRY.filter((c) => c.centroide).map((c) => {
    const inc = INC.filter((r) => r.iso3 === c.iso3), ops = OPS.filter((o) => o.iso3.includes(c.iso3));
    const kg = inc.filter((r) => r.cantidad != null && r.cuenta_en_estadisticas).reduce((s, r) => s + r.cantidad, 0);
    return `<li><a href="${u(L, `/countries/${c.slug}/`)}"><b>${esc(L === 'es' ? c.nombre_es : c.nombre_en)}</b><span class="dim">${esc(L === 'es' ? c.region : c.region_en)}</span><span>${inc.length} ${esc(inc.length === 1 ? (L === 'es' ? 'caso' : 'incident') : T.types.incident.toLowerCase())} · ${ops.length} ${esc(ops.length === 1 ? (L === 'es' ? 'operación' : 'operation') : T.types.operation.toLowerCase())}${kg ? ` · ${nf(L, kg)} kg` : ''}</span></a></li>`;
  }).join('');
  const body = `<h1 class="h1">${esc(T.nav['/countries/'])}</h1><p class="lead">${esc(T.countries_intro)}</p><ul class="ctry-grid big">${cards}</ul>`;
  return layout(L, { path: '/countries/', section: '/countries/', title: T.nav['/countries/'], body });
}

function pageCountry(L, c) {
  const T = S[L];
  const name = L === 'es' ? c.nombre_es : c.nombre_en;
  const inc = INC.filter((r) => r.iso3 === c.iso3).sort((a, b) => (toDate(b.fecha_evento) || 0) - (toDate(a.fecha_evento) || 0));
  const ops = OPS.filter((o) => o.iso3.includes(c.iso3)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const kgInc = inc.filter((r) => r.cantidad != null && r.cuenta_en_estadisticas);
  const kg = kgInc.reduce((s, r) => s + r.cantidad, 0);
  const byMode = MODES.map((m) => ({ m, n: inc.filter((r) => r.modalidad === m).length, kg: inc.filter((r) => r.modalidad === m && r.cantidad != null).reduce((s, r) => s + r.cantidad, 0) }));
  const topMode = byMode.slice().sort((a, b) => b.n - a.n)[0];
  const annual = STATS.filter((s) => s.tipo === 'incautacion_anual' && s.iso3 === c.iso3).sort((a, b) => a.anio - b.anio);
  const strips = STATS.filter((s) => s.tipo === 'pistas_reporte' && s.iso3 === c.iso3).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const insts = ORGS.filter((o) => o.iso3 === c.iso3 || inc.some((r) => r.instituciones.includes(o.id)) && o.iso3 === c.iso3);
  const foreign = ORGS.filter((o) => o.iso3 !== c.iso3 && (inc.some((r) => r.instituciones.includes(o.id)) || ops.some((x) => x.instituciones.includes(o.id))));
  const routes = RUTAS.filter((r) => r.paises.includes(c.nombre_es));
  const offSrc = [...new Set([...inc.flatMap((r) => r.fuentes), ...ops.flatMap((o) => o.fuentes), ...strips.flatMap((s) => s.fuentes)])].map((s) => SRC[s]).filter((s) => s && s.tipo === 'oficial');
  const research = DECS.filter((d) => JSON.stringify(d).includes(c.nombre_es) || JSON.stringify(d).includes(c.nombre_en));
  const auto = T.c_auto({ cases: inc.length, ops: ops.length, name, kg: kg ? nf(L, kg) : null, mode: topMode && topMode.n ? T.modes[topMode.m].toLowerCase() : null });
  const prof = c[`perfil_${L}`] || {};
  const sec = (h, html) => `<section class="sec"><h2>${esc(h)}</h2>${html}</section>`;
  const pending = `<p class="nd">${esc(T.c_pending)}</p>`;
  const annualChart = annual.length ? barChart(L, { title: T.c_annual, meta: `${annual[0].anio}–${annual[annual.length - 1].anio} · ${T.t}`, rows: annual.map((s) => ({ label: String(s.anio), v: s.valor, txt: `${nf(L, s.valor, 1)} t` })), c1: L === 'es' ? 'Año' : 'Year', c2: 't', ml: 60, note: `${esc(T.c_annual_note)} ${L === 'es' ? 'Fuente' : 'Source'}: ${annual.map((s) => extLink(SRC[s.fuentes[0]]?.url, SRC[s.fuentes[0]]?.nombre)).filter((v, i, a) => a.indexOf(v) === i).join(', ')}. ${L === 'es' ? 'Actualizado' : 'Updated'}: ${esc(fmtDate(L, REF))}.` }) : '';
  const body = `<nav class="crumbs" aria-label="breadcrumb"><a href="${u(L, '/countries/')}">${esc(T.nav['/countries/'])}</a> / ${esc(name)}</nav>
<h1 class="h1">${esc(name)}</h1><p class="dim">${esc(L === 'es' ? c.region : c.region_en)}</p>
<div class="two country-top"><div>
${sec(T.c_summary, `<p class="label-fact">${esc(T.fact_label)}</p><p>${esc(auto)}</p>${prof.resumen ? `<p>${esc(prof.resumen)}</p>` : ''}`)}
${sec(T.c_stats, `<dl class="facts"><div><dt>${esc(T.k_cases)}</dt><dd class="num">${inc.length}</dd></div><div><dt>${esc(T.k_kg)}</dt><dd class="num">${kg ? nf(L, kg) + ' kg' : `<span class="nd">${esc(T.not_published)}</span>`}</dd></div><div><dt>${esc(T.k_ops)}</dt><dd class="num">${ops.length}</dd></div><div><dt>${esc(T.c_strips)}</dt><dd>${strips.length ? strips.map((s) => `${s.valor == null ? '—' : nf(L, s.valor)} (${esc(loc(s, 'periodo', L))}, ${esc(s.fecha)})`).join('<br>') : `<span class="nd">${esc(T.none_records)}</span>`}</dd></div></dl>${annualChart}`)}
</div><div class="map-wrap small">${mapSvg(L, { highlight: c.iso3, strips: true, id: 'c-' + c.slug, label: name })}</div></div>
${sec(T.c_modes, `<table><thead><tr><th>${esc(T.col.mode)}</th><th class="num">${esc(T.m_cases)}</th><th class="num">${esc(T.col.kg)}</th></tr></thead><tbody>${byMode.map((x) => `<tr><td>${modePill(L, x.m)}</td><td class="num">${x.n}</td><td class="num">${x.kg ? nf(L, x.kg) + ' kg' : (x.n ? `<span class="nd">${esc(T.not_published)}</span>` : '0')}</td></tr>`).join('')}</tbody></table>${routes.length ? `<h3>${esc(T.c_routes)}</h3><ul>${routes.map((r) => `<li>${modePill(L, r.modalidad)} ${esc(loc(r, 'o', L))} → ${esc(loc(r, 'd', L))} <span class="dim">(${esc(T.trend[r.estado.es] || r.estado[L])})</span></li>`).join('')}</ul>` : ''}`)}
<div class="two">
${sec(T.c_inst, insts.length || foreign.length ? `<ul>${insts.map((o) => `<li>${esc(loc(o, 'nombre', L))}</li>`).join('')}</ul>${foreign.length ? `<p class="dim">${L === 'es' ? 'Agencias extranjeras o multinacionales con actuación documentada' : 'Foreign or multinational agencies with documented activity'}:</p><ul>${foreign.map((o) => `<li>${esc(loc(o, 'nombre', L))}</li>`).join('')}</ul>` : ''}` : pending)}
${sec(T.c_official, offSrc.length ? `<ul>${offSrc.map((s) => `<li>${extLink(s.url, s.nombre)} <span class="dim">${esc(s.dominio)}</span></li>`).join('')}</ul>` : pending)}
</div>
${sec(T.c_context, prof.contexto ? `<p>${esc(prof.contexto)}</p>` : pending)}
<div class="two">${sec(T.c_legal, prof.marco ? `<p>${esc(prof.marco)}</p>` : pending)}${sec(T.c_coop, prof.cooperacion ? `<p>${esc(prof.cooperacion)}</p>` : pending)}</div>
${sec(T.c_recent, `<ul class="latest">${[...inc.map((r) => ({ pub: r.fecha_publicacion, ev: r.fecha_evento, kind: 'incident', title: loc(r, 'titulo', L), url: u(L, `/incidents/${r.id}/`), country: name, mode: r.modalidad })), ...ops.map((o) => ({ pub: o.fecha_publicacion, ev: o.fecha, kind: 'operation', title: loc(o, 'nombre', L), url: u(L, `/operations/#${o.id}`), country: o.paises.map((p) => cName(L, p)).join(', '), mode: o.modalidad }))].sort((a, b) => (toDate(b.ev) || 0) - (toDate(a.ev) || 0)).slice(0, 8).map((x) => latestLi(L, x)).join('') || `<li class="nd">${esc(T.none_records)}</li>`}</ul>`)}
${sec(T.c_research, research.length ? `<ul>${research.map((d) => `<li><span class="mono">${esc(d.fecha)}</span> ${esc(loc(d, 'hecho', L))} — <a href="${u(L, '/analysis/#globo')}">${esc(T.an_balloon_h)}</a></li>`).join('')}</ul>` : pending)}`;
  return layout(L, { path: `/countries/${c.slug}/`, section: '/countries/', title: name, desc: auto, body, jsonld: { '@context': 'https://schema.org', '@type': 'Country', name } });
}

function pageModes(L) {
  const T = S[L];
  const counted = INC.filter((r) => r.cuenta_en_estadisticas);
  const rows = MODES.map((m) => { const x = counted.filter((r) => r.modalidad === m); return { m, n: x.length, kg: x.filter((r) => r.cantidad != null).reduce((s, r) => s + r.cantidad, 0) }; });
  const tot = rows.reduce((s, r) => s + r.kg, 0);
  const chart = barChart(L, { title: T.m_share, meta: `${L === 'es' ? 'Todo el registro' : 'Full record'} · kg · ${L === 'es' ? 'casos con peso publicado' : 'incidents with a published weight'}`, rows: rows.map((r) => ({ label: T.modes[r.m], v: r.kg, txt: `${nf(L, r.kg)} kg (${tot ? Math.round(r.kg / tot * 100) : 0}%)`, cls: 'm-' + slugMode(r.m) })), c1: T.col.mode, c2: 'kg', ml: 90, note: `${L === 'es' ? 'Universo: casos individuales registrados por NarcoWatch; las operaciones enlazadas a un caso no se suman dos veces. Fuente: base de datos NarcoWatch' : 'Universe: individual incidents recorded by NarcoWatch; operations linked to an incident are not counted twice. Source: NarcoWatch database'}. ${L === 'es' ? 'Actualizado' : 'Updated'}: ${esc(fmtDate(L, REF))}. <a href="${BASE}/data/v1/incidents.csv">${L === 'es' ? 'Descargar datos' : 'Download data'}</a>.` });
  const per = MODES.map((m) => {
    const rs = RUTAS.filter((r) => r.modalidad === m);
    const inc = counted.filter((r) => r.modalidad === m).sort((a, b) => (toDate(b.fecha_evento) || 0) - (toDate(a.fecha_evento) || 0));
    return `<section class="sec" id="${slugMode(m)}"><h2>${modePill(L, m)} ${esc(T.modes[m])}</h2>
<p>${rows.find((r) => r.m === m).n} ${esc(T.types.incident.toLowerCase())} · ${nf(L, rows.find((r) => r.m === m).kg)} kg</p>
<h3>${esc(T.m_routes)}</h3><ul>${rs.map((r) => `<li>${esc(loc(r, 'o', L))} → ${esc(loc(r, 'd', L))} <span class="badge t-${slugTrend(r.estado.es)}">${esc(T.trend[r.estado.es] || r.estado[L])}</span> <span class="dim">${esc(loc(r, 'desc', L))}.</span> ${extLink(r.url, r.fuente)}</li>`).join('')}</ul>
<h3>${esc(T.m_cases)}</h3><ul>${inc.slice(0, 6).map((r) => `<li><a href="${u(L, `/incidents/${r.id}/`)}">${esc(loc(r, 'titulo', L))}</a> <span class="dim">${esc(fmtDate(L, r.fecha_evento))}</span></li>`).join('')}</ul></section>`;
  }).join('');
  const body = `<h1 class="h1">${esc(T.modes_h)}</h1><p class="lead">${esc(T.modes_intro)}</p>${chart}${per}`;
  return layout(L, { path: '/modes/', section: '/modes/', title: T.modes_h, body });
}
const slugTrend = (s) => ({ 'En aumento': 'up', 'En declive': 'down', 'Activa': 'active', 'Indicios': 'signs' })[s] || 'na';

function pageOperations(L) {
  const T = S[L];
  const rows = OPS.slice().sort((a, b) => b.fecha.localeCompare(a.fecha));
  const csv = rows.map((o) => ({ id: o.id, fecha: o.fecha, nombre: loc(o, 'nombre', L), paises: o.paises.map((p) => cName(L, p)).join('; '), agencias: (o[`agencias_${L}`] || o.agencias_es).join('; '), zona: loc(o, 'zona', L), modalidad: T.modes[o.modalidad], cantidad_kg: o.cantidad, resultados: loc(o, 'resultados', L), incidente_relacionado: o.incidente_relacionado, fuentes: o.fuentes.map((s) => SRC[s]?.url).join(' ') }));
  const cards = rows.map((o) => {
    const text = [o.id, loc(o, 'nombre', L), loc(o, 'zona', L), loc(o, 'resultados', L), o.paises.map((p) => cName(L, p)).join(' '), (o[`agencias_${L}`] || []).join(' ')].join(' ');
    const st = (o.fuentes.map((s) => SRC[s]?.tipo).includes('oficial') ? 'oficial' : o.fuentes.map((s) => SRC[s]?.tipo).includes('analisis') ? 'analisis' : 'prensa');
    return `<tr id="${esc(o.id)}" data-date="${esc(iso10(toDate(o.fecha)))}" data-f-pais="${esc(o.paises.join('|'))}" data-f-modo="${esc(o.modalidad)}" data-f-inst="${esc(o.instituciones.join('|'))}" data-f-fuente="${esc(st)}" data-f-verif="${esc(o.verificacion)}" data-text="${esc(text)}">
<td class="nowrap">${esc(fmtDate(L, o.fecha))}</td><td class="op-name"><b>${esc(loc(o, 'nombre', L))}</b> <span class="op-id mono">${esc(o.id)}</span><br><span class="dim">${esc(loc(o, 'zona', L))}</span><p>${esc(loc(o, 'resultados', L))}</p>${o.incidente_relacionado ? `<p class="dim">${esc(T.op_linked)} <a class="mono" href="${u(L, `/incidents/${o.incidente_relacionado}/`)}">${esc(o.incidente_relacionado)}</a>. ${esc(T.op_not_counted)}</p>` : ''}</td><td>${esc(o.paises.map((p) => cName(L, p)).join(', '))}</td><td class="op-ag">${esc((o[`agencias_${L}`] || o.agencias_es).join(' · '))}</td><td>${modePill(L, o.modalidad)}</td><td class="num">${kgTxt(L, o)}</td><td class="op-src">${verifBadge(L, o.verificacion)} ${srcBadge(L, st)}<br>${o.fuentes.map((s) => extLink(SRC[s]?.url, SRC[s]?.nombre)).join(', ')}</td></tr>`;
  }).join('');
  const body = `<h1 class="h1">${esc(T.ops_h)}</h1><p class="lead">${esc(T.ops_intro)}</p>
${filterForm(L, ['desde', 'hasta', 'pais', 'modo', 'inst', 'fuente', 'q'], T.results(rows.length, rows.length))}
<p><button type="button" class="btn-sec" data-dl="operaciones">${esc(T.download_view)}</button></p>
<div class="tbl"><table class="ops-table" data-filter-table data-page-size="20"><thead><tr><th>${esc(T.col.date)}</th><th>${esc(T.col.name)}</th><th>${esc(T.col.countries)}</th><th>${esc(T.col.institutions)}</th><th>${esc(T.col.mode)}</th><th class="num">${esc(T.col.kg)}</th><th>${esc(T.col.source)}</th></tr></thead><tbody>${cards}</tbody></table></div>
<p class="empty" data-empty hidden>${esc(T.none_records)}</p><nav class="pager" data-pager aria-label="pagination"></nav>
<script type="application/json" id="rows-data">${JSON.stringify(csv).replace(/</g, '\\u003c')}</script>`;
  return layout(L, { path: '/operations/', section: '/operations/', title: T.ops_h, body });
}

function pageAnalysis(L) {
  const T = S[L];
  const counted = INC.filter((r) => r.cuenta_en_estadisticas && r.cantidad != null);
  const by = {}; let est = { kg: 0, v: 0 };
  counted.forEach((r) => { const p = PRECIOS.precios.find((x) => x.region === r.destino); if (p) { by[r.destino] = by[r.destino] || { kg: 0, v: 0 }; by[r.destino].kg += r.cantidad; by[r.destino].v += r.cantidad * p.usd_kg; } else { est.kg += r.cantidad; est.v += r.cantidad * PRECIOS.promedio.usd_kg; } });
  const total = Object.values(by).reduce((s, x) => s + x.v, 0) + est.v;
  const valRows = [...PRECIOS.precios.filter((p) => by[p.region]).map((p) => ({ label: `${L === 'es' ? p.region : p.region_en} (${nf(L, by[p.region].kg)} kg)`, v: by[p.region].v, txt: usdShort(L, by[p.region].v) })), { label: `${L === 'es' ? 'Sin destino o mixto' : 'No or mixed destination'} (${nf(L, est.kg)} kg)`, v: est.v, txt: usdShort(L, est.v), cls: 'est' }];
  const chart = barChart(L, { title: T.an_value_h, meta: `${L === 'es' ? 'Todo el registro · US$' : 'Full record · USD'}`, rows: valRows, c1: L === 'es' ? 'Destino' : 'Destination', c2: 'US$', ml: 230, note: `${esc(T.value_note)} ${L === 'es' ? 'Total' : 'Total'}: <b>${esc(usdShort(L, total))}</b>. ${L === 'es' ? 'Precios' : 'Prices'}: ${PRECIOS.precios.map((p) => `${esc(L === 'es' ? p.region : p.region_en)} ${nf(L, p.usd_kg)} US$/kg (${extLink(p.url, p.fuente)})`).join('; ')}. ${L === 'es' ? 'Promedio' : 'Average'}: ${nf(L, PRECIOS.promedio.usd_kg)} US$/kg — ${esc(loc(PRECIOS.promedio, 'razon', L))}` });
  const tl = DECS.slice().sort((a, b) => a.orden - b.orden).map((d) => `<li><span class="mono">${esc(d.fecha)}</span> <b>${esc(loc(d, 'actor', L))}</b>: ${esc(loc(d, 'hecho', L))} ${extLink(d.url, d.fuente)}</li>`).join('');
  const body = `<h1 class="h1">${esc(T.an_h)}</h1><p class="lead">${esc(T.an_intro)}</p>
<article class="sec article" id="globo"><h2>${esc(T.an_balloon_h)}</h2>
<p class="label-fact">${esc(T.fact_label)}</p><ol class="hist">${tl}</ol>
<p class="label-an">${esc(T.analysis_label)}</p><p>${esc(L === 'es' ? 'La presión sobre la salida marítima del norte de Venezuela desde septiembre de 2025 coincide en el tiempo con más vuelos hacia pistas del interior de Guyana y de Roraima (Brasil), con la desarticulación de una red aérea entre Brasil, Venezuela, Guyana y Surinam, y con un corredor señalado por Amapá vía Surinam.' : 'Pressure on the maritime exit from northern Venezuela since September 2025 coincides with more flights to interior airstrips in Guyana and Roraima (Brazil), the dismantling of an air network linking Brazil, Venezuela, Guyana and Suriname, and a corridor reported through Amapá via Suriname.')}</p>
<p class="label-hyp">${esc(T.hypothesis_label)}</p><p>${esc(L === 'es' ? 'Las redes desplazan parte del tráfico hacia el este y el sur (efecto globo). Con los pocos casos públicos disponibles no es posible medir cuánto volumen se desplazó; la hipótesis se contrastará con nuevos registros en Roraima, Bonfim–Lethem y Amapá.' : 'Networks are shifting part of the traffic east and south (balloon effect). With the few public cases available it is not possible to measure how much volume moved; the hypothesis will be tested against new records in Roraima, Bonfim–Lethem and Amapá.')}</p></article>
<article class="sec article" id="valor">${chart}</article>`;
  return layout(L, { path: '/analysis/', section: '/analysis/', title: T.an_h, body });
}

function pageReports(L) {
  const T = S[L];
  const list = REPS.slice().sort((a, b) => b.fecha.localeCompare(a.fecha)).map((r) => `<li><span class="tag">${esc(T.rep_weekly)}</span> <a href="${u(L, `/reports/${r.id}/`)}">${esc(loc(r, 'titulo', L))}</a> <span class="dim mono">${esc(r.id)} · ${esc(fmtDate(L, r.fecha))}</span></li>`).join('');
  return layout(L, { path: '/reports/', section: '/reports/', title: T.rep_h, body: `<h1 class="h1">${esc(T.rep_h)}</h1><p class="lead">${esc(T.rep_intro)}</p><ul class="plain big">${list}</ul>` });
}
function pageReport(L, r) {
  const T = S[L];
  const body = `<nav class="crumbs" aria-label="breadcrumb"><a href="${u(L, '/reports/')}">${esc(T.nav['/reports/'])}</a> / <span class="mono">${esc(r.id)}</span></nav>
<article class="record report"><p class="mono id">${esc(r.id)} · ${esc(T.rep_weekly)} · ${esc(fmtDate(L, r.fecha))}</p><h1 class="h1">${esc(loc(r, 'titulo', L))}</h1>
<p class="summary">${esc(loc(r, 'resumen', L))}</p><ul>${(r[`puntos_${L}`] || r.puntos_es).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
<h2>${esc(T.rep_sources)}</h2><ul class="srcs">${r.fuentes.map((s) => SRC[s] ? `<li>${srcBadge(L, SRC[s].tipo)} ${extLink(SRC[s].url, SRC[s].nombre)}</li>` : '').join('')}</ul>
<p class="noprint"><button type="button" class="btn" onclick="window.print()">${esc(T.rep_print)}</button></p></article>`;
  return layout(L, { path: `/reports/${r.id}/`, section: '/reports/', title: loc(r, 'titulo', L), body });
}

// ---------- datos abiertos ----------
const DICT = {
  incidents: [['id', 'texto', 'Identificador permanente NW-PAÍS-AÑO-NNNN', 'Permanent identifier NW-COUNTRY-YEAR-NNNN'], ['fecha_evento', 'fecha (AAAA, AAAA-MM o AAAA-MM-DD)', 'Fecha del hecho; la precisión depende de la fuente', 'Event date; precision depends on the source'], ['fecha_publicacion', 'fecha', 'Fecha en que se incorporó al observatorio', 'Date added to the observatory'], ['pais / iso3 / region', 'texto', 'País donde ocurrió el hecho, código ISO 3166-1 alfa-3 y región', 'Country where the event occurred, ISO 3166-1 alpha-3 code and region'], ['modalidad', 'categoría', 'Aéreo, Marítimo o Terrestre', 'Air, Maritime or Land'], ['categoria', 'categoría', 'Tipo de acontecimiento (incautación)', 'Event type (seizure)'], ['sustancia', 'categoría', 'Sustancia (cocaína)', 'Substance (cocaine)'], ['cantidad / unidad', 'número / texto', 'Cantidad reportada por la fuente; vacío = no publicada (no es cero)', 'Quantity reported by the source; empty = not published (not zero)'], ['destino', 'categoría', 'Destino solo si la fuente lo dice explícitamente', 'Destination only if the source states it explicitly'], ['instituciones', 'lista de ids', 'Instituciones que reportan o intervienen (ver organizations)', 'Reporting or involved agencies (see organizations)'], ['fuentes', 'lista de ids', 'Fuentes asociadas (ver sources)', 'Linked sources (see sources)'], ['verificacion', 'categoría', 'varias_fuentes, fuente_unica o basado_en_resumen', 'varias_fuentes, fuente_unica or basado_en_resumen'], ['estado_editorial', 'categoría', 'borrador, en_revision, publicado, corregido o archivado', 'draft, under review, published, corrected or archived'], ['cuenta_en_estadisticas', 'booleano', 'Si se suma en los indicadores (falso si es duplicado de otro registro)', 'Whether it counts in indicators (false if it duplicates another record)']],
};
function writeData() {
  const v = 'v1';
  const coverage = [INC.map((r) => r.fecha_evento).sort()[0], INC.map((r) => r.fecha_evento).sort().slice(-1)[0]];
  const meta = { nombre: 'NarcoWatch', version: VERSION, generado: new Date().toISOString(), cobertura: coverage, licencia: 'CC-BY-4.0', licencia_url: 'https://creativecommons.org/licenses/by/4.0/', cita: 'NarcoWatch (narcowatch.org)' };
  const sets = { incidents: INC.filter((r) => r.estado_editorial === 'publicado' || r.estado_editorial === 'corregido'), operations: OPS, statistics: STATS, reports: REPS, countries: CTRY, organizations: ORGS, sources: SRCS, verification: VER, revisions: REVS, routes: RUTAS };
  const csvCell = (x) => { if (x == null) return ''; let s = Array.isArray(x) ? x.join('; ') : typeof x === 'object' ? JSON.stringify(x) : String(x); if (/^[=+\-@]/.test(s) && isNaN(+s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  for (const [k, rows] of Object.entries(sets)) {
    write(`data/${v}/${k}.json`, JSON.stringify({ meta: { ...meta, conjunto: k, registros: rows.length }, data: rows }, null, 1));
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    write(`data/${v}/${k}.csv`, '\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n');
  }
  write(`data/${v}/datapackage.json`, JSON.stringify({ ...meta, resources: Object.entries(sets).map(([k, rows]) => ({ name: k, path: `${k}.csv`, format: 'csv', encoding: 'utf-8', registros: rows.length })) }, null, 1));
  return { meta, sets };
}

function pageData(L, info) {
  const T = S[L];
  const { meta, sets } = info;
  const rows = Object.entries(sets).map(([k, r]) => `<tr><td class="mono">${esc(k)}</td><td class="num">${r.length}</td><td><a href="${BASE}/data/v1/${k}.csv" download>CSV</a> · <a href="${BASE}/data/v1/${k}.json">JSON</a></td></tr>`).join('');
  const dict = DICT.incidents.map(([v, t, es, en]) => `<tr><td class="mono">${esc(v)}</td><td>${esc(t)}</td><td>${esc(L === 'es' ? es : en)}</td></tr>`).join('');
  const body = `<h1 class="h1">${esc(T.data_page_h)}</h1><p class="lead">${esc(T.data_intro)}</p>
<dl class="facts"><div><dt>${esc(T.d_version)}</dt><dd class="mono">${esc(meta.version)}</dd></div><div><dt>${esc(T.d_generated)}</dt><dd class="mono">${esc(meta.generado.slice(0, 16).replace('T', ' '))} UTC</dd></div><div><dt>${esc(T.d_coverage)}</dt><dd>${esc(fmtDate(L, meta.cobertura[0]))} – ${esc(fmtDate(L, meta.cobertura[1]))}</dd></div><div><dt>${esc(T.d_license)}</dt><dd><a href="https://creativecommons.org/licenses/by/4.0/deed.${L}" rel="license">CC BY 4.0</a></dd></div></dl>
<p>${esc(T.d_license_t)}</p>
<div class="tbl"><table><thead><tr><th>${L === 'es' ? 'Conjunto' : 'Dataset'}</th><th class="num">${esc(T.d_records)}</th><th>${L === 'es' ? 'Descarga' : 'Download'}</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="note">${esc(T.d_api)} <code>${SITE}/data/v1/incidents.json</code> · <a href="${BASE}/data/v1/datapackage.json">datapackage.json</a> · ${L === 'es' ? 'Formato XLSX: próxima fase.' : 'XLSX format: next phase.'}</p>
<section class="sec"><h2>${esc(T.d_dict)} · incidents</h2><div class="tbl"><table><thead><tr><th>${esc(T.d_var)}</th><th>${esc(T.d_typ)}</th><th>${esc(T.d_desc)}</th></tr></thead><tbody>${dict}</tbody></table></div></section>`;
  return layout(L, { path: '/data/', section: '/data/', title: T.data_page_h, body, jsonld: { '@context': 'https://schema.org', '@type': 'Dataset', name: 'NarcoWatch', license: 'https://creativecommons.org/licenses/by/4.0/', version: meta.version, temporalCoverage: meta.cobertura.join('/'), isAccessibleForFree: true, distribution: Object.keys(sets).map((k) => ({ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${SITE}/data/v1/${k}.csv` })) } });
}

function pageMethodology(L) {
  const T = S[L];
  global.window = global.window || {}; require('../../assets/i18n.js'); const M = { es: global.window.NW_I18N.es.method, en: global.window.NW_I18N.en.method };
  const v = Object.entries(T.verif).map(([k, n]) => `<li><b>${esc(n)}</b>: ${esc(T.verif_d[k])}</li>`).join('');
  const st = Object.entries(T.src_types).map(([k, n]) => `<li>${srcBadge(L, k)} ${esc(L === 'es' ? { oficial: 'Gobiernos, fuerzas armadas, policías y agencias públicas (dominios .gov, .gob, .mil y equivalentes).', analisis: 'Organismos internacionales y centros de investigación (UNODC, InSight Crime, GI-TOC, entre otros).', prensa: 'Medios de comunicación.' }[k] : { oficial: 'Governments, armed forces, police and public agencies (.gov, .gob, .mil and equivalent domains).', analisis: 'International bodies and research centres (UNODC, InSight Crime, GI-TOC, among others).', prensa: 'News media.' }[k])}</li>`).join('');
  const ed = Object.entries(T.editorial).map(([k, n]) => `<li><b>${esc(n)}</b></li>`).join('');
  const body = `<h1 class="h1">${esc(T.meth_h)}</h1>
<section class="sec"><h2>${L === 'es' ? 'Principios' : 'Principles'}</h2><ul>${M[L].map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>
<div class="two"><section class="sec"><h2>${esc(T.f_verif)}</h2><ul>${v}</ul></section><section class="sec"><h2>${esc(T.f_srctype)}</h2><ul class="plain">${st}</ul></section></div>
<div class="two"><section class="sec"><h2>${L === 'es' ? 'Estados editoriales' : 'Editorial statuses'}</h2><ul>${ed}</ul><p>${esc(L === 'es' ? 'El estado editorial es independiente de la verificación de fuentes. Cada corrección queda en el historial del registro, con fecha y motivo.' : 'Editorial status is independent from source verification. Every correction is kept in the record history, with date and reason.')}</p></section>
<section class="sec"><h2>${L === 'es' ? 'Duplicados y agregados' : 'Duplicates and aggregates'}</h2><p>${esc(L === 'es' ? 'Varias publicaciones sobre un mismo hecho forman un solo caso con varias fuentes. Si una operación describe un caso ya registrado, se enlazan y solo el caso se suma. Los totales nacionales anuales se guardan como estadísticas, separados de los casos. Un control automático busca casos del mismo país y mes con pesos parecidos.' : 'Several publications about the same event form one incident with several sources. If an operation describes an incident already recorded, they are linked and only the incident is counted. National annual totals are stored as statistics, separate from incidents. An automatic check flags incidents from the same country and month with similar weights.')}</p></section></div>
<section class="sec"><h2>${L === 'es' ? 'Geografía' : 'Geography'}</h2><p>${esc(L === 'es' ? 'Los mapas usan los límites de Natural Earth 1:50m (dominio público). No toman posición sobre territorios en disputa, como el Esequibo: muestran la representación de esa fuente y lo indican. Los casos se ubican por país, no por coordenadas exactas, para no exponer información operativa sensible.' : 'Maps use Natural Earth 1:50m boundaries (public domain). They take no position on disputed territories such as the Essequibo: they show that source\'s representation and say so. Incidents are placed by country, not exact coordinates, to avoid exposing sensitive operational information.')}</p></section>
<section class="sec"><h2>${L === 'es' ? 'Correcciones' : 'Corrections'}</h2><p>${esc(L === 'es' ? 'Si encuentras un error, escribe a contacto@narcowatch.org indicando el identificador del registro. Revisamos cada solicitud y, si corresponde, corregimos el registro y anotamos la corrección en su historial.' : 'If you find an error, write to contacto@narcowatch.org with the record identifier. We review every request and, where appropriate, correct the record and note the correction in its history.')}</p></section>`;
  return layout(L, { path: '/methodology/', section: '/methodology/', title: T.meth_h, body });
}

function pageAbout(L) {
  const T = S[L];
  const body = `<h1 class="h1">${esc(T.about_h)}</h1><div class="article">
<p class="lead">${esc(T.site_desc)}</p>
<p>${esc(L === 'es' ? 'NarcoWatch es un observatorio independiente. Registra incautaciones, operaciones, pistas clandestinas y rutas a partir de fuentes abiertas, y publica cada dato con su fuente para que cualquiera pueda verificarlo.' : 'NarcoWatch is an independent observatory. It records seizures, operations, clandestine airstrips and routes from open sources, and publishes every data point with its source so anyone can verify it.')}</p>
<p>${esc(L === 'es' ? 'No tiene afiliación con ningún gobierno, fuerza de seguridad ni organismo oficial, ni relación con observatorios oficiales como el Observatorio Interamericano sobre Drogas (OEA) o el Observatorio de Drogas de Colombia.' : 'It has no affiliation with any government, security force or official body, and no relation to official observatories such as the OAS Inter-American Observatory on Drugs or the Colombian Drug Observatory.')}</p>
<p>${esc(L === 'es' ? 'No publica datos personales de particulares ni información que pueda comprometer operaciones en curso.' : 'It does not publish personal data of private individuals or information that could compromise ongoing operations.')}</p>
<p>${esc(T.contact)}: contacto@narcowatch.org · <a href="/privacidad">${esc(T.privacy)}</a> · <a href="${u(L, '/methodology/')}">${esc(T.meth_h)}</a></p></div>`;
  return layout(L, { path: '/about/', section: '/about/', title: T.about_h, body });
}

// ---------- índice de búsqueda ----------
function searchIndex(L) {
  const T = S[L];
  const docs = [];
  let n = 0;
  const add = (o) => docs.push({ id: ++n, ...o });
  INC.forEach((r) => add({ type: 'incident', title: loc(r, 'titulo', L), text: `${loc(r, 'resumen', L)} ${r.id}`, country: cName(L, r.pais), date: r.fecha_evento, cat: T.modes[r.modalidad], inst: r.instituciones.map((i) => loc(ORG[i], 'nombre', L)).join(' '), src: r.fuentes.map((s) => SRC[s]?.nombre).join(' '), url: u(L, `/incidents/${r.id}/`) }));
  OPS.forEach((o) => add({ type: 'operation', title: loc(o, 'nombre', L), text: `${loc(o, 'resultados', L)} ${loc(o, 'zona', L)} ${o.id}`, country: o.paises.map((p) => cName(L, p)).join(', '), date: o.fecha, cat: T.modes[o.modalidad], inst: (o[`agencias_${L}`] || []).join(' '), src: o.fuentes.map((s) => SRC[s]?.nombre).join(' '), url: u(L, `/operations/#${o.id}`) }));
  CTRY.filter((c) => c.centroide).forEach((c) => add({ type: 'country', title: L === 'es' ? c.nombre_es : c.nombre_en, text: `${c.nombre_es} ${c.nombre_en} ${c.region} ${c.iso3}`, country: L === 'es' ? c.nombre_es : c.nombre_en, date: '', cat: L === 'es' ? c.region : c.region_en, inst: '', src: '', url: u(L, `/countries/${c.slug}/`) }));
  ORGS.forEach((o) => { const slug = CBY[o.iso3]?.slug; add({ type: 'organization', title: loc(o, 'nombre', L), text: `${o.nombre_es} ${o.nombre_en} ${o.id}`, country: cByIso(L, o.iso3), date: '', cat: L === 'es' ? o.tipo : o.tipo_en, inst: '', src: '', url: slug && CBY[o.iso3]?.centroide ? u(L, `/countries/${slug}/`) : u(L, `/operations/?inst=${o.id}`) }); });
  SRCS.forEach((s) => add({ type: 'source', title: s.nombre || s.dominio, text: `${s.dominio}`, country: '', date: '', cat: T.src_types[s.tipo], inst: '', src: '', url: s.url }));
  REPS.forEach((r) => add({ type: 'report', title: loc(r, 'titulo', L), text: `${loc(r, 'resumen', L)} ${r.id}`, country: cName(L, 'Guyana'), date: r.fecha, cat: T.rep_weekly, inst: '', src: '', url: u(L, `/reports/${r.id}/`) }));
  Object.entries(T.nav).forEach(([p, name]) => add({ type: 'page', title: name, text: '', country: '', date: '', cat: '', inst: '', src: '', url: u(L, p) }));
  add({ type: 'page', title: T.an_balloon_h, text: L === 'es' ? 'efecto globo Venezuela Guyana Brasil Roraima Amapá Surinam desplazamiento rutas' : 'balloon effect Venezuela Guyana Brazil Roraima Amapá Suriname displacement routes', country: '', date: '', cat: T.analysis_label, inst: '', src: '', url: u(L, '/analysis/#globo') });
  add({ type: 'page', title: T.an_value_h, text: L === 'es' ? 'valor precio kilo dólares destino Estados Unidos Europa' : 'value price kilo dollars destination United States Europe', country: '', date: '', cat: T.analysis_label, inst: '', src: '', url: u(L, '/analysis/#valor') });
  return docs;
}

// ---------- principal ----------
function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'static'), { recursive: true });
  for (const f of ['platform.css', 'platform.js']) fs.copyFileSync(path.join(__dirname, f), path.join(OUT, 'static', f));
  fs.copyFileSync(path.join(ROOT, 'assets', 'vendor', 'minisearch-7.1.0.js'), path.join(OUT, 'static', 'minisearch.js'));
  const info = writeData();
  let pages = 0;
  const put = (rel, html) => { write(rel, html); pages++; };
  for (const L of LANGS) {
    put(`${L}/index.html`, pageHome(L));
    put(`${L}/latest/index.html`, pageLatest(L));
    put(`${L}/incidents/index.html`, pageIncidents(L));
    INC.forEach((r) => put(`${L}/incidents/${r.id}/index.html`, pageIncident(L, r)));
    put(`${L}/countries/index.html`, pageCountries(L));
    CTRY.filter((c) => c.centroide).forEach((c) => put(`${L}/countries/${c.slug}/index.html`, pageCountry(L, c)));
    put(`${L}/modes/index.html`, pageModes(L));
    put(`${L}/operations/index.html`, pageOperations(L));
    put(`${L}/analysis/index.html`, pageAnalysis(L));
    put(`${L}/reports/index.html`, pageReports(L));
    REPS.forEach((r) => put(`${L}/reports/${r.id}/index.html`, pageReport(L, r)));
    put(`${L}/data/index.html`, pageData(L, info));
    put(`${L}/methodology/index.html`, pageMethodology(L));
    put(`${L}/about/index.html`, pageAbout(L));
    write(`static/search-${L}.json`, JSON.stringify(searchIndex(L)));
  }
  write('index.html', `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NarcoWatch</title>
<script>(function(){var l=null;try{l=localStorage.getItem('nw-lang')}catch(e){}if(l!=='es'&&l!=='en'){l=(navigator.language||'es').toLowerCase().indexOf('es')===0?'es':'en'}location.replace('${BASE}/'+l+'/')})();</script></head>
<body><p><a href="${BASE}/es/">Español</a> · <a href="${BASE}/en/">English</a></p></body></html>`);
  console.log(`Páginas: ${pages} · salida: ${path.relative(ROOT, OUT)}/ · base: ${BASE || '/'}`);
}
main();
