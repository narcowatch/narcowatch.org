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
const { writeXlsx } = require('./xlsx.js');
const DICTIONARY = require('./dictionary.js');

const ROOT = path.resolve(__dirname, '..', '..');
const CFG = require('./config.js');
const BASE = CFG.base;
const OUT = path.join(ROOT, CFG.out);
const SITE = 'https://narcowatch.org';
const BETA = BASE !== '';
const LANGS = ['es', 'en', 'pt', 'nl', 'fr'];
// Idiomas con traducción propia del observatorio (el texto de referencia es el español). Los registros
// (casos, operaciones, rutas, informes) aún no se traducen a estos idiomas y se muestran en inglés.
const XL = ['pt', 'nl', 'fr'];
const I18N = Object.fromEntries(XL.map((l) => { const f = path.join(__dirname, 'i18n', `${l}.json`); return [l, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}]; }));
const I18N_MISS = new Set();
// TP: plantilla inglesa con huecos {0}, {1}… para buscar su traducción; tx: texto fijo; txv: valor de datos (sin traducir)
const TP = (k, v) => ({ __tp: true, k, v });
const fillTP = (k, v) => k.replace(/\{(\d+)\}/g, (m, i) => (v[i] == null ? '' : v[i]));
function tx(L, es, en) {
  if (L === 'es') return es;
  const isTP = !!(en && en.__tp);
  if (L === 'en' || (!isTP && typeof en !== 'string')) return isTP ? fillTP(en.k, en.v) : en;
  const k = isTP ? en.k : en, v = isTP ? en.v : [];
  const t = I18N[L] && I18N[L][k];
  if (t == null) { if (k.trim() && /[A-Za-z]/.test(k)) I18N_MISS.add(k); return fillTP(k, v); }
  return fillTP(t, v);
}
const txv = tx; // valores de referencia (países, regiones, destinos…): también se traducen
// textos de interfaz: inglés como base y encima la traducción de cada idioma (scripts/build/i18n/strings-xx.js)
const deepMerge = (a, b) => { if (b == null) return a; if (typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a)) return b; const o = { ...a }; for (const k of Object.keys(b)) o[k] = deepMerge(a[k], b[k]); return o; };
for (const l of XL) { const f = path.join(__dirname, 'i18n', `strings-${l}.js`); S[l] = deepMerge(S.en, fs.existsSync(f) ? require(f) : {}); }

// Registros en pt/nl/fr: memoria de traducción con el texto español como clave (data/traducciones/{l}.json).
// Si el español cambia, la traducción deja de coincidir y se muestra el inglés hasta que se retraduzca.
const TM = Object.fromEntries(XL.map((l) => { const f = path.join(ROOT, 'data', 'traducciones', `${l}.json`); return [l, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}]; }));
const TM_MISS = new Set();
const needsTr = (es, en) => typeof es === 'string' && es !== en && /[A-Za-zÁ-ú]{3}/.test(es) && !/^(https?:|S-[0-9a-f]+$)/.test(es);
function trData(l, es, en) {
  if (typeof en === 'string') { if (needsTr(es, en)) { if (TM[l][es] != null) return TM[l][es]; TM_MISS.add(es); } return en; }
  if (Array.isArray(en)) return Array.isArray(es) && es.length === en.length ? en.map((x, i) => trData(l, es[i], x)) : en;
  if (en && typeof en === 'object') return Object.fromEntries(Object.entries(en).map(([k, v]) => [k, trData(l, es && typeof es === 'object' ? es[k] : undefined, v)]));
  return en;
}
function injectTr(o) {
  if (Array.isArray(o)) o.forEach(injectTr);
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) {
    const m = k.match(/^(.*)_es$/);
    if (m && `${m[1]}_en` in o) { for (const l of XL) if (!(`${m[1]}_${l}` in o)) o[`${m[1]}_${l}`] = trData(l, o[k], o[`${m[1]}_en`]); }
    else if (o[k] && typeof o[k] === 'object') injectTr(o[k]);
  }
  return o;
}
const db = (n) => injectTr(JSON.parse(fs.readFileSync(path.join(ROOT, 'db', n + '.json'), 'utf8')));
const LIVE = (r) => r.estado_editorial === 'publicado' || r.estado_editorial === 'corregido';
const INC_ALL = db('incidents'), OPS_ALL = db('operations'), CORR = db('corrections'), AGR = db('agreements');
const INC = INC_ALL.filter(LIVE), OPS = OPS_ALL.filter(LIVE), STATS = db('statistics'), REPS = db('reports'), CTRY = db('countries'), ORGS = db('organizations'), SRCS = db('sources'), REVS = db('revisions'), VER = db('verification');
const RUTAS = db('rutas'), DECS = db('decisiones'), PRECIOS = db('precios'), META = db('meta');
const GEO = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'region.geo.json'), 'utf8'));
const SRC = Object.fromEntries(SRCS.map((s) => [s.id, s]));
const ORG = Object.fromEntries(ORGS.map((o) => [o.id, o]));
// Identidad de cada país: bandera (flag-icons, MIT) y un color de su bandera. Es decorativo: los datos nunca se codifican con estos colores.
const CID = { GUY: ['gy', '#009E49'], SUR: ['sr', '#B40A2D'], VEN: ['ve', '#F2B800'], COL: ['co', '#003893'], BRA: ['br', '#009739'], ECU: ['ec', '#E8C400'], PAN: ['pa', '#DA121A'],
  CRI: ['cr', '#002B7F'], HND: ['hn', '#00A3E0'], GTM: ['gt', '#4997D0'], BLZ: ['bz', '#C8102E'], JAM: ['jm', '#1A1A1A'], HTI: ['ht', '#00209F'], DOM: ['do', '#CE1126'], TTO: ['tt', '#DA1A35'], SLV: ['sv', '#0F47AF'], NIC: ['ni', '#3E8ED0'], BHS: ['bs', '#00778B'],
  ATG: ['ag', '#CE1126'], BRB: ['bb', '#00267F'], DMA: ['dm', '#006B3F'], GRD: ['gd', '#CE1126'], KNA: ['kn', '#009E49'], LCA: ['lc', '#66CCFF'], VCT: ['vc', '#009E60'], CUB: ['cu', '#002A8F'],
  ABW: ['aw', '#418FDE'], CUW: ['cw', '#002B7F'], BES: ['bq', '#012A87'], SXM: ['sx', '#ED2939'], GLP: ['gp', '#002395'], MTQ: ['fr', '#002395'], GUF: ['gf', '#002395'],
  PRI: ['pr', '#ED0000'], VIR: ['vi', '#F4C430'], CYM: ['ky', '#012169'], TCA: ['tc', '#012169'], VGB: ['vg', '#012169'], AIA: ['ai', '#012169'], MSR: ['ms', '#012169'], USA: ['us', '#3C3B6E'], NLD: ['nl', '#AE1C28'] };
const flag = (iso3, cls = 'flag', w = 24) => CID[iso3] ? `<img class="${cls}" src="/assets/flags/${CID[iso3][0]}.svg" width="${w}" height="${Math.round(w * 0.75)}" alt="" loading="lazy" decoding="async">` : '';
const ccol = (iso3) => CID[iso3] ? ` style="--c:${CID[iso3][1]}"` : '';
const terrOf = (L, i) => (txv(L, { NLD: 'Territorio de los Países Bajos', FRA: 'Territorio de Francia', USA: 'Territorio de EE.UU.', GBR: 'Territorio del Reino Unido' }, { NLD: 'Territory of the Netherlands', FRA: 'Territory of France', USA: 'Territory of the United States', GBR: 'Territory of the United Kingdom' }))[i] || i;
const CBY = Object.fromEntries(CTRY.map((c) => [c.iso3, c]));
const CNAME = Object.fromEntries(CTRY.map((c) => [c.nombre_es, c]));
const REF = META.actualizado; // fecha de referencia de los periodos
const TODAY = new Date().toISOString().slice(0, 10);
const VERSION = REF.replace(/-/g, '.');
const MODES = ['Aéreo', 'Marítimo', 'Fluvial', 'Terrestre'];

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = (L, v, d = 0) => (v == null || isNaN(+v)) ? '' : new Intl.NumberFormat(L, { maximumFractionDigits: d, useGrouping: 'always' }).format(+v);
const usdShort = (L, v) => v >= 1e6 ? (tx(L, `${nf(L, v / 1e6, 1)} M US$`, TP(`USD {0}M`, [nf(L, v / 1e6, 1)]))) : new Intl.NumberFormat(L, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
const toDate = (f) => { const s = String(f || ''); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T00:00:00Z'); if (/^\d{4}-\d{2}$/.test(s)) return new Date(s + '-15T00:00:00Z'); if (/^\d{4}$/.test(s)) return new Date(s + '-07-01T00:00:00Z'); return null; };
const fmtDate = (L, f) => { const s = String(f || ''); if (!s) return ''; const d = toDate(s); if (!d) return s; const o = /^\d{4}-\d{2}-\d{2}$/.test(s) ? { day: 'numeric', month: 'short', year: 'numeric' } : /^\d{4}-\d{2}$/.test(s) ? { month: 'short', year: 'numeric' } : { year: 'numeric' }; return new Intl.DateTimeFormat(tx(L, 'es', 'en-GB'), { ...o, timeZone: 'UTC' }).format(d); };
const loc = (o, k, L) => o[`${k}_${L}`] ?? (XL.includes(L) ? o[`${k}_en`] : undefined) ?? o[`${k}_es`] ?? o[k] ?? '';
const cName = (L, p) => { const c = CNAME[p]; return c ? (txv(L, c.nombre_es, c.nombre_en)) : p; };
const cByIso = (L, i) => { const c = CBY[i]; return c ? (txv(L, c.nombre_es, c.nombre_en)) : i; };
const u = (L, p) => `${BASE}/${L}${p}`;
// versión por contenido de los archivos propios en /static/: cada cambio obliga al navegador a bajar la copia nueva
const SV = Object.fromEntries(['platform.css', 'platform.js', 'map.js'].map((f) => [f, require('crypto').createHash('sha1').update(fs.readFileSync(path.join(__dirname, f))).digest('hex').slice(0, 10)]));
const priceOf = (dest) => (PRECIOS.precios.find((x) => x.region === dest) || {}).usd_kg || PRECIOS.promedio.usd_kg;
const write = (rel, content) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };
const kgTxt = (L, r) => r.cantidad == null ? `<span class="nd">${S[L].not_published}</span>` : `<span class="num">${nf(L, r.cantidad)}&nbsp;${esc(r.unidad || 'kg')}</span>`;
const modePill = (L, m) => `<span class="pill m-${esc(slugMode(m))}">${esc(S[L].modes[m] || m)}</span>`;
const slugMode = (m) => ({ 'Aéreo': 'air', 'Marítimo': 'sea', 'Fluvial': 'river', 'Terrestre': 'land' })[m] || 'na';
const verifBadge = (L, v) => `<span class="badge v-${esc(v)}" title="${esc(S[L].verif_d[v] || '')}">${esc(S[L].verif[v] || v)}</span>`;
const srcBadge = (L, t) => `<span class="badge s-${esc(t)}">${esc(S[L].src_types[t] || t)}</span>`;
const extLink = (url, text) => /^https?:\/\//.test(url || '') ? `<a href="${esc(url)}" rel="noopener noreferrer" target="_blank">${esc(text)}</a>` : esc(text);
const incSrcType = (r) => { const t = (r.fuentes || []).map((s) => SRC[s]?.tipo); return t.includes('oficial') ? 'oficial' : t.includes('analisis') ? 'analisis' : 'prensa'; };
const periodStart = (p) => { const r = toDate(REF); if (p === '90d') return new Date(r - 90 * 864e5); if (p === '12m') return new Date(r - 365 * 864e5); return null; };
const inPeriod = (f, p) => { if (/^y\d{4}$/.test(p)) return String(f || '').slice(0, 4) === p.slice(1); const s = periodStart(p); return !s || (toDate(f) || 0) >= s; };
const iso10 = (d) => d.toISOString().slice(0, 10);

// ---------- plantilla ----------
function layout(L, o) {
  const T = S[L];
  const LN = { es: 'Español', en: 'English', pt: 'Português', nl: 'Nederlands', fr: 'Français' };
  const langMenu = `<details class="lang-m"><summary aria-label="${esc(T.lang_label || 'Idioma / Language')}"><span aria-hidden="true">${L.toUpperCase()}</span><span class="sr">${esc(LN[L])}</span></summary><ul>${LANGS.map((l) => `<li><a href="${u(l, o.path)}" hreflang="${l}" lang="${l}"${l === L ? ' aria-current="true"' : ''}><b>${l.toUpperCase()}</b> ${esc(LN[l])}</a></li>`).join('')}</ul></details>`;
  const trNote = T.tr_note ? `<div class="tr-note" role="note"><div class="wrap">${esc(T.tr_note)}</div></div>` : '';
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
${BETA || o.noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}
<link rel="canonical" href="${esc(canonical)}">
${LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${esc(`${SITE}/${l}${o.path}`)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${esc(`${SITE}/es${o.path}`)}">
<meta property="og:site_name" content="NarcoWatch"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(o.desc || T.site_desc)}">
<meta property="og:image" content="${o.og || `${SITE}/assets/og-${L === 'es' ? 'es' : 'en'}.png`}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/ibm-plex-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${BASE}/static/platform.css?v=${SV['platform.css']}">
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
    ${langMenu}
    <details class="menu-m"><summary>${esc(T.menu)}</summary><nav aria-label="${esc(T.menu)}"><ul>${navItems}</ul></nav></details>
  </div>
  <nav class="nav" aria-label="${esc(T.menu)}"><div class="wrap"><ul>${navItems}</ul></div></nav>
</header>
${trNote}
<main id="main" class="wrap">
${o.body}
</main>
<footer class="ftr"><div class="wrap">
  <p><b>NarcoWatch</b> · ${esc(T.footer)}</p>
  <p class="links"><a href="${u(L, '/privacy/')}">${esc(T.privacy)}</a> <span>${esc(T.contact)}: contacto@narcowatch.org</span> <a href="${u(L, '/data/')}">CC BY 4.0</a></p>
</div></footer>
<script>${o.path === '/' ? `window.NW_OLD_HASH=${JSON.stringify(OLD_HASH)};` : ''}window.NW_STR=${JSON.stringify({ types: S[L].types, none: S[L].search_none, results: null, copied: S[L].i_copied, all: S[L].all, active: S[L].active, none_records: S[L].none_records, page_of: null, prev: S[L].prev, next: S[L].next, not_published: S[L].not_published })};</script>
<script src="${BASE}/static/platform.js?v=${SV['platform.js']}" defer></script>
${o.scripts || ''}
</body>
</html>`;
}

// ---------- mapa (SVG generado en el servidor) ----------
// ---------- nombres en el mapa regional ----------
// [es, en, lon, lat, tipo, ancla]. Tipos: c = país, i = isla, s = mar. Posiciones elegidas a mano para no tapar las burbujas.
const MAP_LABELS = [
  ['México', 'Mexico', -90.6, 19.4, 'c'], ['Guatemala', 'Guatemala', -90.6, 15.4, 'c'], ['Belice', 'Belize', -88.55, 17.6, 'c', 'start'],
  ['Honduras', 'Honduras', -86.6, 14.75, 'c'], ['Nicaragua', 'Nicaragua', -85.2, 12.75, 'c'], ['Costa Rica', 'Costa Rica', -85.6, 9.0, 'c', 'end'],
  ['Panamá', 'Panama', -80.4, 7.25, 'c'], ['Colombia', 'Colombia', -73.2, 3.6, 'c'], ['Venezuela', 'Venezuela', -66.0, 6.4, 'c'],
  ['Guyana', 'Guyana', -59.0, 4.3, 'c'], ['Surinam', 'Suriname', -55.8, 3.3, 'c'], ['Guayana Fr.', 'French Guiana', -52.9, 2.6, 'c'],
  ['Brasil', 'Brazil', -59.0, 0.2, 'c'], ['Ecuador', 'Ecuador', -78.3, -0.9, 'c'], ['EE.UU.', 'United States', -82.6, 25.0, 'c', 'end'],
  ['Cuba', 'Cuba', -78.6, 21.75, 'i'], ['Jamaica', 'Jamaica', -77.3, 17.45, 'i'], ['Haití', 'Haiti', -72.7, 18.15, 'i', 'end'],
  ['Rep. Dominicana', 'Dominican Rep.', -70.3, 19.85, 'i'], ['Puerto Rico', 'Puerto Rico', -66.4, 17.55, 'i'], ['Bahamas', 'Bahamas', -76.2, 24.6, 'i'],
  ['Islas Caimán', 'Cayman Islands', -81.2, 19.75, 'i'], ['Turcas y Caicos', 'Turks and Caicos', -71.7, 22.2, 'i'],
  ['Aruba', 'Aruba', -70.3, 12.35, 'i', 'end'], ['Curazao', 'Curaçao', -69.0, 13.05, 'i'], ['Bonaire', 'Bonaire', -67.95, 11.95, 'i', 'start'],
  ['Trinidad y Tobago', 'Trinidad and Tobago', -61.3, 9.45, 'i'],
  ['Mar Caribe', 'Caribbean Sea', -75.5, 14.6, 's'], ['Océano Pacífico', 'Pacific Ocean', -86.5, 4.5, 's'], ['Océano Atlántico', 'Atlantic Ocean', -52.5, 21.5, 's'], ['Golfo de México', 'Gulf of Mexico', -90.5, 24.2, 's'],
];
// Antillas Menores y otras islas pequeñas: nombre en una columna sobre el Atlántico, con una línea hasta la isla.
const MAP_CALLOUTS = [
  ['Islas Vírgenes', 'Virgin Islands', -64.75, 18.35], ['Anguila', 'Anguilla', -63.05, 18.22], ['San Martín', 'Saint Martin', -63.06, 18.06],
  ['San Bartolomé', 'Saint Barthélemy', -62.83, 17.9], ['San Cristóbal y Nieves', 'Saint Kitts and Nevis', -62.75, 17.3], ['Antigua y Barbuda', 'Antigua and Barbuda', -61.8, 17.08],
  ['Montserrat', 'Montserrat', -62.19, 16.74], ['Guadalupe', 'Guadeloupe', -61.55, 16.2], ['Dominica', 'Dominica', -61.36, 15.42], ['Martinica', 'Martinique', -61.02, 14.64],
  ['Santa Lucía', 'Saint Lucia', -60.97, 13.9], ['Barbados', 'Barbados', -59.55, 13.17], ['San Vicente y las Granadinas', 'Saint Vincent and the Grenadines', -61.2, 13.25], ['Granada', 'Grenada', -61.68, 12.12],
];
const EL_SALVADOR = ['El Salvador', 'El Salvador', -88.9, 13.75, -89.6, 12.3];
function mapLabels(L, proj, W) {
  const i = tx(L, 0, 1);
  const txt = (x, y, s, cls, anchor = 'middle') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls}" text-anchor="${anchor}">${esc(s)}</text>`;
  let out = MAP_LABELS.map((l) => { const [x, y] = proj([l[2], l[3]]); return txt(x, y, l[i], l[4] === 'c' ? 'ml-c' : l[4] === 'i' ? 'ml-i' : 'ml-s', l[5] || 'middle'); }).join('');
  { const [a, b] = proj([EL_SALVADOR[2], EL_SALVADOR[3]]), [c, d] = proj([EL_SALVADOR[4], EL_SALVADOR[5]]); out += `<path class="ml-line" d="M${a.toFixed(1)},${b.toFixed(1)}L${c.toFixed(1)},${(d - 9).toFixed(1)}"/>` + txt(c, d, EL_SALVADOR[i], 'ml-c'); }
  const colX = proj([-57.6, 0])[0], top = proj([0, 20.4])[1], step = 13.5;
  out += MAP_CALLOUTS.map((l, k) => { const [x, y] = proj([l[2], l[3]]); const ly = top + k * step; return `<circle class="ml-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.6"/><path class="ml-line" d="M${(x + 2).toFixed(1)},${y.toFixed(1)}L${(colX - 4).toFixed(1)},${(ly - 3).toFixed(1)}"/>` + txt(colX, ly, l[i], 'ml-i', 'start'); }).join('');
  return `<g class="map-labels" aria-hidden="true">${out}</g>`;
}
function mapSvg(L, opts = {}) {
  const W = 800, H = 500;
  const frame = { type: 'Feature', geometry: { type: 'MultiPoint', coordinates: [[-93.5, -1.5], [-49, 25.5]] } };
  const proj = d3.geoMercator().fitExtent([[6, 6], [W - 6, H - 6]], frame).clipExtent([[0, 0], [W, H]]);
  const gp = d3.geoPath(proj);
  const hl = opts.highlight;
  const geoName = { BHS: 'Bahamas', ATG: 'Antigua and Barb.', BRB: 'Barbados', DMA: 'Dominica', GRD: 'Grenada', KNA: 'St. Kitts and Nevis', LCA: 'Saint Lucia', VCT: 'St. Vin. and Gren.', CUB: 'Cuba', ABW: 'Aruba', CUW: 'Curaçao', SXM: 'Sint Maarten', PRI: 'Puerto Rico', VIR: 'U.S. Virgin Is.', CYM: 'Cayman Is.', TCA: 'Turks and Caicos Is.', VGB: 'British Virgin Is.', AIA: 'Anguilla', MSR: 'Montserrat',  GUY: 'Guyana', SUR: 'Suriname', VEN: 'Venezuela', COL: 'Colombia', BRA: 'Brazil', PAN: 'Panama', CRI: 'Costa Rica', HND: 'Honduras', GTM: 'Guatemala', BLZ: 'Belize', JAM: 'Jamaica', HTI: 'Haiti', DOM: 'Dominican Rep.', TTO: 'Trinidad and Tobago', MEX: 'Mexico', NIC: 'Nicaragua', SLV: 'El Salvador', ECU: 'Ecuador' };
  const land = GEO.features.map((f) => [f, gp(f)]).filter(([, d]) => d).map(([f, d]) => `<path d="${d}" class="land${hl && geoName[hl] === f.properties.name ? ' hl' : ''}"/>`).join('');
  let routes = '';
  if (opts.routes !== false) {
    routes = RUTAS.filter((r) => r.ambito !== 'mundial' && (!hl || r.paises.includes(CBY[hl]?.nombre_es))).map((x) => {
      const a = proj([x.o_lon, x.o_lat]), b = proj([x.d_lon, x.d_lat]);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], k = x.modalidad === 'Aéreo' ? 0.22 : 0.12;
      return `<path class="rt m-${slugMode(x.modalidad)}${x.declive ? ' decl' : ''}" d="M${a[0].toFixed(1)},${a[1].toFixed(1)} Q${(mx - dy * k).toFixed(1)},${(my + dx * k).toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}"><title>${esc(`${loc(x, 'o', L)} → ${loc(x, 'd', L)} · ${S[L].modes[x.modalidad]} · ${S[L].trend[x.estado.es] || x.estado[L === 'es' ? 'es' : 'en']}`)}</title></path>`;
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
  return `<svg viewBox="0 0 ${W} ${H}" class="map-svg" role="group" data-a11y-equivalent="tabla" aria-labelledby="${opts.id || 'map'}-t"><title id="${opts.id || 'map'}-t">${esc(opts.label || S[L].map_h)}</title>${land}<g class="routes">${routes}</g>${bubbles}<g>${strips}</g>${opts.labels === false ? '' : mapLabels(L, proj, W)}</svg>`;
}

// ---------- gráficos (SVG generado en el servidor, con metadatos completos) ----------
const CH = {
  es: { units: 'Unidades', period: 'Periodo', universe: 'Universo', source: 'Fuente', updated: 'Actualizado', notes: 'Notas', dl: 'Descargar datos del gráfico (CSV)', table: 'Ver como tabla', nw: 'Base de datos NarcoWatch' },
  en: { units: 'Units', period: 'Period', universe: 'Universe', source: 'Source', updated: 'Updated', notes: 'Notes', dl: 'Download chart data (CSV)', table: 'View as table', nw: 'NarcoWatch database' },
};
for (const l of XL) CH[l] = Object.fromEntries(Object.entries(CH.en).map(([k, v]) => [k, tx(l, v, v)]));
function chartCsv(L, id, head, rows) {
  const cell = (x) => { if (x == null) return ''; const s = String(x); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  write(`data/v1/charts/${id}-${L}.csv`, '﻿' + [head.join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n') + '\r\n');
  return `${BASE}/data/v1/charts/${id}-${L}.csv`;
}
function figure(L, o, svg, csvHead, csvRows) {
  const C = CH[L];
  const href = chartCsv(L, o.id, csvHead, csvRows);
  const tbl = `<details class="alt"><summary>${C.table}</summary><div class="tbl"><table><thead><tr>${csvHead.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${csvRows.map((r) => `<tr>${r.map((v, i) => `<td${i ? ' class="num"' : ''}>${esc(typeof v === 'number' ? nf(L, v, 1) : v ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  const meta = [[C.units, esc(o.units)], [C.period, esc(o.period)], [C.universe, esc(o.universe)], [C.source, o.source || esc(C.nw)], [C.updated, esc(fmtDate(L, REF))]];
  return `<figure class="chart" id="g-${esc(o.id)}"><figcaption><b>${esc(o.title)}</b></figcaption>${svg}
<dl class="chart-meta">${meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>${o.notes ? `<p class="fig-note"><b>${C.notes}:</b> ${o.notes}</p>` : ''}
<p class="fig-dl"><a href="${href}" download>${C.dl}</a></p>${tbl}</figure>`;
}
function barChart(L, o) {
  const rows = o.rows, W = 640, rowH = 30, ml = o.ml || 170, H = rows.length * rowH + 8;
  const mr = Math.max(90, ...rows.map((r) => String(r.txt ?? nf(L, r.v)).length * 7.6 + 12));
  const max = Math.max(1, ...rows.map((r) => r.v || 0)); const x = (v) => ml + (W - ml - mr) * (v / max);
  const bars = rows.map((r, i) => `<g transform="translate(0,${i * rowH + 4})"><text x="${ml - 8}" y="${rowH / 2 + 4}" text-anchor="end" class="lbl">${esc(r.label)}</text><rect x="${ml}" y="5" height="${rowH - 12}" width="${Math.max(r.v ? 1 : 0, x(r.v || 0) - ml).toFixed(1)}" class="bar${r.cls ? ' ' + r.cls : ''}"/><text x="${(x(r.v || 0) + 6).toFixed(1)}" y="${rowH / 2 + 4}" class="val">${esc(r.txt ?? nf(L, r.v))}</text></g>`).join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title)}">${bars}</svg>`;
  return figure(L, o, svg, [o.c1, o.c2], rows.map((r) => [r.label, r.v]));
}
function columnChart(L, o) {
  const rows = o.rows, W = 680, H = 240, ml = 44, mr = 10, mt = 14, mb = 40;
  const max = Math.max(1, ...rows.map((r) => r.v || 0));
  const y = d3.scaleLinear().domain([0, max]).nice(4).range([H - mb, mt]);
  const bw = (W - ml - mr) / rows.length;
  const every = Math.ceil(rows.length / 12);
  const grid = y.ticks(4).map((t) => `<g><line x1="${ml}" x2="${W - mr}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="grid"/><text x="${ml - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" class="axis">${esc(nf(L, t))}</text></g>`).join('');
  const cols = rows.map((r, i) => { const x0 = ml + i * bw; const h = (H - mb) - y(r.v || 0); return `<g><rect x="${(x0 + bw * 0.15).toFixed(1)}" y="${y(r.v || 0).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" class="bar${o.cls ? ' ' + o.cls : ''}"><title>${esc(`${r.label}: ${nf(L, r.v)} ${o.unitShort || ''}`)}</title></rect>${i % every === 0 ? `<text x="${(x0 + bw / 2).toFixed(1)}" y="${H - mb + 16}" text-anchor="middle" class="axis">${esc(r.short || r.label)}</text>` : ''}</g>`; }).join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title)}">${grid}<line x1="${ml}" x2="${W - mr}" y1="${H - mb}" y2="${H - mb}" class="base"/>${cols}</svg>`;
  return figure(L, o, svg, [o.c1, o.c2], rows.map((r) => [r.label, r.v]));
}

// ---------- estadísticas para la página de análisis ----------
function statsSection(L) {
  const T = S[L], es = L === 'es';
  const counted = INC.filter((r) => r.cuenta_en_estadisticas);
  const withKg = counted.filter((r) => r.cantidad != null);
  const monthPrec = counted.filter((r) => /^\d{4}-\d{2}/.test(r.fecha_evento));
  const yearOnly = counted.length - monthPrec.length;
  // meses desde el primer registro con mes hasta el mes de referencia
  const first = monthPrec.map((r) => r.fecha_evento.slice(0, 7)).sort()[0];
  const months = []; { let [y, m] = first.split('-').map(Number); const [ey, em] = REF.slice(0, 7).split('-').map(Number); while (y < ey || (y === ey && m <= em)) { months.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } } }
  const mLabel = (k) => new Intl.DateTimeFormat(tx(L, 'es', 'en-GB'), { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(k + '-15T00:00:00Z'));
  const nCases = months.map((k) => ({ label: k, short: mLabel(k), v: monthPrec.filter((r) => r.fecha_evento.startsWith(k)).length }));
  const nKg = months.map((k) => ({ label: k, short: mLabel(k), v: monthPrec.filter((r) => r.fecha_evento.startsWith(k) && r.cantidad != null).reduce((s, r) => s + r.cantidad, 0) }));
  const univ = tx(L, 'Casos individuales registrados por NarcoWatch (no totales nacionales); se excluyen las operaciones que repiten un caso.', 'Individual incidents recorded by NarcoWatch (not national totals); operations repeating an incident are excluded.');
  const noteMonth = tx(L, `${yearOnly} ${yearOnly === 1 ? 'caso tiene' : 'casos tienen'} solo el año como fecha y no aparecen en la serie mensual. Un mes sin barra significa cero casos registrados, no ausencia de datos oficiales.`, TP(`{0} {1} only a year as date and are not in the monthly series. A month without a bar means zero recorded incidents, not missing official data.`, [yearOnly, tx(L, '', yearOnly === 1 ? 'incident has' : 'incidents have')]));
  const per = `${mLabel(months[0])} – ${mLabel(months[months.length - 1])}`;
  const years = [...new Set(counted.map((r) => r.fecha_evento.slice(0, 4)))].sort();
  const byYear = years.map((y) => ({ label: y, v: counted.filter((r) => r.fecha_evento.startsWith(y)).length }));
  const byYearKg = years.map((y) => ({ label: y, v: withKg.filter((r) => r.fecha_evento.startsWith(y)).reduce((s, r) => s + r.cantidad, 0), txt: `${nf(L, withKg.filter((r) => r.fecha_evento.startsWith(y)).reduce((s, r) => s + r.cantidad, 0))} kg` }));
  // comparación entre periodos equivalentes: enero hasta el mes de referencia de cada año
  const refM = REF.slice(5, 7), refMonthName = new Intl.DateTimeFormat(tx(L, 'es', 'en-GB'), { month: 'short', timeZone: 'UTC' }).format(new Date(`2000-${refM}-15T00:00:00Z`));
  const cmpYears = years.filter((y) => +y >= +REF.slice(0, 4) - 2);
  const inYtd = (r, y) => r.fecha_evento.startsWith(y + '-') && r.fecha_evento.slice(5, 7) <= refM;
  const ytdN = cmpYears.map((y) => ({ label: `${tx(L, 'ene', 'Jan')}–${refMonthName} ${y}`, v: counted.filter((r) => inYtd(r, y)).length }));
  const ytdKg = cmpYears.map((y) => { const v = withKg.filter((r) => inYtd(r, y)).reduce((s, r) => s + r.cantidad, 0); return { label: `${tx(L, 'ene', 'Jan')}–${refMonthName} ${y}`, v, txt: `${nf(L, v)} kg` }; });
  // países
  const isos = [...new Set(counted.map((r) => r.iso3))];
  const byC = isos.map((i) => ({ label: cByIso(L, i), v: withKg.filter((r) => r.iso3 === i).reduce((s, r) => s + r.cantidad, 0), n: counted.filter((r) => r.iso3 === i).length })).sort((a, b) => b.v - a.v);
  // modalidad y sustancia
  const byMode = MODES.map((m) => { const v = withKg.filter((r) => r.modalidad === m).reduce((s, r) => s + r.cantidad, 0); return { label: T.modes[m], v, cls: 'm-' + slugMode(m) }; });
  const totKg = byMode.reduce((s, r) => s + r.v, 0); byMode.forEach((r) => { r.txt = `${nf(L, r.v)} kg (${totKg ? Math.round(r.v / totKg * 100) : 0}%)`; });
  const subs = [...new Set(withKg.map((r) => r.sustancia))].map((s) => { const v = withKg.filter((r) => r.sustancia === s).reduce((a, r) => a + r.cantidad, 0); return { label: T.substances[s] || s, v, txt: `${nf(L, v)} kg (${totKg ? Math.round(v / totKg * 100) : 0}%)` }; });
  // operaciones
  const opsKg = OPS.filter((o) => o.cantidad != null).sort((a, b) => b.cantidad - a.cantidad).map((o) => ({ label: `${loc(o, 'nombre', L)}`, v: o.cantidad, txt: `${nf(L, o.cantidad)} kg${o.cuenta_en_estadisticas ? '' : ' *'}`, cls: o.cuenta_en_estadisticas ? '' : 'est' }));
  const agCount = {}; OPS.forEach((o) => o.instituciones.forEach((i) => { agCount[i] = (agCount[i] || 0) + 1; }));
  const byAg = Object.entries(agCount).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([i, n]) => ({ label: loc(ORG[i], 'nombre', L).replace(/\s*\(.*\)$/, ''), v: n }));
  const src = (s) => s;
  const nwSrc = `${esc(CH[L].nw)} · <a href="${BASE}/data/v1/incidents.csv">incidents.csv</a>`;
  const opSrc = `${esc(CH[L].nw)} · <a href="${BASE}/data/v1/operations.csv">operations.csv</a>`;
  return `<section class="sec" id="estadisticas"><h2>${tx(L, 'Estadísticas', 'Statistics')}</h2>
<p class="note">${esc(tx(L, 'Cada gráfico indica su universo y su periodo. Los totales nacionales oficiales se muestran en los perfiles de país y no se mezclan con la suma de casos.', 'Each chart states its universe and period. Official national totals are shown on country profiles and are not mixed with the sum of incidents.'))}</p>
<div class="charts-grid">
${columnChart(L, { id: 'casos-mensuales', title: tx(L, 'Evolución mensual de casos registrados', 'Monthly evolution of recorded incidents'), units: tx(L, 'Número de casos', 'Number of incidents'), unitShort: tx(L, 'casos', 'incidents'), period: per, universe: univ, source: nwSrc, notes: esc(noteMonth), rows: nCases, c1: tx(L, 'Mes', 'Month'), c2: tx(L, 'Casos', 'Incidents') })}
${columnChart(L, { id: 'kg-mensual', title: tx(L, 'Evolución mensual de la cocaína incautada registrada', 'Monthly evolution of recorded cocaine seized'), units: 'kg', unitShort: 'kg', period: per, universe: univ, source: nwSrc, notes: esc(noteMonth + (tx(L, ' Solo casos con peso publicado.', ' Only incidents with a published weight.'))), rows: nKg, c1: tx(L, 'Mes', 'Month'), c2: 'kg', cls: 'm-sea' })}
${barChart(L, { id: 'anual', title: tx(L, 'Evolución anual: cocaína incautada registrada', 'Annual evolution: recorded cocaine seized'), units: 'kg', period: `${years[0]}–${years[years.length - 1]}`, universe: univ, source: nwSrc, notes: esc(tx(L, `Casos por año: ${byYear.map((r) => `${r.label}: ${r.v}`).join(', ')}. El año en curso está incompleto.`, TP(`Incidents per year: {0}. The current year is incomplete.`, [byYear.map((r) => `${r.label}: ${r.v}`).join(', ')]))), rows: byYearKg, c1: tx(L, 'Año', 'Year'), c2: 'kg', ml: 60 })}
${barChart(L, { id: 'periodos-equivalentes', title: tx(L, `Comparación entre periodos equivalentes (enero–${refMonthName})`, TP(`Comparison of equivalent periods (January–{0})`, [refMonthName])), units: 'kg', period: ytdKg.map((r) => r.label).join(' · '), universe: univ, source: nwSrc, notes: esc(tx(L, `Casos: ${ytdN.map((r) => `${r.label}: ${r.v}`).join('; ')}. Se excluyen los casos con fecha solo anual. Las diferencias reflejan también cuánto se documentó cada año, no solo cuánto se traficó.`, TP(`Incidents: {0}. Incidents dated only by year are excluded. Differences also reflect how much was documented each year, not only how much was trafficked.`, [ytdN.map((r) => `${r.label}: ${r.v}`).join('; ')]))), rows: ytdKg, c1: tx(L, 'Periodo', 'Period'), c2: 'kg', ml: 140 })}
${barChart(L, { id: 'paises', title: tx(L, 'Comparación entre países: cocaína incautada registrada', 'Country comparison: recorded cocaine seized'), units: 'kg', period: tx(L, 'Todo el registro', 'Full record'), universe: univ, source: nwSrc, notes: esc(tx(L, `Número de casos: ${byC.map((r) => `${r.label} ${r.n}`).join(', ')}. No refleja el total nacional de cada país.`, TP(`Number of incidents: {0}. It does not reflect each country's national total.`, [byC.map((r) => `${r.label} ${r.n}`).join(', ')]))), rows: byC.map((r) => ({ label: r.label, v: r.v, txt: `${nf(L, r.v)} kg` })), c1: tx(L, 'País', 'Country'), c2: 'kg', ml: 150 })}
${barChart(L, { id: 'modalidad', title: tx(L, 'Distribución por modalidad de transporte', 'Distribution by transport mode'), units: tx(L, 'kg y % del total', 'kg and % of total'), period: tx(L, 'Todo el registro', 'Full record'), universe: univ, source: nwSrc, notes: esc(tx(L, 'Solo casos con peso publicado.', 'Only incidents with a published weight.')), rows: byMode, c1: tx(L, 'Vía', 'Route'), c2: 'kg', ml: 90 })}
${barChart(L, { id: 'sustancia', title: tx(L, 'Distribución por sustancia', 'Distribution by substance'), units: tx(L, 'kg y % del total', 'kg and % of total'), period: tx(L, 'Todo el registro', 'Full record'), universe: univ, source: nwSrc, notes: esc(tx(L, 'Por ahora el observatorio registra solo cocaína; el campo sustancia permite ampliar la cobertura.', 'For now the observatory records cocaine only; the substance field allows wider coverage later.')), rows: subs, c1: tx(L, 'Sustancia', 'Substance'), c2: 'kg', ml: 90 })}
${barChart(L, { id: 'operaciones-kg', title: tx(L, 'Resultados públicos de operaciones: cocaína incautada', 'Public results of operations: cocaine seized'), units: 'kg', period: `${OPS.map((o) => o.fecha).sort()[0].slice(0, 7)} – ${OPS.map((o) => o.fecha).sort().slice(-1)[0].slice(0, 7)}`, universe: tx(L, 'Operaciones con cifra de cocaína publicada.', 'Operations with a published cocaine figure.'), source: opSrc, notes: esc(tx(L, '* Operación que describe un caso ya registrado: se muestra aquí, pero no se suma en los indicadores generales.', '* Operation describing an incident already recorded: shown here but not counted in the general indicators.')), rows: opsKg, c1: tx(L, 'Operación', 'Operation'), c2: 'kg', ml: 230 })}
${barChart(L, { id: 'operaciones-agencias', title: tx(L, 'Participación de instituciones en operaciones', 'Agency participation in operations'), units: tx(L, 'Número de operaciones', 'Number of operations'), period: tx(L, 'Todo el registro', 'Full record'), universe: tx(L, 'Operaciones registradas; una operación cuenta para cada institución participante.', 'Recorded operations; one operation counts for each participating agency.'), source: opSrc, notes: esc(tx(L, 'Las 10 instituciones con más participaciones.', 'The 10 agencies with most participations.')), rows: byAg, c1: tx(L, 'Institución', 'Agency'), c2: tx(L, 'Operaciones', 'Operations'), ml: 230 })}
</div></section>`;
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
  REPS.filter((r) => r.tipo !== 'diario').forEach((r) => items.push({ pub: r.fecha, ev: r.fecha, kind: 'report', title: loc(r, 'titulo', L), url: u(L, `/reports/${r.id}/`), country: repPlace(L, r), id: r.id }));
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
  // datos del mapa interactivo (static/map.js); sin JavaScript queda el mapa fijo
  const ROUTES_ALL = RUTAS.map((r) => ({ id: r.id, m: slugMode(r.modalidad), o: loc(r, 'o', L), d: loc(r, 'd', L), est: T.trend[r.estado.es] || r.estado[L === 'es' ? 'es' : 'en'], decl: !!r.declive, w: r.ambito === 'mundial', g: ['Activa', 'En aumento'].includes(r.estado.es) ? 'act' : ['En declive', 'Documentada, sin fuente reciente'].includes(r.estado.es) ? 'off' : 'doc', up: r.estado.es === 'En aumento',
    desc: loc(r, 'desc', L), f: r.fuente, u: r.url, y: Number(r.anio_fuente) || '', pv: (r.fuentes_previas || []).map((p) => ({ f: p.fuente, u: p.url, y: Number(p.anio_fuente) || '' })), a: [r.o_lon, r.o_lat], b: [r.d_lon, r.d_lat], pts: r.puntos || null, ps: r.paises }));
  const incBy = (p) => { const by = {}; INC.filter((r) => r.cuenta_en_estadisticas && r.cantidad != null && inPeriod(r.fecha_evento, p)).forEach((r) => { const b = by[r.iso3] || (by[r.iso3] = { kg: 0, n: 0, m: {} }); b.kg += r.cantidad; b.n++; b.m[r.modalidad] = (b.m[r.modalidad] || 0) + r.cantidad; });
    return Object.entries(by).filter(([i]) => CBY[i]?.centroide).map(([i, v]) => ({ iso3: i, kg: v.kg, n: v.n, m: Object.entries(v.m).map(([k, kg]) => [T.modes[k] || k, kg]) })); };
  const RC = routeCounterParts(L);
  const mapData = { lang: L, base: BASE, geo: `${BASE}/static/countries-50m.json`, routes: ROUTES_ALL,
    refY: RC.refY, rfl: Object.assign({ all: tx(L, 'Todas las rutas', 'All routes') }, Object.fromEntries(RC.rCols.map(([k, l]) => [k, k === 'up' ? (tx(L, 'En aumento', 'Rising')) : l]))),
    inc: Object.fromEntries(periods.map((p) => [p, incBy(p)])),
    incY: Object.fromEntries([...new Set(INC.filter((r) => r.cuenta_en_estadisticas && r.cantidad != null && r.fecha_evento).map((r) => String(r.fecha_evento).slice(0, 4)))].sort().map((y) => [y, incBy('y' + y)])),
    pistas: STATS.filter((s) => s.tipo === 'pistas_reporte' && s.lat != null).map((s) => ({ n: cByIso(L, s.iso3), z: loc(s, 'zona', L), v: s.valor, a: loc(s, 'accion', L), per: loc(s, 'periodo', L), y: s.fecha, narco: s.narco !== false, c: [s.lon, s.lat] })),
    paises: CTRY.filter((c) => c.centroide).map((c) => ({ iso3: c.iso3, n: txv(L, c.nombre_es, c.nombre_en), ne: c.nombre_es, slug: c.slug, c: c.centroide })),
    modes: Object.fromEntries(MODES.map((m) => [slugMode(m), T.modes[m]])) };
  const routeRows = ROUTES_ALL.map((r) => `<tr data-rid="${r.id}"><td>${modePill(L, MODES.find((m) => slugMode(m) === r.m))}</td><td>${esc(r.o)} → ${esc(r.d)}${r.w ? ` <span class="dim">(${esc(tx(L, 'mundial', 'global'))})</span>` : ''}</td><td><span class="badge t-${slugTrend(RUTAS.find((x) => x.id === r.id).estado.es)}">${esc(r.est)}</span></td><td>${[{ f: r.f, u: r.u, y: r.y }, ...r.pv].map((p) => `${extLink(p.u, p.f)}${p.y ? ` <span class="dim">(${esc(p.y)})</span>` : ''}`).join('; ')}</td></tr>`).join('');
  // contador de rutas: por vía, por estado de actividad y por antigüedad de la fuente
  const { refY, rCols, rCell, rKpi, rHref, rNum } = routeCounterParts(L);
  const routeStats = `<div class="rcount" id="rutas-contador">
    <h3>${esc(tx(L, 'Contador de rutas', 'Route counter'))}</h3>
    <div class="rc-kpis">${rKpi(tx(L, 'rutas en el mapa', 'routes on the map'), RUTAS.length, 'rc-total', rHref('all'))}${MODES.filter((m) => RUTAS.some((r) => r.modalidad === m)).map((m) => rKpi(`${modePill(L, m)}`, RUTAS.filter((r) => r.modalidad === m).length, '', rHref('all', m))).join('')}</div>
    <div class="rc-kpis">${rCols.filter(([k]) => k !== 'up').map(([k, lbl, f]) => rKpi(esc(lbl), rCell(RUTAS, f), 'rc-' + k, rHref(k))).join('')}</div>
    <div class="tbl"><table><caption class="sr">${esc(tx(L, 'Rutas por vía, estado de actividad y antigüedad de la fuente', 'Routes by mode, activity status and source age'))}</caption><thead><tr><th>${esc(T.col.mode)}</th><th class="num">Total</th>${rCols.map(([, lbl]) => `<th class="num">${esc(lbl)}</th>`).join('')}</tr></thead><tbody>${MODES.filter((m) => RUTAS.some((r) => r.modalidad === m)).map((m) => { const rs = RUTAS.filter((r) => r.modalidad === m); return `<tr><td>${modePill(L, m)}</td><td class="num">${rNum(rs.length, rHref('all', m), S[L].modes[m])}</td>${rCols.map(([k, lbl, f]) => `<td class="num">${rNum(rCell(rs, f), rHref(k, m), `${S[L].modes[m]} · ${lbl}`)}</td>`).join('')}</tr>`; }).join('')}<tr class="rc-sum"><td>Total</td><td class="num">${rNum(RUTAS.length, rHref('all'), 'Total')}</td>${rCols.map(([k, lbl, f]) => `<td class="num">${rNum(rCell(RUTAS, f), rHref(k), lbl)}</td>`).join('')}</tr></tbody></table></div>
    <p class="note">${esc(tx(L, `Haga clic en una cifra para ver esas rutas en el mapa. «Con actividad» agrupa las rutas que la fuente describe como activas o en aumento. «Documentadas o con indicios» son rutas descritas por una fuente que no dice si siguen activas, o que solo las sugiere. «En declive o sin fuente reciente» son las que la fuente da en declive y las que no tienen una fuente reciente que confirme actividad. La antigüedad se mide por el año de la fuente más reciente: «Fuente ${refY - 1}–${refY}» son las rutas con información nueva; las demás se apoyan en fuentes anteriores o sin año. Que una ruta no tenga fuente reciente no prueba que esté inactiva.`, TP(`Click a number to see those routes on the map. “Active” groups routes the source describes as active or rising. “Documented or signs” are routes a source describes without saying whether they remain active, or only suggests. “Declining or no recent source” are those the source reports as declining and those with no recent source confirming activity. Age is measured by the year of the most recent source: “Source {0}–{1}” are routes with new information; the rest rely on older or undated sources. A route lacking a recent source is not proof that it is inactive.`, [refY - 1, refY])))}</p>
  </div>`;
  const latest = latestItems(L).slice(0, 6).map((x) => latestLi(L, x)).join('');
  const ctry = CTRY.filter((c) => c.centroide).map((c) => { const n = INC.filter((r) => r.iso3 === c.iso3).length; return `<li><a href="${u(L, `/countries/${c.slug}/`)}"${ccol(c.iso3)}><b>${flag(c.iso3)}${esc(txv(L, c.nombre_es, c.nombre_en))}</b><span>${n} ${esc(n === 1 ? (tx(L, 'caso', 'incident')) : S[L].types.incident.toLowerCase())}</span></a></li>`; }).join('');
  const rep = REPS.filter((r) => r.tipo !== 'diario').sort((a, b) => b.fecha.localeCompare(a.fecha) || REP_ORDER.indexOf(a.tipo) - REP_ORDER.indexOf(b.tipo)).slice(0, 3).map((r) => `<li><span class="tag">${esc(T.rep_types[r.tipo])}</span> <a href="${u(L, `/reports/${r.id}/`)}">${esc(loc(r, 'titulo', L))}</a> <span class="dim">${esc(fmtDate(L, r.fecha))}</span></li>`).join('')
    + `<li><span class="tag tag-an">${esc(T.analysis_label)}</span> <a href="${u(L, '/analysis/#globo')}">${esc(T.an_balloon_h)}</a></li><li><span class="tag tag-an">${esc(T.analysis_label)}</span> <a href="${u(L, '/analysis/#valor')}">${esc(T.an_value_h)}</a></li>`;
  const body = `
<section class="home-top">
  <h1 class="h1">${esc(tx(L, 'Narcotráfico transnacional en Centroamérica, el Caribe y las Guayanas', 'Transnational drug trafficking in Central America, the Caribbean and the Guianas'))}</h1>
  <p class="lead">${esc(T.site_desc)}</p>
  <div class="home-search"><label for="q2" class="sr">${esc(T.search_label)}</label><input id="q2" type="search" data-proxy="q" placeholder="${esc(T.search_ph)}" autocomplete="off"></div>
  <div class="bar-row"><p class="upd">${esc(T.updated)}: <b class="mono">${esc(fmtDate(L, REF))}</b></p>
  <div class="period" role="group" aria-label="${esc(T.period)}"><span class="lbl">${esc(T.period)}</span>${periods.map((p) => `<a href="?periodo=${p}" data-period-link="${p}">${esc(T.periods[p])}</a>`).join('')}</div></div>
  ${periods.map(kpiSet).join('')}
  <p class="note">${esc(T.k_note)}</p>
</section>
<section class="sec" id="mapa" aria-labelledby="h-map"><h2 id="h-map">${esc(T.map_h)}</h2><p class="note">${esc(T.map_note)}</p>
  <div class="map-wrap" id="home-map" tabindex="0" role="region" aria-label="${esc(S[L].map_h)}">${mapSvg(L, { periods, strips: false, id: 'home' })}</div><p class="map-hint">${esc(tx(L, 'Desliza el mapa hacia los lados para verlo completo.', 'Swipe the map sideways to see all of it.'))}</p>
  <div class="legend"><span><i class="lg bub"></i>${tx(L, 'Cocaína incautada por país', 'Cocaine seized by country')}</span><span><i class="lg m-air"></i>${esc(T.modes['Aéreo'])}</span><span><i class="lg m-sea"></i>${esc(T.modes['Marítimo'])}</span><span><i class="lg m-river"></i>${esc(T.modes['Fluvial'])}</span><span><i class="lg m-land"></i>${esc(T.modes['Terrestre'])}</span></div>
  <details class="alt"><summary>${esc(T.map_table)}</summary><div class="tbl"><table><thead><tr><th>${esc(T.col.country)}</th><th class="num">${esc(T.col.kg)}</th></tr></thead><tbody>${periods.map(tableRows).join('')}</tbody></table></div></details>
  ${routeStats}
  <details class="alt" id="map-routes"><summary>${esc(tx(L, 'Ver las rutas del mapa como tabla', 'View the map routes as a table'))} <span class="dim" data-route-count>(${ROUTES_ALL.length})</span></summary><div class="tbl"><table><thead><tr><th>${esc(T.col.mode)}</th><th>${esc(tx(L, 'Ruta', 'Route'))}</th><th>${esc(tx(L, 'Estado', 'Status'))}</th><th>${esc(tx(L, 'Fuente', 'Source'))}</th></tr></thead><tbody>${routeRows}</tbody></table></div></details>
<script type="application/json" id="map-data">${JSON.stringify(mapData).replace(/</g, '\\u003c')}</script>
</section>
<div class="two">
<section class="sec" aria-labelledby="h-latest"><h2 id="h-latest">${esc(T.latest_h)}</h2><ul class="latest">${latest}</ul><p><a class="more" href="${u(L, '/latest/')}">${esc(T.all_latest)} →</a></p></section>
<section class="sec" aria-labelledby="h-ctry"><h2 id="h-ctry">${esc(T.countries_h)}</h2><ul class="ctry-grid">${ctry}</ul><p><a class="more" href="${u(L, '/countries/')}">${esc(T.all_countries)} →</a></p></section>
</div>
<div class="two">
<section class="sec" aria-labelledby="h-rep"><h2 id="h-rep">${esc(T.reports_h)}</h2><ul class="plain">${rep}</ul></section>
<section class="sec cta" aria-labelledby="h-data"><h2 id="h-data">${esc(T.data_h)}</h2><p>${esc(T.data_cta)}</p><p><a class="btn" href="${u(L, '/data/')}">${esc(T.go_data)}</a></p></section>
</div>`;
  return layout(L, { path: '/', section: '/', body, scripts: `<script src="${BASE}/static/d3.min.js" defer></script><script src="${BASE}/static/topojson-client.min.js" defer></script><script src="${BASE}/static/map.js?v=${SV['map.js']}" defer></script>`, jsonld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'NarcoWatch', url: SITE + '/', inLanguage: L } });
}

function filterForm(L, kinds, count) {
  const T = S[L];
  const opt = (vals, lab) => `<option value="">${esc(T.all)}</option>` + vals.map((v) => `<option value="${esc(v)}">${esc(lab ? lab(v) : v)}</option>`).join('');
  const regions = [...new Set(INC.map((r) => r.region))].sort();
  const countries = [...new Set([...INC.map((r) => r.pais), ...OPS.flatMap((o) => o.paises)])].sort((a, b) => cName(L, a).localeCompare(cName(L, b), L));
  const insts = [...new Set([...INC.flatMap((r) => r.instituciones), ...OPS.flatMap((o) => o.instituciones)])].sort((a, b) => loc(ORG[a], 'nombre', L).localeCompare(loc(ORG[b], 'nombre', L), L));
  const regLab = (r) => txv(L, r, ({ 'Guayanas': 'The Guianas', 'Sudamérica': 'South America', 'Centroamérica': 'Central America', 'Caribe': 'Caribbean', 'Norteamérica': 'North America' })[r] || r);
  const f = {
    desde: `<label>${esc(T.f_from)}<input type="date" name="desde" min="2020-01-01" max="${REF}"></label>`,
    hasta: `<label>${esc(T.f_to)}<input type="date" name="hasta" min="2020-01-01" max="${REF}"></label>`,
    pais: `<label>${esc(T.f_country)}<select name="pais">${opt(countries, (v) => cName(L, v))}</select></label>`,
    region: `<label>${esc(T.f_region)}<select name="region">${opt(regions, regLab)}</select></label>`,
    modo: `<label>${esc(T.f_mode)}<select name="modo">${opt(['Aéreo', 'Marítimo', 'Fluvial', 'Terrestre', 'Sin precisar'], (v) => T.modes[v])}</select></label>`,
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
  const ops = r.operaciones_relacionadas.map((id) => { const o = OPS_ALL.find((x) => x.id === id); return `<li><a href="${u(L, `/operations/#${id}`)}" class="mono">${esc(id)}</a> ${esc(loc(o, 'nombre', L))}</li>`; }).join('');
  const dest = r.destino && r.destino !== 'Sin informar' ? (txv(L, r.destino, ({ 'EE.UU.': 'United States', 'Europa': 'Europe', 'EE.UU. y Europa': 'US and Europe' })[r.destino] || r.destino)) : `<span class="nd">${esc(T.unknown)}</span>`;
  const dl = (k, v) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
  const body = `<nav class="crumbs" aria-label="breadcrumb"><a href="${u(L, '/incidents/')}">${esc(T.nav['/incidents/'])}</a> / <span class="mono">${esc(r.id)}</span></nav>
<article class="record">
<header><p class="mono id">${esc(r.id)}</p><h1 class="h1">${esc(loc(r, 'titulo', L))}</h1>
<p class="rec-meta">${modePill(L, r.modalidad)} ${verifBadge(L, r.verificacion)} <span class="badge ed">${esc(T.editorial[r.estado_editorial])}</span></p></header>
${r.estado_editorial === 'archivado' ? `<p class="notice arch" role="note"><b>${esc(T.editorial.archivado)} · ${esc(fmtDate(L, r.fecha_actualizacion))}.</b> ${esc(String(loc(r, 'archivo', L) || '').replace(/([^.!?])$/, '$1.'))} ${esc(T.arch_note)}</p>` : ''}${r.estado_editorial === 'corregido' ? `<p class="notice corr" role="note"><b>${esc(T.editorial.corregido)} · ${esc(fmtDate(L, r.fecha_actualizacion))}.</b> ${esc(T.corr_note)} <a href="${u(L, '/methodology/#correcciones')}">${esc(T.corr_log)}</a></p>` : ''}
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
  const body = `<h1 class="h1">${esc(T.nav['/latest/'])}</h1><p class="lead">${esc(tx(L, 'Todo lo publicado en el observatorio, del más reciente al más antiguo. Cada entrada muestra la fecha del hecho y la fecha en que se incorporó.', 'Everything published on the observatory, newest first. Each entry shows the event date and the date it was added.'))}</p><ul class="latest">${items.map((x) => latestLi(L, x)).join('')}</ul>`;
  return layout(L, { path: '/latest/', section: '/latest/', title: T.nav['/latest/'], body });
}

function pageCountries(L) {
  const T = S[L];
  const cards = CTRY.filter((c) => c.centroide).map((c) => {
    const inc = INC.filter((r) => r.iso3 === c.iso3), ops = OPS.filter((o) => o.iso3.includes(c.iso3));
    const kg = inc.filter((r) => r.cantidad != null && r.cuenta_en_estadisticas).reduce((s, r) => s + r.cantidad, 0);
    return `<li><a href="${u(L, `/countries/${c.slug}/`)}"${ccol(c.iso3)}><b>${flag(c.iso3, 'flag', 32)}${esc(txv(L, c.nombre_es, c.nombre_en))}</b><span class="dim">${esc(c.soberano ? terrOf(L, c.soberano) : (txv(L, c.region, c.region_en)))}</span><span>${inc.length} ${esc(inc.length === 1 ? (tx(L, 'caso', 'incident')) : T.types.incident.toLowerCase())} · ${ops.length} ${esc(ops.length === 1 ? (tx(L, 'operación', 'operation')) : T.types.operation.toLowerCase())}${kg ? ` · ${nf(L, kg)} kg` : ''}</span></a></li>`;
  }).join('');
  const terr = CTRY.filter((c) => c.centroide && c.soberano);
  const terrCards = cards.split('</li>').filter(Boolean).map((x) => x + '</li>');
  const all = CTRY.filter((c) => c.centroide);
  const states = terrCards.filter((_, i) => !all[i].soberano).join(''), terrs = terrCards.filter((_, i) => all[i].soberano).join('');
  const body = `<h1 class="h1">${esc(T.nav['/countries/'])}</h1><p class="lead">${esc(T.countries_intro)}</p>
<h2 class="h2">${esc(tx(L, 'Estados', 'States'))}</h2><ul class="ctry-grid big">${states}</ul>
${terr.length ? `<h2 class="h2">${esc(tx(L, 'Territorios no independientes', 'Non-independent territories'))}</h2><p class="dim">${esc(tx(L, 'Dependen de los Países Bajos, Francia, EE.UU. o el Reino Unido, que firman por ellos los acuerdos internacionales.', 'They depend on the Netherlands, France, the US or the United Kingdom, which sign international agreements on their behalf.'))}</p><ul class="ctry-grid big">${terrs}</ul>` : ''}`;
  return layout(L, { path: '/countries/', section: '/countries/', title: T.nav['/countries/'], body });
}

// balances oficiales: cifras acumuladas que reporta una institución (no se suman a los casos)
function balancesSection(L, c) {
  const es = L === 'es';
  const rows = STATS.filter((s) => s.tipo === 'balance_institucional' && s.iso3 === c.iso3);
  if (!rows.length) return '';
  const inst = (s) => s.institucion_es ? loc(s, 'institucion', L) : (s.instituciones || []).map((i) => ORG[i] ? loc(ORG[i], 'nombre', L) : i).join(', ');
  const fig = (s) => s.cocaina_kg != null && s.unidad !== 'kg (cocaína)' ? `${nf(L, s.valor)} kg ${tx(L, '(todas las drogas)', '(all drugs)')}; ${nf(L, s.cocaina_kg)} kg ${tx(L, 'de cocaína', 'cocaine')}` : `${nf(L, s.valor)} kg ${s.unidad === 'kg (cocaína)' ? (tx(L, 'de cocaína', 'cocaine')) : (tx(L, '(todas las drogas)', '(all drugs)'))}`;
  const tr = rows.map((s) => `<tr><td>${esc(loc(s, 'periodo', L))}</td><td>${esc(inst(s))}</td><td class="num">${esc(fig(s))}</td><td>${esc([loc(s, 'detalle', L), loc(s, 'nota', L)].filter(Boolean).join(' '))}</td><td>${s.fuentes.map((f) => SRC[f] ? extLink(SRC[f].url, SRC[f].nombre || SRC[f].dominio) : '').join(' ')}</td></tr>`).join('');
  return `<section class="sec"><h2>${esc(tx(L, 'Balances oficiales', 'Official tallies'))}</h2><p class="dim">${esc(tx(L, 'Cifras acumuladas que reportan las instituciones. No se suman a los casos del observatorio y, salvo que se indique, no tienen confirmación independiente.', 'Cumulative figures reported by institutions. They are not added to the observatory\'s incidents and, unless stated, have no independent confirmation.'))}</p>
<div class="tbl"><table><caption class="sr">${esc(tx(L, 'Balances oficiales', 'Official tallies'))}</caption><thead><tr><th scope="col">${esc(tx(L, 'Periodo', 'Period'))}</th><th scope="col">${esc(tx(L, 'Institución', 'Institution'))}</th><th scope="col" class="num">${esc(tx(L, 'Cifra', 'Figure'))}</th><th scope="col">${esc(tx(L, 'Detalle y notas', 'Details and notes'))}</th><th scope="col">${esc(tx(L, 'Fuente', 'Source'))}</th></tr></thead><tbody>${tr}</tbody></table></div></section>`;
}
function pageCountry(L, c) {
  const T = S[L];
  const name = txv(L, c.nombre_es, c.nombre_en);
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
  const offSrc = [...new Set([...inc.flatMap((r) => r.fuentes), ...ops.flatMap((o) => o.fuentes), ...strips.flatMap((s) => s.fuentes), ...((c[`perfil_${L}`] || {}).fuentes || [])])].map((s) => SRC[s]).filter((s) => s && s.tipo === 'oficial');
  const research = DECS.filter((d) => JSON.stringify(d).includes(c.nombre_es) || JSON.stringify(d).includes(c.nombre_en));
  const auto = T.c_auto({ cases: inc.length, ops: ops.length, name, kg: kg ? nf(L, kg) : null, mode: topMode && topMode.n ? T.modes[topMode.m].toLowerCase() : null });
  const prof = c[`perfil_${L}`] || {};
  const sec = (h, html) => `<section class="sec"><h2>${esc(h)}</h2>${html}</section>`;
  const pending = `<p class="nd">${esc(T.c_pending)}</p>`;
  const paras = (x) => !x ? pending : `<p class="label-fact">${esc(T.fact_label)}</p>` + (Array.isArray(x) ? x : [x]).map((s) => `<p>${esc(s)}</p>`).join('');
  const annualChart = annual.length ? barChart(L, { id: `anual-${c.slug}`, title: T.c_annual, units: tx(L, 'toneladas', 'tonnes'), period: `${annual[0].anio}–${annual[annual.length - 1].anio}`, universe: tx(L, 'Total nacional oficial de cocaína incautada, todas las vías.', 'Official national total of cocaine seized, all routes.'), source: [...new Set(annual.map((s) => extLink(SRC[s.fuentes[0]]?.url, SRC[s.fuentes[0]]?.nombre)))].join(', '), notes: esc(T.c_annual_note + (annual.some((s) => s.nota_es) ? ' ' + annual.filter((s) => s.nota_es).map((s) => `${s.anio}: ${s.nota_es}`).join(' ') : '')), rows: annual.map((s) => ({ label: String(s.anio), v: s.valor, txt: `${nf(L, s.valor, 1)} t` })), c1: tx(L, 'Año', 'Year'), c2: 't', ml: 60 }) : '';
  const body = `<nav class="crumbs" aria-label="breadcrumb"><a href="${u(L, '/countries/')}">${esc(T.nav['/countries/'])}</a> / ${esc(name)}</nav>
<header class="ctry-head"${ccol(c.iso3)}>${flag(c.iso3, 'flag-lg', 72).replace(' loading="lazy"', '')}<div><h1 class="h1">${esc(name)}</h1><p class="dim">${esc(txv(L, c.region, c.region_en))}${c.soberano ? ` · ${esc(terrOf(L, c.soberano))}` : ''}</p></div></header>
${ANS.filter((a) => a.iso3 === c.iso3).map((a) => `<p class="an-link"><a href="${u(L, `/analysis/countries/${a.slug}/`)}">${esc(tx(L, 'Análisis a fondo', 'In-depth analysis'))}: ${esc(a[`titulo_${L}`] || a.titulo_en || a.titulo_es)} →</a></p>`).join('')}
<div class="two country-top"><div>
${sec(T.c_summary, `<p class="label-fact">${esc(T.fact_label)}</p><p>${esc(auto)}</p>${prof.resumen ? `<p>${esc(prof.resumen)}</p>` : ''}`)}
${sec(T.c_stats, `<dl class="facts"><div><dt>${esc(T.k_cases)}</dt><dd class="num">${inc.length}</dd></div><div><dt>${esc(T.k_kg)}</dt><dd class="num">${kg ? nf(L, kg) + ' kg' : `<span class="nd">${esc(T.not_published)}</span>`}</dd></div><div><dt>${esc(T.k_ops)}</dt><dd class="num">${ops.length}</dd></div><div><dt>${esc(T.c_strips)}</dt><dd>${strips.length ? strips.map((s) => `${s.valor == null ? '—' : nf(L, s.valor)} (${esc(loc(s, 'periodo', L))}, ${esc(s.fecha)})`).join('<br>') : `<span class="nd">${esc(T.none_records)}</span>`}</dd></div></dl>${annualChart}`)}
</div><div><div class="map-wrap small" tabindex="0" role="region" aria-label="${esc(S[L].map_h + ': ' + name)}">${mapSvg(L, { highlight: c.iso3, strips: true, id: 'c-' + c.slug, label: name })}</div><p class="map-hint">${esc(tx(L, 'Desliza el mapa hacia los lados para verlo completo.', 'Swipe the map sideways to see all of it.'))}</p></div></div>
${sec(T.c_modes, `<div class="tbl"><table><thead><tr><th>${esc(T.col.mode)}</th><th class="num">${esc(T.m_cases)}</th><th class="num">${esc(T.col.kg)}</th></tr></thead><tbody>${byMode.map((x) => `<tr><td>${modePill(L, x.m)}</td><td class="num">${x.n}</td><td class="num">${x.kg ? nf(L, x.kg) + ' kg' : (x.n ? `<span class="nd">${esc(T.not_published)}</span>` : '0')}</td></tr>`).join('')}</tbody></table></div>${routes.length ? `<h3>${esc(T.c_routes)}</h3><ul>${routes.map((r) => `<li>${modePill(L, r.modalidad)} ${esc(loc(r, 'o', L))} → ${esc(loc(r, 'd', L))} <span class="dim">(${esc(T.trend[r.estado.es] || r.estado[L === 'es' ? 'es' : 'en'])})</span></li>`).join('')}</ul>` : ''}`)}
<div class="two">
${sec(T.c_inst, insts.length || foreign.length ? `<ul>${insts.map((o) => `<li>${esc(loc(o, 'nombre', L))}</li>`).join('')}</ul>${foreign.length ? `<p class="dim">${tx(L, 'Agencias extranjeras o multinacionales con actuación documentada', 'Foreign or multinational agencies with documented activity')}:</p><ul>${foreign.map((o) => `<li>${esc(loc(o, 'nombre', L))}</li>`).join('')}</ul>` : ''}` : `<p class="nd">${esc(tx(L, 'El observatorio todavía no registra casos ni operaciones con instituciones de este país.', 'The observatory has not yet recorded incidents or operations involving agencies from this country.'))}</p>`)}
${sec(T.c_official, offSrc.length ? `<ul>${offSrc.map((s) => `<li>${extLink(s.url, s.nombre)} <span class="dim">${esc(s.dominio)}</span></li>`).join('')}</ul>` : `<p class="nd">${esc(tx(L, 'Todavía no hay fuentes oficiales registradas para este país.', 'No official sources are recorded for this country yet.'))}</p>`)}
</div>
${balancesSection(L, c)}
${sec(T.c_context, paras(prof.contexto))}
<div class="two">${sec(T.c_legal, paras(prof.marco))}${sec(T.c_coop, paras(prof.cooperacion))}</div>
${sec(T.ag_country_h, countryAgreements(L, c))}
${(prof.fuentes || []).length ? `<section class="sec prof-src"><h2>${esc(tx(L, 'Fuentes del perfil', 'Profile sources'))}</h2><ol class="srcs">${prof.fuentes.map((s) => SRC[s] ? `<li>${srcBadge(L, SRC[s].tipo)} ${extLink(SRC[s].url, SRC[s].nombre || SRC[s].dominio)} <span class="dim">${esc(SRC[s].dominio)}</span></li>` : '').join('')}</ol><p class="dim">${esc(tx(L, `Texto redactado a partir de estas fuentes abiertas. Revisado: ${fmtDate(L, prof.revisado)}. Si encuentras un error, escribe a contacto@narcowatch.org.`, TP(`Text written from these open sources. Reviewed: {0}. If you find an error, write to contacto@narcowatch.org.`, [fmtDate(L, prof.revisado)])))}</p></section>` : ''}
${sec(T.c_recent, `<ul class="latest">${[...inc.map((r) => ({ pub: r.fecha_publicacion, ev: r.fecha_evento, kind: 'incident', title: loc(r, 'titulo', L), url: u(L, `/incidents/${r.id}/`), country: name, mode: r.modalidad })), ...ops.map((o) => ({ pub: o.fecha_publicacion, ev: o.fecha, kind: 'operation', title: loc(o, 'nombre', L), url: u(L, `/operations/#${o.id}`), country: o.paises.map((p) => cName(L, p)).join(', '), mode: o.modalidad }))].sort((a, b) => (toDate(b.ev) || 0) - (toDate(a.ev) || 0)).slice(0, 8).map((x) => latestLi(L, x)).join('') || `<li class="nd">${esc(T.none_records)}</li>`}</ul>`)}
${sec(T.c_research, research.length ? `<ul>${research.map((d) => `<li><span class="mono">${esc(d.fecha)}</span> ${esc(loc(d, 'hecho', L))} — <a href="${u(L, '/analysis/#globo')}">${esc(T.an_balloon_h)}</a></li>`).join('')}</ul>` : `<p class="nd">${esc(tx(L, 'Todavía no hay investigaciones del observatorio vinculadas a este país.', 'There are no observatory investigations linked to this country yet.'))}</p>`)}`;
  return layout(L, { path: `/countries/${c.slug}/`, section: '/countries/', title: name, desc: auto, body, jsonld: { '@context': 'https://schema.org', '@type': 'Country', name } });
}

// Contador de rutas: grupos por actividad y antigüedad de la fuente (portada y página de vías).
function routeCounterParts(L) {
  const refY = Number(String(REF).slice(0, 4));
  const rGrp = (r) => (['Activa', 'En aumento'].includes(r.estado.es) ? 'act' : ['En declive', 'Documentada, sin fuente reciente'].includes(r.estado.es) ? 'off' : 'doc');
  const rYear = (r) => Number(r.anio_fuente) || null;
  const rCols = [
    ['act', tx(L, 'Con actividad', 'Active'), (r) => rGrp(r) === 'act'],
    ['up', tx(L, 'de ellas, en aumento', 'of which rising'), (r) => r.estado.es === 'En aumento'],
    ['doc', tx(L, 'Documentadas o con indicios', 'Documented or signs'), (r) => rGrp(r) === 'doc'],
    ['off', tx(L, 'En declive o sin fuente reciente', 'Declining or no recent source'), (r) => rGrp(r) === 'off'],
    ['new', tx(L, `Fuente ${refY - 1}–${refY}`, TP(`Source {0}–{1}`, [refY - 1, refY])), (r) => rYear(r) >= refY - 1],
    ['old', tx(L, `Fuente anterior o sin año`, 'Older or undated source'), (r) => !(rYear(r) >= refY - 1)],
  ];
  const rCell = (rs, f) => rs.filter(f).length;
  // con href, la cifra lleva al mapa de la portada filtrado (?rutas=grupo&via=vía#mapa)
  const rHref = (k, m) => `${u(L, '/')}?rutas=${k}${m ? '&via=' + slugMode(m) : ''}#mapa`;
  const rTip = tx(L, 'Ver en el mapa', 'Show on the map');
  const rKpi = (lbl, n, cls, href) => n && href
    ? `<a class="rc-k rc-go${cls ? ' ' + cls : ''}" href="${href}" data-rf="${href.split('?')[1].split('#')[0]}" title="${esc(rTip)}"><b>${n}</b><span>${lbl}</span><i class="rc-map">${esc(rTip)} →</i></a>`
    : `<div class="rc-k${cls ? ' ' + cls : ''}"><b>${n}</b><span>${lbl}</span></div>`;
  const rNum = (n, href, lbl) => n && href ? `<a class="rc-n" href="${href}" data-rf="${href.split('?')[1].split('#')[0]}" aria-label="${esc(`${n} · ${lbl} · ${rTip}`)}">${n}</a>` : String(n);
  return { refY, rCols, rCell, rKpi, rHref, rNum };
}
function pageModes(L) {
  const T = S[L];
  const counted = INC.filter((r) => r.cuenta_en_estadisticas);
  const rows = MODES.map((m) => { const x = counted.filter((r) => r.modalidad === m); return { m, n: x.length, kg: x.filter((r) => r.cantidad != null).reduce((s, r) => s + r.cantidad, 0) }; });
  const tot = rows.reduce((s, r) => s + r.kg, 0);
  const chart = barChart(L, { id: 'modos-peso', title: T.m_share, units: tx(L, 'kg y % del total', 'kg and % of total'), period: tx(L, 'Todo el registro', 'Full record'), universe: tx(L, 'Casos individuales con peso publicado; las operaciones enlazadas a un caso no se suman dos veces.', 'Individual incidents with a published weight; operations linked to an incident are not counted twice.'), source: `${esc(CH[L].nw)} · <a href="${BASE}/data/v1/incidents.csv">incidents.csv</a>`, rows: rows.map((r) => ({ label: T.modes[r.m], v: r.kg, txt: `${nf(L, r.kg)} kg (${tot ? Math.round(r.kg / tot * 100) : 0}%)`, cls: 'm-' + slugMode(r.m) })), c1: T.col.mode, c2: 'kg', ml: 90 });
  const { rCols, rCell, rKpi, rHref } = routeCounterParts(L);
  const per = MODES.map((m) => {
    const grp = (r) => (rCols[0][2](r) ? 0 : rCols[2][2](r) ? 1 : 2);
    const rs = RUTAS.filter((r) => r.modalidad === m).sort((a, b) => grp(a) - grp(b) || (Number(b.anio_fuente) || 0) - (Number(a.anio_fuente) || 0));
    const counter = rs.length ? `<div class="rcount rc-mode"><div class="rc-kpis">${rKpi(esc(txv(L, rs.length === 1 ? 'ruta' : 'rutas', rs.length === 1 ? 'route' : 'routes')), rs.length, 'rc-total', rHref('all', m))}${rCols.map(([k, lbl, f]) => rKpi(esc(lbl), rCell(rs, f), 'rc-' + k, rHref(k, m))).join('')}</div><p class="note">${esc(tx(L, 'Ordenadas de más a menos activas y, dentro de cada grupo, de la fuente más reciente a la más antigua.', 'Sorted from most to least active and, within each group, from the most recent source to the oldest.'))} <a href="${u(L, '/#rutas-contador')}">${esc(tx(L, 'Qué significa cada grupo', 'What each group means'))}</a></p></div>` : '';
    const inc = counted.filter((r) => r.modalidad === m).sort((a, b) => (toDate(b.fecha_evento) || 0) - (toDate(a.fecha_evento) || 0));
    return `<section class="sec" id="${slugMode(m)}"><h2>${modePill(L, m)} ${esc(T.modes[m])}</h2>
<p>${rows.find((r) => r.m === m).n} ${esc(T.types.incident.toLowerCase())} · ${nf(L, rows.find((r) => r.m === m).kg)} kg</p>
<h3>${esc(T.m_routes)}</h3>${counter}<ul>${rs.map((r) => `<li>${esc(loc(r, 'o', L))} → ${esc(loc(r, 'd', L))} <span class="badge t-${slugTrend(r.estado.es)}">${esc(T.trend[r.estado.es] || r.estado[L === 'es' ? 'es' : 'en'])}</span> <span class="dim">${esc(loc(r, 'desc', L))}.</span> ${[r, ...(r.fuentes_previas || [])].map((p) => `${extLink(p.url, p.fuente)}${p.anio_fuente ? ` <span class="dim">(${esc(p.anio_fuente)})</span>` : ''}`).join('; ')}</li>`).join('')}</ul>
<h3>${esc(T.m_cases)}</h3><ul>${inc.slice(0, 6).map((r) => `<li><a href="${u(L, `/incidents/${r.id}/`)}">${esc(loc(r, 'titulo', L))}</a> <span class="dim">${esc(fmtDate(L, r.fecha_evento))}</span></li>`).join('')}</ul></section>`;
  }).join('');
  const body = `<h1 class="h1">${esc(T.modes_h)}</h1><p class="lead">${esc(T.modes_intro)}</p>${chart}${per}${stripsSection(L)}`;
  return layout(L, { path: '/modes/', section: '/modes/', title: T.modes_h, body });
}
// Pistas clandestinas: último reporte por país, serie Honduras–Guatemala y tabla completa (contenido del sitio anterior).
function stripsSection(L) {
  const T = S[L], es = L === 'es';
  const all = STATS.filter((s) => s.tipo === 'pistas_reporte').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const latest = {};
  all.filter((s) => s.narco && s.valor != null).forEach((s) => { if (!latest[s.iso3]) latest[s.iso3] = s; });
  const cards = Object.values(latest).sort((a, b) => b.valor - a.valor).map((s) => `<li class="strip-card"><span class="k-n"><a href="${u(L, `/countries/${CBY[s.iso3]?.slug}/`)}">${esc(cByIso(L, s.iso3))}</a></span><span class="k-v">${nf(L, s.valor)}</span><span class="dim">${esc(loc(s, 'accion', L))} · ${esc(loc(s, 'periodo', L))} · ${esc(fmtDate(L, s.fecha))}</span></li>`).join('');
  const serie = STATS.filter((s) => s.tipo === 'pistas_serie').sort((a, b) => a.pais.localeCompare(b.pais) || a.anio - b.anio);
  const chart = serie.length ? barChart(L, { id: 'pistas-serie', title: tx(L, 'Pistas destruidas por año: Honduras y Guatemala', 'Airstrips destroyed per year: Honduras and Guatemala'), units: tx(L, 'pistas', 'airstrips'), period: '2021–2024', universe: tx(L, 'Pistas clandestinas destruidas según los gobiernos, recopiladas por InSight Crime. 2024 es parcial.', 'Clandestine airstrips destroyed according to governments, compiled by InSight Crime. 2024 is partial.'), source: extLink(SRC[serie[0].fuentes[0]]?.url, 'InSight Crime'), c1: tx(L, 'País y año', 'Country and year'), c2: tx(L, 'Pistas', 'Airstrips'), ml: 190,
    rows: serie.map((s) => ({ label: `${cByIso(L, s.iso3)} ${s.anio}${s.parcial ? (tx(L, ' (parcial)', ' (partial)')) : ''}`, v: s.valor })) }) : '';
  const rows = all.map((s) => `<tr><td class="nowrap">${esc(fmtDate(L, s.fecha))}</td><td>${esc(cByIso(L, s.iso3))}</td><td>${esc(loc(s, 'zona', L))}</td><td class="num">${s.valor == null ? `<span class="nd">${esc(T.unknown)}</span>` : nf(L, s.valor)}</td><td>${esc(loc(s, 'accion', L))}<br><span class="dim">${esc(loc(s, 'periodo', L))}</span></td><td>${esc(txv(L, s.motivo, s.motivo_en))}</td><td>${esc(loc(s, 'agencias', L))}${loc(s, 'nota', L) ? `<br><span class="dim">${esc(loc(s, 'nota', L))}</span>` : ''}</td><td>${s.fuentes.map((f) => SRC[f] ? extLink(SRC[f].url, SRC[f].nombre || SRC[f].dominio) : '').join(' ')}</td></tr>`).join('');
  return `<section class="sec" id="pistas" aria-labelledby="h-pistas"><h2 id="h-pistas">${modePill(L, 'Aéreo')} ${tx(L, 'Pistas clandestinas destruidas o inhabilitadas', 'Clandestine airstrips destroyed or disabled')}</h2>
<p>${esc(tx(L, 'Cifras tal como las reporta cada autoridad. Los periodos no coinciden entre países (un operativo, un año, un acumulado), así que no son comparables entre sí. Algunas pistas se destruyen por minería ilegal y no por narcotráfico: se indica el motivo de cada reporte.', 'Figures as reported by each authority. Periods differ between countries (one operation, one year, a running total), so they are not comparable with each other. Some airstrips are destroyed because of illegal mining rather than drug trafficking: each report states the reason.'))}</p>
<h3>${esc(tx(L, 'Último reporte vinculado al narcotráfico, por país', 'Latest drug-trafficking report, by country'))}</h3><ul class="strip-cards">${cards}</ul>
${chart}
<h3>${esc(tx(L, 'Todos los reportes', 'All reports'))}</h3>
<div class="tbl"><table><caption class="sr">${esc(tx(L, 'Reportes de pistas clandestinas', 'Clandestine airstrip reports'))}</caption><thead><tr><th scope="col">${esc(T.col.date)}</th><th scope="col">${esc(T.col.country)}</th><th scope="col">${esc(tx(L, 'Zona', 'Area'))}</th><th scope="col" class="num">${esc(tx(L, 'Pistas', 'Airstrips'))}</th><th scope="col">${esc(tx(L, 'Acción y periodo', 'Action and period'))}</th><th scope="col">${esc(tx(L, 'Motivo', 'Reason'))}</th><th scope="col">${esc(tx(L, 'Instituciones y notas', 'Agencies and notes'))}</th><th scope="col">${esc(T.col.source)}</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}
const slugTrend = (s) => ({ 'En aumento': 'up', 'En declive': 'down', 'Activa': 'active', 'Indicios': 'signs', 'Documentada': 'doc', 'Documentada, sin fuente reciente': 'old' })[s] || 'na';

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
  const valRows = [...PRECIOS.precios.filter((p) => by[p.region]).map((p) => ({ label: `${txv(L, p.region, p.region_en)} (${nf(L, by[p.region].kg)} kg)`, v: by[p.region].v, txt: usdShort(L, by[p.region].v) })), { label: `${tx(L, 'Sin destino o mixto', 'No or mixed destination')} (${nf(L, est.kg)} kg)`, v: est.v, txt: usdShort(L, est.v), cls: 'est' }];
  const chart = barChart(L, { id: 'valor-destino', title: T.an_value_h, units: 'US$', period: tx(L, 'Todo el registro', 'Full record'), universe: tx(L, 'Casos individuales con peso publicado.', 'Individual incidents with a published weight.'), source: PRECIOS.precios.map((p) => `${esc(txv(L, p.region, p.region_en))}: ${extLink(p.url, p.fuente)}`).join('; '), notes: `${esc(T.value_note)} Total: <b>${esc(usdShort(L, total))}</b>. ${tx(L, 'Precios', 'Prices')} (US$/kg): ${PRECIOS.precios.map((p) => `${esc(txv(L, p.region, p.region_en))} ${nf(L, p.usd_kg)}`).join('; ')}; ${tx(L, 'promedio', 'average')} ${nf(L, PRECIOS.promedio.usd_kg)}. ${esc(loc(PRECIOS.promedio, 'razon', L))}`, rows: valRows, c1: tx(L, 'Destino', 'Destination'), c2: 'US$', ml: 230 });
  const tl = DECS.slice().sort((a, b) => a.orden - b.orden).map((d) => `<li><span class="mono">${esc(d.fecha)}</span> <b>${esc(loc(d, 'actor', L))}</b>: ${esc(loc(d, 'hecho', L))} ${extLink(d.url, d.fuente)}</li>`).join('');
  const body = `<h1 class="h1">${esc(T.an_h)}</h1><p class="lead">${esc(T.an_intro)}</p>
<nav class="toc" aria-label="${tx(L, 'En esta página', 'On this page')}"><a href="#globo">${esc(T.an_balloon_h)}</a> · <a href="#valor">${esc(T.an_value_h)}</a>${ANP ? ` · <a href="#paises">${esc(tx(L, 'Análisis por país', 'Country analyses'))}</a>` : ''} · <a href="#estadisticas">${tx(L, 'Estadísticas', 'Statistics')}</a></nav>
<article class="sec article" id="globo"><h2>${esc(T.an_balloon_h)}</h2>
<p class="label-fact">${esc(T.fact_label)}</p><ol class="hist">${tl}</ol>
<p class="label-an">${esc(T.analysis_label)}</p><p>${esc(tx(L, 'La presión sobre la salida marítima del norte de Venezuela desde septiembre de 2025 coincide en el tiempo con más vuelos hacia pistas del interior de Guyana y de Roraima (Brasil), con la desarticulación de una red aérea entre Brasil, Venezuela, Guyana y Surinam, y con un corredor señalado por Amapá vía Surinam.', 'Pressure on the maritime exit from northern Venezuela since September 2025 coincides with more flights to interior airstrips in Guyana and Roraima (Brazil), the dismantling of an air network linking Brazil, Venezuela, Guyana and Suriname, and a corridor reported through Amapá via Suriname.'))}</p>
<p class="label-hyp">${esc(T.hypothesis_label)}</p><p>${esc(tx(L, 'Las redes desplazan parte del tráfico hacia el este y el sur (efecto globo). Con los pocos casos públicos disponibles no es posible medir cuánto volumen se desplazó; la hipótesis se contrastará con nuevos registros en Roraima, Bonfim–Lethem y Amapá.', 'Networks are shifting part of the traffic east and south (balloon effect). With the few public cases available it is not possible to measure how much volume moved; the hypothesis will be tested against new records in Roraima, Bonfim–Lethem and Amapá.'))}</p></article>
<article class="sec article" id="valor">${chart}</article>
${analysisCountriesSection(L)}
${statsSection(L)}`;
  return layout(L, { path: '/analysis/', section: '/analysis/', title: T.an_h, body });
}

// ---------- fase 2: análisis por país e indicadores comparables (data/analisis_pais.json) ----------
const ANP = (() => { const f = path.join(ROOT, 'data', 'analisis_pais.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; })();
const AN_LIVE = (a) => a.estado_editorial === 'publicado' || (process.env.NW_PREVIEW === '1' && a.estado_editorial === 'en_revision');
const ANS = ANP ? ANP.analisis.filter(AN_LIVE) : [];
const OBS = CTRY.filter((c) => c.centroide).sort((a, b) => a.nombre_es.localeCompare(b.nombre_es, 'es'));
// Indicadores calculados igual para todos los países a partir de los registros del sitio.
function indicators(L, iso) {
  const c = CBY[iso];
  const inc = INC.filter((r) => r.iso3 === iso);
  const kg = inc.filter((r) => r.cantidad != null && r.cuenta_en_estadisticas).reduce((s, r) => s + r.cantidad, 0);
  const ops = OPS.filter((o) => o.iso3.includes(iso)).length;
  const strip = STATS.filter((s) => s.tipo === 'pistas_reporte' && s.iso3 === iso).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  const routes = RUTAS.filter((r) => r.paises.includes(c.nombre_es));
  const act = routes.filter((r) => ['Activa', 'En aumento'].includes(r.estado.es)).length;
  const st = c.soberano || iso;
  const rat = (k) => { const a = AGR.find((x) => x.clave === k); const d = a && a.ratificaciones && a.ratificaciones[st]; return d ? d.slice(0, 4) + (c.soberano ? '*' : '') : null; };
  const s1 = AGR.filter((a) => a.tipo !== 'programa' && a.partes.includes('USA') && a.partes.includes(iso) && a.materias.includes('interdiccion_maritima')).sort((a, b) => (a.firma || '').localeCompare(b.firma || ''))[0];
  const chan = CANALES ? (CANALES.canales.some((x) => x.iso.includes(iso)) ? 'si' : 'pend') : 'pend';
  return { c, cases: inc.length, kg, ops, strip, routes: routes.length, act, v88: rat('onu-1988'), pal: rat('onu-palermo-2000'), sea: s1 ? (s1.firma || '').slice(0, 4) + (s1.vigor && s1.vigor.slice(0, 4) !== (s1.firma || '').slice(0, 4) ? ` (${tx(L, 'vigor', 'in force')} ${s1.vigor.slice(0, 4)})` : '') : null, chan, rev: (PERF[iso] || {}).revisado || null };
}
const PERF = (() => { const f = path.join(ROOT, 'data', 'perfiles.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; })();
function indicatorTable(L, isos, hi) {
  const nd = `<span class="nd">—</span>`;
  const hd = [tx(L, 'País o territorio', 'Country or territory'), tx(L, 'Casos', 'Incidents'), tx(L, 'Kg en casos', 'Kg in incidents'), tx(L, 'Operaciones', 'Operations'), tx(L, 'Pistas (último reporte)', 'Airstrips (latest report)'), tx(L, 'Rutas (activas)', 'Routes (active)'), tx(L, 'Convenciones ONU: Viena 1988 / Palermo 2000', 'UN conventions: Vienna 1988 / Palermo 2000'), tx(L, 'Acuerdo marítimo con EE.UU.', 'Maritime agreement with the US'), tx(L, 'Canales de denuncia', 'Reporting channels')];
  const rows = isos.map((i) => { const x = indicators(L, i); return `<tr${i === hi ? ' class="an-hi"' : ''}><th scope="row"><a href="${u(L, `/countries/${x.c.slug}/`)}">${flag(i)}${esc(cByIso(L, i))}</a></th><td class="num">${x.cases}</td><td class="num">${x.kg ? nf(L, x.kg) : nd}</td><td class="num">${x.ops}</td><td class="num">${x.strip && x.strip.valor != null ? `${nf(L, x.strip.valor)} <span class="dim">(${esc(x.strip.fecha)})</span>` : nd}</td><td class="num">${x.routes}${x.routes ? ` (${x.act})` : ''}</td><td class="nowrap">${x.v88 || nd} / ${x.pal || nd}</td><td>${x.sea || nd}</td><td>${x.chan === 'si' ? `<a href="${u(L, '/report/')}">${tx(L, 'Verificados', 'Verified')}</a>` : `<span class="dim">${tx(L, 'Pendiente', 'Pending')}</span>`}</td></tr>`; }).join('');
  return `<div class="tbl an-ind"><table><caption class="sr">${tx(L, 'Indicadores comparables por país', 'Comparable indicators by country')}</caption><thead><tr>${hd.map((h, k) => `<th scope="col"${k && k < 6 ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
<p class="dim an-note">${esc(tx(L, 'Casos, kilos, operaciones, pistas y rutas salen de los registros publicados en este sitio, que dependen de lo que se informa en fuentes abiertas: miden la actividad de las autoridades y la cobertura de prensa, no el volumen real del tráfico. Las fechas de las convenciones son las de ratificación o adhesión en el registro de la ONU; * indica que el territorio queda cubierto por la adhesión de su Estado. El acuerdo marítimo es el más antiguo registrado en la página Acuerdos. «—» significa sin dato verificado, no cero.', 'Incidents, kilos, operations, airstrips and routes come from the records published on this site, which depend on what open sources report: they measure enforcement activity and press coverage, not the real volume of trafficking. Convention dates are ratification or accession dates in the UN register; * means the territory is covered by its State\'s accession. The maritime agreement is the earliest one recorded on the Agreements page. "—" means no verified data, not zero.'))}</p>`;
}
const AN_ST = { oficial_eeuu: ['Oficial (EE.UU.)', 'Official (US)'], oficial_surinam: ['Oficial (Surinam)', 'Official (Suriname)'], oficial_francia: ['Oficial (Francia)', 'Official (France)'], oficial_paisesbajos: ['Oficial (Países Bajos)', 'Official (Netherlands)'], oficial_guyana: ['Oficial (Guyana)', 'Official (Guyana)'], organismo: ['Organismo internacional', 'International body'], investigacion: ['Investigación', 'Research'], prensa: ['Prensa', 'Press'] };
const AN_T = { h: ['Hecho documentado', 'Documented fact'], a: ['Análisis', 'Analysis'], i: ['Inferencia del observatorio', 'Observatory inference'] };
function anText(L, a, s) {
  const x = indicators(L, a.iso3);
  return s.replace('{casos}', x.cases).replace('{kg}', nf(L, x.kg)).replace('{ops}', x.ops).replace('{rutas}', x.routes);
}
function pageCountryAnalysis(L, a) {
  const T = S[L];
  const g = (o, k) => o[`${k}_${L}`] || o[`${k}_en`] || o[`${k}_es`];
  const name = cByIso(L, a.iso3);
  const cite = (f) => f && f.length ? ` <span class="an-cites">${f.map((n) => `<a href="#f${n}" aria-label="${esc(tx(L, 'Fuente', 'Source'))} ${n}">[${n}]</a>`).join('')}</span>` : '';
  const secs = a.secciones.map((s) => `<section class="sec an-sec" id="${esc(s.k)}"><h2>${esc(g(s, 'titulo'))}</h2>${s.bloques.map((b) => `<div class="an-b an-${b.t}"><p class="an-lab">${esc(tx(L, AN_T[b.t][0], AN_T[b.t][1]))}</p><p>${esc(anText(L, a, g(b, 'p')))}${cite(b.f)}</p></div>`).join('')}</section>`).join('');
  const list = (k, h, id) => `<section class="sec an-sec" id="${id}"><h2>${esc(h)}</h2><ul>${(a[k + '_es'] || []).map((p, j) => { const t = typeof p === 'string' ? p : (p[`p_${L}`] || p.p_en || p.p_es); return `<li>${esc(t)}${typeof p === 'string' ? '' : cite(p.f)}</li>`; }).join('')}</ul></section>`;
  const toc = [...a.secciones.map((s) => [s.k, g(s, 'titulo')]), ['indicadores', tx(L, 'Indicadores comparables', 'Comparable indicators')], ['vacios', tx(L, 'Vacíos de información', 'Information gaps')], ['conclusiones', tx(L, 'Conclusiones', 'Conclusions')], ['vigilar', tx(L, 'Qué vigilar', 'What to watch')], ['fuentes', tx(L, 'Fuentes', 'Sources')]];
  const body = `<nav class="crumbs" aria-label="breadcrumb"><a href="${u(L, '/analysis/')}">${esc(T.nav['/analysis/'])}</a> / <a href="${u(L, '/analysis/#paises')}">${esc(tx(L, 'Análisis por país', 'Country analyses'))}</a> / ${esc(name)}</nav>
<article class="record report an-country"><p class="mono id">${esc(a.id)} · ${esc(tx(L, 'Análisis de país', 'Country analysis'))} · ${esc(fmtDate(L, a.fecha))}</p>
${a.estado_editorial !== 'publicado' ? `<p class="an-draft">${esc(tx(L, 'Borrador en revisión: no publicado', 'Draft under review: not published'))}</p>` : ''}
<h1 class="h1">${esc(g(a, 'titulo'))}</h1><p class="summary">${esc(g(a, 'resumen'))}</p>
<nav class="toc" aria-label="${esc(tx(L, 'En esta página', 'On this page'))}">${toc.map(([k, t]) => `<a href="#${k}">${esc(t)}</a>`).join(' · ')}</nav>
${secs}
<section class="sec an-sec" id="indicadores"><h2>${esc(tx(L, 'Indicadores comparables', 'Comparable indicators'))}</h2><p>${esc(tx(L, `${name} frente a sus vecinos y a los países con los que comparte rutas. Los mismos indicadores se calculan para los 40 países y territorios en la página de análisis.`, TP('{0} compared with its neighbours and the countries it shares routes with. The same indicators are computed for all 40 countries and territories on the analysis page.', [name])))}</p>${indicatorTable(L, [a.iso3, ...a.comparar], a.iso3)}</section>
${list('vacios', tx(L, 'Vacíos de información', 'Information gaps'), 'vacios')}${list('conclusiones', tx(L, 'Conclusiones', 'Conclusions'), 'conclusiones')}${list('vigilar', tx(L, 'Qué vigilar', 'What to watch'), 'vigilar')}
<section class="sec" id="fuentes"><h2>${esc(tx(L, 'Fuentes', 'Sources'))}</h2><p class="dim">${esc(tx(L, 'Cada número entre corchetes remite a esta lista. Cuando una fuente oficial se conoce a través de la prensa, el texto lo dice («según Demerara Waves, el informe…»).', 'Each bracketed number refers to this list. When an official source is known through the press, the text says so ("according to Demerara Waves, the report…").'))}</p><ol class="srcs an-src">${a.fuentes.map((f, k) => `<li id="f${k + 1}">${f.tipo ? `<span class="an-st">${esc(tx(L, AN_ST[f.tipo][0], AN_ST[f.tipo][1]))}</span> ` : ''}${extLink(f.u, f.n)}</li>`).join('')}</ol>
<p class="dim">${esc(tx(L, 'También se usan los registros del observatorio (casos, operaciones, rutas y acuerdos), cada uno con su fuente en su página.', 'The observatory\'s own records (incidents, operations, routes and agreements) are also used, each with its source on its page.'))}</p></section>
<p><a class="btn-sec" href="${u(L, `/countries/${CBY[a.iso3].slug}/`)}">${esc(tx(L, `Ficha de ${name}`, TP('{0} profile', [name])))} →</a></p></article>`;
  return layout(L, { path: `/analysis/countries/${a.slug}/`, section: '/analysis/', title: g(a, 'titulo'), desc: g(a, 'resumen'), body });
}
function analysisCountriesSection(L) {
  if (!ANP) return '';
  const M = ANP.marco[L] || ANP.marco.en || ANP.marco.es;
  const li = ANS.map((a) => { const g = (k) => a[`${k}_${L}`] || a[`${k}_en`] || a[`${k}_es`]; return `<li>${flag(a.iso3)}<a href="${u(L, `/analysis/countries/${a.slug}/`)}">${esc(g('titulo'))}</a> <span class="dim">${esc(fmtDate(L, a.fecha))}</span></li>`; }).join('');
  return `<article class="sec article" id="paises"><h2>${esc(tx(L, 'Análisis por país', 'Country analyses'))}</h2><p>${esc(M.intro)}</p>
${li ? `<ul class="plain big">${li}</ul>` : `<p class="nd">${esc(tx(L, 'Todavía no hay análisis publicados.', 'No analyses published yet.'))}</p>`}
<details class="an-method"><summary>${esc(tx(L, 'Estructura común de cada análisis', 'Common structure of each analysis'))}</summary><ol>${M.estructura.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p>${esc(M.ritmo)}</p></details>
<h3 id="indicadores">${esc(tx(L, 'Indicadores comparables', 'Comparable indicators'))}</h3>${indicatorTable(L, OBS.map((c) => c.iso3))}</article>`;
}

const REP_ORDER = ['boletin', 'especial', 'mensual', 'semanal', 'diario'];
const repPlace = (L, r) => r.tema === 'guyana' ? cName(L, 'Guyana') : r.pais ? cName(L, r.pais) : (tx(L, 'Región', 'Region'));
const pdfName = (r, L) => `${r.id}-${L}.pdf`;
const hasPdf = (r, L) => fs.existsSync(path.join(ROOT, 'db', 'pdf', pdfName(r, L)));
function pageReports(L) {
  const T = S[L];
  const groups = REP_ORDER.map((k) => {
    const rows = REPS.filter((r) => r.tipo === k).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const li = rows.map((r) => `<li><a href="${u(L, `/reports/${r.id}/`)}">${esc(loc(r, 'titulo', L))}</a> <span class="dim mono">${esc(r.id)} · ${esc(fmtDate(L, r.fecha))}</span></li>`).join('');
    return `<section class="sec" id="${k}" aria-labelledby="h-${k}"><h2 id="h-${k}">${esc(T.rep_groups[k])} <span class="dim">(${rows.length})</span></h2><p class="dim">${esc(T.rep_groups_d[k])}</p>${rows.length ? `<ul class="plain big">${li}</ul>` : `<p class="nd">${esc(T.rep_none)}</p>`}</section>`;
  }).join('');
  const nav = `<p class="chips">${REP_ORDER.map((k) => `<a class="tag" href="#${k}">${esc(T.rep_groups[k])}</a>`).join(' ')}</p>`;
  return layout(L, { path: '/reports/', section: '/reports/', title: T.rep_h, body: `<h1 class="h1">${esc(T.rep_h)}</h1><p class="lead">${esc(T.rep_intro)}</p>${nav}${groups}` });
}
const repIncList = (L, ids) => {
  const rows = ids.map((id) => INC_ALL.find((x) => x.id === id)).filter(Boolean);
  if (!rows.length) return `<p class="nd">${esc(S[L].rep_no_inc)}</p>`;
  return `<div class="tbl"><table><thead><tr><th scope="col">ID</th><th scope="col">${esc(S[L].col.event_date)}</th><th scope="col">${esc(S[L].col.country)}</th><th scope="col">${esc(S[L].col.mode)}</th><th scope="col">${esc(S[L].col.title)}</th><th scope="col" class="num">${esc(S[L].col.kg)}</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="mono"><a href="${u(L, `/incidents/${r.id}/`)}">${esc(r.id)}</a></td><td class="nowrap">${esc(fmtDate(L, r.fecha_evento))}</td><td>${esc(cName(L, r.pais))}</td><td>${modePill(L, r.modalidad)}</td><td><a href="${u(L, `/incidents/${r.id}/`)}">${esc(loc(r, 'titulo', L))}</a></td><td class="num">${kgTxt(L, r)}</td></tr>`).join('')}</tbody></table></div>`;
};
const repOpList = (L, ids) => {
  const rows = ids.map((id) => OPS_ALL.find((x) => x.id === id)).filter(Boolean);
  if (!rows.length) return `<p class="nd">${esc(S[L].rep_no_ops)}</p>`;
  return `<ul class="plain">${rows.map((o) => `<li><a class="mono" href="${u(L, `/operations/#${o.id}`)}">${esc(o.id)}</a> ${esc(loc(o, 'nombre', L))} <span class="dim">${esc(fmtDate(L, o.fecha))} · ${esc(o.paises.map((p) => cName(L, p)).join(', '))}${o.cantidad != null ? ` · ${nf(L, o.cantidad)} kg` : ''}</span></li>`).join('')}</ul>`;
};
// ---------- boletín semanal (lunes): infografía 1080×1350 + análisis ----------
const NIVEL = { alta: ['#B94343', () => ['Alta', 'High']], media: ['#8A5A12', () => ['Media', 'Medium']], baja: ['#2E7D4F', () => ['Baja', 'Low']] };
const nivelTxt = (L, n) => { const [es, en] = (NIVEL[n] || NIVEL.media)[1](); return tx(L, es, en); };
const MODE_COL = { 'Aéreo': '#B7791F', 'Marítimo': '#168B8A', 'Fluvial': '#2F5FB3', 'Terrestre': '#6B5BA8' };
// corta un texto en líneas de hasta n caracteres (ancho medio aproximado de IBM Plex Sans)
function wrapTxt(s, n, max = 99) {
  const out = []; let cur = '';
  for (const w of String(s || '').split(/\s+/).filter(Boolean)) {
    if (cur && (cur + ' ' + w).length > n) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) out.push(cur);
  if (out.length > max) { const k = out.slice(0, max); k[max - 1] = k[max - 1].replace(/[\s,.;:]*\S*$/, '') + '…'; return k; }
  return out;
}
const bolWeek = (r) => Number(r.id.match(/W(\d+)$/)[1]);
const bolRange = (L, r) => `${fmtDate(L, r.desde)} – ${fmtDate(L, r.hasta)}`;
function bolDelta(L, a, b, unit = '') {
  const d = Math.round(a - b);
  return `${d === 0 ? '=' : (d > 0 ? '+' : '−') + nf(L, Math.abs(d)) + unit} ${tx(L, 'vs. semana anterior', 'vs. previous week')}`;
}
function bulletinSvg(L, r) {
  const W = 1080, H = 1350, M = 60, k = r.kpis, pv = r.kpis_semana_anterior;
  const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 18}"${o.w ? ` font-weight="${o.w}"` : ''} fill="${o.fill || '#101D2C'}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${esc(s)}</text>`;
  const lines = (x, y, arr, size, lh, o = {}) => arr.map((l, i) => T(x, y + i * lh, l, { size, ...o })).join('');
  let s = `<rect width="${W}" height="${H}" fill="#F5F7FA"/>`;
  // cabecera con el ícono del sitio
  s += `<rect width="${W}" height="150" fill="#101D2C"/>`;
  s += `<g transform="translate(${M},40) scale(2.7)"><rect width="26" height="26" rx="6" fill="#13212b" stroke="#2c4152" stroke-width=".5"/><circle cx="13" cy="13" r="9" fill="none" stroke="#f4f5f2" stroke-width="1.6"/><path d="M4 13h18M13 4c3 3 3 15 0 18M13 4c-3 3-3 15 0 18" fill="none" stroke="#f4f5f2" stroke-width="1" opacity=".55"/><circle cx="17" cy="9.5" r="2.2" fill="#f08a4b"/></g>`;
  s += T(M + 88, 82, 'NarcoWatch', { size: 36, w: 700, fill: '#FFFFFF' });
  s += T(M + 88, 112, tx(L, 'Observatorio del narcotráfico · Centroamérica, Caribe y Guayanas', 'Drug trafficking observatory · Central America, Caribbean and Guianas'), { size: 15, fill: '#B8C4D0' });
  s += T(W - M, 62, tx(L, 'BOLETÍN SEMANAL', 'WEEKLY BULLETIN'), { size: 18, w: 700, fill: '#f08a4b', anchor: 'end', ls: 2 });
  s += T(W - M, 96, `${tx(L, 'Semana', 'Week')} ${bolWeek(r)}`, { size: 24, w: 700, fill: '#FFFFFF', anchor: 'end' });
  s += T(W - M, 124, bolRange(L, r), { size: 17, fill: '#FFFFFF', anchor: 'end' });
  // título
  let tl = wrapTxt(loc(r, 'titulo', L), 46), tsz = 38, tlh = 46;
  if (tl.length > 2) { tl = wrapTxt(loc(r, 'titulo', L), 56, 3); tsz = 31; tlh = 38; }
  s += lines(M, 212, tl, tsz, tlh, { w: 700 });
  const ty = 212 + tl.length * tlh;
  // indicadores (el resumen va en la página 2)
  const ky = ty + 8, kw = (W - 2 * M - 3 * 16) / 4;
  const cards = [[tx(L, 'Casos', 'Incidents'), nf(L, k.casos), bolDelta(L, k.casos, pv.casos)], [tx(L, 'Kilos de cocaína', 'Kilograms of cocaine'), nf(L, k.kg), bolDelta(L, k.kg, pv.kg, ' kg')], [tx(L, 'Operaciones', 'Operations'), nf(L, k.operaciones), bolDelta(L, k.operaciones, pv.operaciones)], [tx(L, 'Países y territorios', 'Countries and territories'), nf(L, k.paises.length), bolDelta(L, k.paises.length, pv.paises.length)]];
  cards.forEach(([n, v, d], i) => {
    const x = M + i * (kw + 16);
    s += `<rect x="${x}" y="${ky}" width="${kw}" height="128" rx="10" fill="#FFFFFF" stroke="#D9DFE6"/><rect x="${x}" y="${ky}" width="6" height="128" rx="3" fill="#168B8A"/>`;
    s += T(x + 22, ky + 34, n, { size: 16, fill: '#4F5D6B' }) + T(x + 22, ky + 84, v, { size: 44, w: 700 }) + T(x + 22, ky + 112, d, { size: Math.min(14, Math.floor(400 / d.length)), fill: '#4F5D6B' });
  });
  // alertas tempranas (abajo; su alto define el del mapa)
  const al = (r.alertas || []).slice(0, 3).map((a) => [a, wrapTxt(loc(a, 'texto', L), 94, 4)]);
  const boxH = 74 + (al.length ? al.reduce((t, [, ls]) => t + ls.length * 23 + 22, 0) : 40), ay = H - 92 - 28 - boxH;
  // mapa de la semana
  const my = ky + 156, mw = 600, mh = ay - 28 - my;
  const box = [[-92.5, 1], [-49, 24]], inBox = (lon, lat) => lon >= box[0][0] && lon <= box[1][0] && lat >= box[0][1] && lat <= box[1][1];
  const frame = { type: 'Feature', geometry: { type: 'MultiPoint', coordinates: box } };
  const proj = d3.geoMercator().fitExtent([[M, my], [M + mw, my + mh]], frame).clipExtent([[M, my], [M + mw, my + mh]]);
  const gp = d3.geoPath(proj).digits(1);
  s += `<rect x="${M}" y="${my}" width="${mw}" height="${mh}" rx="10" fill="#EAF0F5" stroke="#D9DFE6"/>`;
  s += `<g fill="#D5DDE6" stroke="#FFFFFF" stroke-width=".6">${GEO.features.map((f) => gp(f)).filter(Boolean).map((d) => `<path d="${d}"/>`).join('')}</g>`;
  const rts = (r.rutas || []).map((id) => RUTAS.find((x) => x.id === id)).filter((x) => x && inBox(x.o_lon, x.o_lat) && inBox(x.d_lon, x.d_lat));
  s += rts.map((x) => {
    const a = proj([x.o_lon, x.o_lat]), b = proj([x.d_lon, x.d_lat]);
    const mx = (a[0] + b[0]) / 2, mY = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], q = x.modalidad === 'Aéreo' ? 0.22 : 0.12;
    return `<path d="M${a[0].toFixed(1)},${a[1].toFixed(1)} Q${(mx - dy * q).toFixed(1)},${(mY + dx * q).toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}" fill="none" stroke="${MODE_COL[x.modalidad] || '#4F5D6B'}" stroke-width="3" stroke-dasharray="8 5" clip-path="url(#bol-clip)"/>`;
  }).join('');
  const kgp = k.kg_por_pais || {}, maxKg = Math.max(1, ...Object.values(kgp));
  const rs = d3.scaleSqrt().domain([0, maxKg]).range([0, 40]);
  const sinPeso = k.paises.filter((i) => !(i in kgp) && CBY[i]?.centroide && r.incidentes.some((id) => INC_ALL.find((x) => x.id === id)?.iso3 === i));
  s += sinPeso.map((i) => { const [cx, cy] = proj(CBY[i].centroide); return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7" fill="#FFFFFF" stroke="#101D2C" stroke-width="2"/>`; }).join('');
  s += Object.entries(kgp).filter(([i]) => CBY[i]?.centroide).map(([i, kg]) => { const [cx, cy] = proj(CBY[i].centroide); return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${Math.max(7, rs(kg)).toFixed(1)}" fill="#B94343" fill-opacity=".72" stroke="#FFFFFF" stroke-width="1.5"/>`; }).join('');
  // etiquetas: cada una toma el primer lugar libre (debajo, encima, derecha, izquierda) sin salirse del mapa
  // ni tapar la leyenda, los círculos, las rutas u otra etiqueta; si no hay ninguno, el que menos se encima
  const conKg = Object.entries(kgp).filter(([i]) => CBY[i]?.centroide).map(([i, kg]) => { const [cx, cy] = proj(CBY[i].centroide); return { i, kg, cx, cy, rr: Math.max(7, rs(kg)) }; });
  const ocupado = [[M, my + mh - 60, M + 245, my + mh], ...(rts.length ? [[M + mw - 205, my + 8, M + mw, my + 36]] : []), ...conKg.map((c) => [c.cx - c.rr, c.cy - c.rr, c.cx + c.rr, c.cy + c.rr]), ...sinPeso.map((i) => { const [x, y] = proj(CBY[i].centroide); return [x - 8, y - 8, x + 8, y + 8]; }),
    // puntos a lo largo de cada ruta (misma curva que se dibuja arriba)
    ...rts.flatMap((x) => { const a = proj([x.o_lon, x.o_lat]), b = proj([x.d_lon, x.d_lat]), q = x.modalidad === 'Aéreo' ? 0.22 : 0.12, c = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * q, (a[1] + b[1]) / 2 + (b[0] - a[0]) * q]; return d3.range(0, 1.01, 0.1).map((t) => { const [px, py] = [0, 1].map((n) => (1 - t) ** 2 * a[n] + 2 * t * (1 - t) * c[n] + t * t * b[n]); return [px - 4, py - 4, px + 4, py + 4]; }); })];
  const encima = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  s += conKg.slice(0, 5).map(({ i, kg, cx, cy, rr }) => {
    const txt = `${cByIso(L, i)} ${nf(L, kg)} kg`, hw = txt.length * 4.1;
    let best = null;
    for (const [x, y] of [[cx, cy + rr + 17], [cx, cy - rr - 7], [cx + rr + 6 + hw, cy + 5], [cx - rr - 6 - hw, cy + 5]]) {
      const lx = Math.max(M + 8 + hw, Math.min(M + mw - 8 - hw, x)), ly = Math.max(my + 18, Math.min(my + mh - 8, y));
      const b = [lx - hw, ly - 12, lx + hw, ly + 4], c = ocupado.reduce((t, o) => t + encima(b, o), 0);
      if (!best || c < best.c) best = { lx, ly, b, c };
      if (!c) break;
    }
    ocupado.push(best.b);
    return `<text x="${best.lx.toFixed(1)}" y="${best.ly.toFixed(1)}" font-size="14" font-weight="700" text-anchor="middle" fill="#101D2C" stroke="#EAF0F5" stroke-width="4" paint-order="stroke">${esc(txt)}</text>`;
  }).join('');
  s += `<circle cx="${M + 22}" cy="${my + mh - 46}" r="8" fill="#B94343" fill-opacity=".72"/>` + T(M + 38, my + mh - 41, tx(L, 'Kilos incautados en la semana', 'Kilograms seized in the week'), { size: 14 });
  s += `<circle cx="${M + 22}" cy="${my + mh - 22}" r="6" fill="#FFFFFF" stroke="#101D2C" stroke-width="2"/>` + T(M + 38, my + mh - 17, tx(L, 'Caso sin peso publicado', 'Incident without published weight'), { size: 14 });
  if (rts.length) s += `<path d="M${M + mw - 200} ${my + 24}h30" stroke="#168B8A" stroke-width="3" stroke-dasharray="8 5"/>` + T(M + mw - 162, my + 29, tx(L, 'Ruta actualizada', 'Updated route'), { size: 14 });
  // columna derecha: kilos por vía y países
  const cx0 = M + mw + 30, cw = W - M - cx0;
  s += T(cx0, my + 18, tx(L, 'Kilos por vía', 'Kilograms by mode'), { size: 20, w: 700 });
  const modes = ['Marítimo', 'Terrestre', 'Aéreo', 'Fluvial'], mv = Math.max(1, ...modes.map((m) => k.kg_por_via[m] || 0));
  modes.forEach((m, i) => {
    const y = my + 44 + i * 40, v = k.kg_por_via[m] || 0;
    s += T(cx0, y + 15, S[L].modes[m], { size: 15 }) + `<rect x="${cx0 + 100}" y="${y}" width="${Math.max(2, (cw - 190) * v / mv).toFixed(1)}" height="20" rx="3" fill="${MODE_COL[m]}"/>` + T(W - M, y + 15, `${nf(L, v)} kg`, { size: 15, w: 700, anchor: 'end' });
  });
  const py = my + 230, top = Object.entries(kgp).slice(0, Math.max(1, Math.min(6, Math.floor((my + mh - py - 26) / 30))));
  s += T(cx0, py, tx(L, 'Países con más kilos', 'Countries with most kilograms'), { size: 20, w: 700 });
  top.forEach(([i, kg], j) => {
    const y = py + 26 + j * 30;
    s += T(cx0, y + 13, cByIso(L, i), { size: 15 }) + `<rect x="${cx0 + 176}" y="${y}" width="${Math.max(2, (cw - 250) * kg / maxKg).toFixed(1)}" height="16" rx="3" fill="#233549"/>` + T(W - M, y + 13, nf(L, kg), { size: 15, w: 700, anchor: 'end' });
  });
  if (!top.length) s += T(cx0, py + 36, tx(L, 'Sin pesos publicados esta semana.', 'No published weights this week.'), { size: 15, fill: '#4F5D6B' });
  // alertas tempranas
  s += `<rect x="${M}" y="${ay}" width="${W - 2 * M}" height="${boxH}" rx="10" fill="#FFFFFF" stroke="#D9DFE6"/>`;
  s += T(M + 24, ay + 40, tx(L, 'Alertas tempranas', 'Early warnings'), { size: 22, w: 700 });
  s += T(W - M - 24, ay + 40, tx(L, 'Escenarios a vigilar, no predicciones', 'Scenarios to watch, not predictions'), { size: 14, fill: '#4F5D6B', anchor: 'end' });
  let yy = ay + 78;
  if (!al.length) s += T(M + 24, yy + 10, tx(L, 'Sin alertas nuevas esta semana.', 'No new warnings this week.'), { size: 17, fill: '#4F5D6B' });
  al.forEach(([a, ls]) => {
    const [col] = NIVEL[a.nivel] || NIVEL.media, nt = nivelTxt(L, a.nivel).toUpperCase();
    const chipW = 118;
    s += `<rect x="${M + 24}" y="${yy - 17}" width="${chipW}" height="26" rx="13" fill="${col}"/>` + T(M + 24 + chipW / 2, yy + 1, nt, { size: 13, w: 700, fill: '#FFFFFF', anchor: 'middle', ls: 1 });
    s += lines(M + 40 + chipW, yy + 1, ls, 16, 23);
    yy += ls.length * 23 + 22;
  });
  // pie
  s += `<rect y="${H - 92}" width="${W}" height="92" fill="#101D2C"/>`;
  s += T(M, H - 52, tx(L, 'Hechos documentados en fuentes abiertas: no es el total real del tráfico.', 'Facts documented in open sources: not the real total of trafficking.'), { size: 16, fill: '#FFFFFF' });
  s += T(M, H - 26, `narcowatch.org · ${r.id} · CC BY 4.0`, { size: 15, fill: '#B8C4D0' });
  s += T(W - M, H - 38, tx(L, 'Análisis y fuentes en la página 2', 'Analysis and sources on page 2'), { size: 15, fill: '#f08a4b', anchor: 'end' });
  const title = `${S[L].rep_types.boletin} · ${tx(L, 'Semana', 'Week')} ${bolWeek(r)} · ${loc(r, 'titulo', L)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="bol-svg" data-contrast="revisado" role="img" aria-labelledby="bol-t" aria-describedby="bol-alt" font-family="'IBM Plex Sans', Arial, sans-serif"><title id="bol-t">${esc(title)}</title><defs><clipPath id="bol-clip"><rect x="${M}" y="${my}" width="${mw}" height="${mh}" rx="10"/></clipPath></defs>${s}</svg>`;
}
// equivalente en texto de la infografía (accesibilidad)
function bulletinAlt(L, r) {
  const k = r.kpis, pv = r.kpis_semana_anterior;
  const row = (n, a, b) => `<tr><th scope="row">${esc(n)}</th><td class="num">${nf(L, a)}</td><td class="num">${nf(L, b)}</td></tr>`;
  const kgp = Object.entries(k.kg_por_pais || {});
  return `<div id="bol-alt" class="bol-alt"><h2 class="sr">${esc(tx(L, 'Datos de la infografía', 'Infographic data'))}</h2><details class="alt noprint"><summary>${esc(tx(L, 'Ver los datos de la infografía', 'View the infographic data'))}</summary>
<div class="tbl"><table><thead><tr><th scope="col">${esc(tx(L, 'Indicador', 'Indicator'))}</th><th scope="col" class="num">${esc(tx(L, 'Esta semana', 'This week'))}</th><th scope="col" class="num">${esc(tx(L, 'Semana anterior', 'Previous week'))}</th></tr></thead><tbody>
${row(tx(L, 'Casos', 'Incidents'), k.casos, pv.casos)}${row(tx(L, 'Kilos de cocaína', 'Kilograms of cocaine'), k.kg, pv.kg)}${row(tx(L, 'Operaciones', 'Operations'), k.operaciones, pv.operaciones)}${row(tx(L, 'Países y territorios', 'Countries and territories'), k.paises.length, pv.paises.length)}
${['Marítimo', 'Terrestre', 'Aéreo', 'Fluvial'].map((m) => `<tr><th scope="row">${esc(tx(L, 'Kilos por vía', 'Kilograms by mode'))}: ${esc(S[L].modes[m])}</th><td class="num">${nf(L, k.kg_por_via[m] || 0)}</td><td></td></tr>`).join('')}
${kgp.map(([i, kg]) => `<tr><th scope="row">${esc(cByIso(L, i))}</th><td class="num">${nf(L, kg)} kg</td><td></td></tr>`).join('')}</tbody></table></div>
${(r.alertas || []).length ? `<ul>${r.alertas.map((a) => `<li><b>${esc(nivelTxt(L, a.nivel))}:</b> ${esc(loc(a, 'texto', L))}</li>`).join('')}</ul>` : ''}</details></div>`;
}
function bulletinMain(L, r) {
  const T = S[L];
  const paras = (key) => (r[`${key}_${L}`] || r[`${key}_en`] || []).map((p) => `<p>${esc(p)}</p>`).join('');
  const sec = (key, h, cls = '') => (r[`${key}_es`] || []).length ? `<section${cls ? ` class="${cls}"` : ''}><h2>${esc(h)}</h2>${paras(key)}</section>` : '';
  const png = `${r.id}-${L}.png`, hasPng = fs.existsSync(path.join(ROOT, 'db', 'pdf', png));
  const fig = `<figure class="bol-fig" id="infografia">${bulletinSvg(L, r)}<figcaption class="dim">${esc(tx(L, 'Página 1: infografía de la semana. Cifras de los registros incorporados al observatorio entre el lunes y el domingo.', 'Page 1: infographic of the week. Figures from the records added to the observatory from Monday to Sunday.'))}${hasPng ? ` <a href="${BASE}/data/v1/reports/${png}" download>${esc(tx(L, 'Descargar la infografía (PNG)', 'Download the infographic (PNG)'))}</a>` : ''}</figcaption></figure>${bulletinAlt(L, r)}`;
  const vig = (r[`vigilar_${L}`] || r.vigilar_en || []);
  const alerts = (r.alertas || []).length ? `<section><h2>${esc(tx(L, 'Alertas tempranas', 'Early warnings'))}</h2><p class="dim">${esc(tx(L, 'Escenarios plausibles a partir de los hechos registrados; no son predicciones.', 'Plausible scenarios based on the recorded facts; they are not predictions.'))}</p><ul class="bol-alerts">${r.alertas.map((a) => `<li><span class="lvl lvl-${esc(a.nivel)}">${esc(nivelTxt(L, a.nivel))}</span> ${esc(loc(a, 'texto', L))}</li>`).join('')}</ul></section>` : '';
  return `${fig}<div class="bol-p2"><p class="label-an">${esc(T.analysis_label)}</p>
${sec('analisis', tx(L, 'Análisis de la semana', 'Analysis of the week'))}${sec('guyana', tx(L, 'Guyana y las Guayanas', 'Guyana and the Guianas'))}${sec('globo', tx(L, 'Efecto globo', 'Balloon effect'))}${alerts}${sec('conclusiones', tx(L, 'Conclusiones', 'Conclusions'))}
${vig.length ? `<section><h2>${esc(tx(L, 'Qué vigilar', 'What to watch'))}</h2><ul>${vig.map((v) => `<li>${esc(v)}</li>`).join('')}</ul></section>` : ''}
<p class="label-fact">${esc(T.fact_label)}</p><section><h2>${esc(tx(L, 'Casos incorporados en la semana', 'Incidents added during the week'))}</h2>${repIncList(L, r.incidentes)}</section><section><h2>${esc(tx(L, 'Operaciones incorporadas en la semana', 'Operations added during the week'))}</h2>${repOpList(L, r.operaciones)}</section>
${(r.rutas || []).length ? `<section><h2>${esc(tx(L, 'Rutas nuevas o actualizadas', 'New or updated routes'))}</h2><ul class="plain">${r.rutas.map((id) => RUTAS.find((x) => x.id === id)).filter(Boolean).map((x) => `<li><span class="mono">${esc(x.id)}</span> ${esc(loc(x, 'o', L))} → ${esc(loc(x, 'd', L))} ${modePill(L, x.modalidad)}</li>`).join('')}</ul><p><a href="${u(L, '/modes/')}">${esc(tx(L, 'Ver todas las rutas', 'See all routes'))}</a></p></section>` : ''}
<p class="dim">${esc(tx(L, 'Las cifras cuentan los registros incorporados en la semana (por fecha de publicación en el observatorio), no los hechos ocurridos en ella. Hechos documentados en fuentes abiertas: no es el total real del tráfico.', 'Figures count the records added during the week (by publication date in the observatory), not the events that happened in it. Facts documented in open sources: not the real total of trafficking.'))}</p></div>`;
}

function pageReport(L, r) {
  const T = S[L];
  const url = `${SITE}/${L}/reports/${r.id}/`;
  const meta = `${esc(r.id)} · ${esc(T.rep_types[r.tipo])} · ${esc(fmtDate(L, r.fecha))}${r.desde && r.hasta && r.desde !== r.hasta ? ` · ${esc(T.rep_period)}: ${esc(fmtDate(L, r.desde))} – ${esc(fmtDate(L, r.hasta))}` : ''}`;
  let main = '';
  if (r.tipo === 'semanal') {
    main = `<p class="label-fact">${esc(T.fact_label)}</p><ul>${(r[`puntos_${L}`] || r.puntos_es).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`;
  } else if (r.tipo === 'diario') {
    main = `<section><h2>${esc(T.rep_inc_added)}</h2>${repIncList(L, r.incidentes)}</section><section><h2>${esc(T.rep_ops_added)}</h2>${repOpList(L, r.operaciones)}</section>`;
  } else if (r.tipo === 'mensual') {
    const k = r.kpis, pv = r.kpis_mes_anterior;
    const diff = (a, b, unit = '') => { const d = a - b; return `<span class="k-d">${d === 0 ? '=' : (d > 0 ? '+' : '−') + nf(L, Math.abs(d)) + unit} ${esc(T.rep_vs_prev)}</span>`; };
    const kp = (n, v, d) => `<div class="kpi"><span class="k-n">${esc(n)}</span><span class="k-v">${v}</span>${d}</div>`;
    const modes = ['Aéreo', 'Marítimo', 'Terrestre'].map((m) => `<tr><td>${modePill(L, m)}</td><td class="num">${nf(L, k.por_via[m])}</td><td class="num">${nf(L, pv.por_via[m])}</td></tr>`).join('');
    main = `<p class="label-fact">${esc(T.fact_label)}</p>
<div class="kpis">${kp(T.k_cases, nf(L, k.casos), diff(k.casos, pv.casos))}${kp(T.k_kg, `${nf(L, k.kg)}&nbsp;kg`, diff(k.kg, pv.kg, ' kg'))}${kp(T.k_ops, nf(L, k.operaciones), diff(k.operaciones, pv.operaciones))}${kp(T.k_countries, nf(L, k.paises.length), diff(k.paises.length, pv.paises.length))}</div>
${k.casos_sin_peso ? `<p class="dim">${esc(T.rep_no_weight(k.casos_sin_peso))}</p>` : ''}
<section><h2>${esc(T.rep_by_mode)}</h2><div class="tbl"><table><caption class="sr">${esc(T.rep_by_mode)}</caption><thead><tr><th scope="col">${esc(T.col.mode)}</th><th scope="col" class="num">${esc(T.rep_this_month)}</th><th scope="col" class="num">${esc(T.rep_prev_month)}</th></tr></thead><tbody>${modes}</tbody></table></div></section>
<section><h2>${esc(T.rep_inc_month)}</h2>${repIncList(L, r.incidentes)}</section>
<section><h2>${esc(T.rep_ops_month)}</h2>${repOpList(L, r.operaciones)}</section>
<p class="dim">${esc(T.rep_month_note)}${r.parcial ? ' ' + esc(T.rep_partial) : ''}</p>`;
  } else if (r.tipo === 'boletin') {
    main = bulletinMain(L, r);
  } else if (r.tipo === 'especial') {
    main = `<section><p class="label-fact">${esc(T.fact_label)}</p>${(r[`hechos_${L}`] || []).map((p) => `<p>${esc(p)}</p>`).join('')}</section>
${(r[`analisis_${L}`] || []).length ? `<section><p class="label-an">${esc(T.analysis_label)}</p>${r[`analisis_${L}`].map((p) => `<p>${esc(p)}</p>`).join('')}</section>` : ''}`;
  }
  const srcs = (r.fuentes || []).length ? `<h2>${esc(T.rep_sources)}</h2><ul class="srcs">${r.fuentes.map((s) => SRC[s] ? `<li>${srcBadge(L, SRC[s].tipo)} ${extLink(SRC[s].url, SRC[s].nombre || SRC[s].dominio)}</li>` : '').join('')}</ul>` : '';
  const cite = T.cite_tpl({ year: r.fecha.slice(0, 4), title: loc(r, 'titulo', L), id: r.id, pub: fmtDate(L, r.fecha), url, today: fmtDate(L, TODAY) });
  const PL = XL.includes(L) && r.tipo !== 'boletin' ? 'en' : L;
  const pdf = hasPdf(r, PL) ? `<a class="btn" href="${BASE}/data/v1/reports/${pdfName(r, PL)}" download${PL !== L ? ' hreflang="en"' : ''}>${esc(T.rep_pdf)}${PL !== L ? ' (EN)' : ''}</a> ` : '';
  const body = `<nav class="crumbs" aria-label="breadcrumb"><a href="${u(L, '/reports/')}">${esc(T.nav['/reports/'])}</a> / <span class="mono">${esc(r.id)}</span></nav>
<article class="record report rep-${esc(r.tipo)}"><p class="mono id">${meta}</p><h1 class="h1">${esc(loc(r, 'titulo', L))}</h1>
<p class="summary">${esc(loc(r, 'resumen', L))}</p>${main}${srcs}
${r.automatico ? `<p class="dim">${esc(T.rep_auto)}</p>` : ''}
<section class="cite noprint"><h2>${esc(T.i_cite)}</h2><p id="cite-text">${esc(cite)}</p><p>${pdf}<button type="button" class="btn-sec" data-copy="#cite-text">${esc(T.i_copy)}</button> <button type="button" class="btn-sec" onclick="window.print()">${esc(T.rep_print)}</button></p></section></article>`;
  const ogPng = r.tipo === 'boletin' && fs.existsSync(path.join(ROOT, 'db', 'pdf', `${r.id}-${L}.png`)) ? `${SITE}/data/v1/reports/${r.id}-${L}.png` : null;
  return layout(L, { path: `/reports/${r.id}/`, section: '/reports/', title: loc(r, 'titulo', L), body, og: ogPng });
}


// ---------- acuerdos contra el narcotráfico ----------
const agDate = (L, d) => d ? esc(fmtDate(L, d)) : `<span class="nd">${esc(S[L].unknown)}</span>`;
const agParties = (L, a) => a.partes.length ? a.partes.map((i) => (CBY[i]?.centroide ? `<a href="${u(L, `/countries/${CBY[i].slug}/`)}">${flag(i)}${esc(cByIso(L, i))}</a>` : `${flag(i)}${esc(cByIso(L, i))}`)).join(', ') : `<span class="dim">${esc(S[L].ag_universal)}</span>`;
const agState = (L, a) => `<span class="badge ag-${esc(a.estado)}" title="${esc(S[L].ag_states_d[a.estado])}">${esc(S[L].ag_states[a.estado])}</span>`;
function agRow(L, a) {
  const T = S[L];
  const text = [a.id, loc(a, 'titulo', L), loc(a, 'resumen', L), a.partes.map((i) => cByIso(L, i)).join(' ')].join(' ');
  const ratif = Object.keys(a.ratificaciones || {}).length ? `<p class="dim">${esc(T.ag_ratif)}: ${Object.entries(a.ratificaciones).map(([i, d]) => `${esc(cByIso(L, i))} (${esc(fmtDate(L, d))})`).join(', ')}</p>` : '';
  const srcs = a.fuentes.map((s) => SRC[s] ? `<li>${srcBadge(L, SRC[s].tipo)} ${extLink(SRC[s].url, SRC[s].nombre || SRC[s].dominio)}</li>` : '').join('');
  return `<tr id="${esc(a.id)}" data-date="" data-f-pais="${esc(a.partes.join('|'))}" data-f-agtipo="${esc(a.tipo)}" data-f-materia="${esc(a.materias.join('|'))}" data-f-estado="${esc(a.estado)}" data-text="${esc(text)}">
<td class="ag-name"><b>${esc(loc(a, 'titulo', L))}</b> <span class="op-id mono">${esc(a.id)}</span><br><span class="dim">${esc(T.ag_types[a.tipo])} · ${a.materias.map((m) => esc(T.ag_subjects[m])).join(' · ')}</span>
<details class="ag-more"><summary>${esc(tx(L, 'Detalle y fuentes', 'Details and sources'))}</summary><p>${esc(loc(a, 'resumen', L))}</p>${ratif}<p class="dim">${esc(T.ag_last)}: ${esc(a.ultimo_registro || '—')}</p><ul class="srcs">${srcs}</ul></details></td>
<td>${agParties(L, a)}</td><td class="nowrap">${agDate(L, a.firma)}</td><td class="nowrap">${agDate(L, a.vigor)}</td><td>${agState(L, a)}</td></tr>`;
}
function pageAgreements(L) {
  const T = S[L];
  const opt = (vals, lab) => `<option value="">${esc(T.all)}</option>` + vals.map((v) => `<option value="${esc(v)}">${esc(lab(v))}</option>`).join('');
  const parties = [...new Set(AGR.flatMap((a) => a.partes))].sort((a, b) => cByIso(L, a).localeCompare(cByIso(L, b), L));
  const form = `<form class="filters" data-filter-form aria-label="${esc(T.filters)}" onsubmit="return false">
<label>${esc(T.ag_partner)}<select name="pais">${opt(parties, (v) => cByIso(L, v))}</select></label>
<label>${esc(tx(L, 'Tipo de acuerdo', 'Agreement type'))}<select name="agtipo">${opt(Object.keys(T.ag_types), (v) => T.ag_types[v])}</select></label>
<label>${esc(T.ag_subject)}<select name="materia">${opt(Object.keys(T.ag_subjects), (v) => T.ag_subjects[v])}</select></label>
<label>${esc(T.ag_state)}<select name="estado">${opt(Object.keys(T.ag_states), (v) => T.ag_states[v])}</select></label>
<label class="wide">${esc(T.f_q)}<input type="search" name="q" autocomplete="off"></label><button type="reset" class="btn-sec" data-reset>${esc(T.reset)}</button></form>
<div class="f-status" aria-live="polite"><span data-count>${esc(T.results(AGR.length, AGR.length))}</span> <span data-active></span></div>`;
  const legend = `<details class="alt"><summary>${esc(tx(L, '¿Qué significa cada estado?', 'What does each status mean?'))}</summary><ul>${Object.keys(T.ag_states).map((k) => `<li>${agState(L, { estado: k })} ${esc(T.ag_states_d[k])}</li>`).join('')}</ul></details>`;
  const csv = AGR.map((a) => ({ id: a.id, titulo: loc(a, 'titulo', L), tipo: T.ag_types[a.tipo], partes: a.partes.map((i) => cByIso(L, i)).join('; '), materias: a.materias.map((m) => T.ag_subjects[m]).join('; '), firma: a.firma, vigor: a.vigor, estado: T.ag_states[a.estado], ultimo_registro: a.ultimo_registro, fuentes: a.fuentes.map((s) => SRC[s]?.url).join(' ') }));
  const body = `<h1 class="h1">${esc(T.ag_h)}</h1><p class="lead">${esc(T.ag_intro)}</p>${legend}
${form}
<div class="tbl"><table class="ops-table ag-table" data-filter-table data-page-size="25"><caption class="sr">${esc(T.ag_h)}</caption><thead><tr><th scope="col">${esc(tx(L, 'Acuerdo', 'Agreement'))}</th><th scope="col">${esc(T.ag_parties)}</th><th scope="col">${esc(T.ag_signed)}</th><th scope="col">${esc(T.ag_force)}</th><th scope="col">${esc(T.ag_state)}</th></tr></thead><tbody>${AGR.map((a) => agRow(L, a)).join('')}</tbody></table></div>
<script type="application/json" id="rows-data">${JSON.stringify(csv).replace(/</g, '\\u003c')}</script>
<p class="fig-dl"><button type="button" class="btn-sec" data-dl="acuerdos">${esc(T.download_view)}</button> <a href="${BASE}/data/v1/agreements.json">JSON</a> · <a href="${BASE}/data/v1/agreements.csv">CSV (${tx(L, 'completo', 'full')})</a></p>
<p class="dim">${esc(tx(L, 'Si conoces un acuerdo que falta o un cambio en su vigencia, escribe a contacto@narcowatch.org con la fuente.', 'If you know of a missing agreement or a change in its status, write to contacto@narcowatch.org with the source.'))}</p>`;
  return layout(L, { path: '/agreements/', section: '/agreements/', title: T.ag_h, body });
}
function countryAgreements(L, c) {
  const T = S[L];
  const own = AGR.filter((a) => a.partes.includes(c.iso3));
  const uni = AGR.filter((a) => !a.partes.length);
  const li = own.map((a) => `<li><a href="${u(L, `/agreements/#${a.id}`)}">${esc(loc(a, 'titulo', L))}</a> ${agState(L, a)}<br><span class="dim">${esc(T.ag_types[a.tipo])} · ${a.partes.filter((i) => i !== c.iso3).map((i) => esc(cByIso(L, i))).join(', ')} · ${esc(T.ag_signed)}: ${a.firma ? esc(fmtDate(L, a.firma)) : esc(T.unknown)}</span></li>`).join('');
  const known = uni.filter((a) => Object.keys(a.ratificaciones || {}).length);
  const uniTxt = known.length && known.some((a) => a.ratificaciones[c.iso3])
    ? `${esc(tx(L, 'Convenciones de la ONU (ratificación o adhesión según el registro de la ONU)', 'UN conventions (ratification or accession per the UN register)'))}: ${known.map((a) => `<a href="${u(L, `/agreements/#${a.id}`)}">${esc(loc(a, 'titulo', L).replace(/\s*\(.*\)\s*$/, ''))}</a> ${a.ratificaciones[c.iso3] ? `(${esc(fmtDate(L, a.ratificaciones[c.iso3]))})` : `(${esc(tx(L, 'no figura como parte', 'not listed as a party'))})`}`).join('; ')}.`
    : esc(tx(L, `Además, ${uni.length} convenciones de alcance universal de la ONU.`, TP(`Plus {0} UN conventions of universal scope.`, [uni.length])));
  if (!own.length) return `<p class="nd">${esc(T.ag_none)}</p>${known.some((a) => a.ratificaciones[c.iso3]) ? `<p class="dim">${uniTxt}</p>` : ''}<p><a class="more" href="${u(L, '/agreements/')}">${esc(T.ag_see_all)} →</a></p>`;
  return `<ul class="ag-list">${li}</ul><p class="dim">${uniTxt} <a href="${u(L, '/agreements/?agtipo=multilateral')}">${esc(T.ag_see_all)} →</a></p>`;
}

// ---------- datos abiertos ----------
const DICT = {
  incidents: [['id', 'texto', 'Identificador permanente NW-PAÍS-AÑO-NNNN', 'Permanent identifier NW-COUNTRY-YEAR-NNNN'], ['fecha_evento', 'fecha (AAAA, AAAA-MM o AAAA-MM-DD)', 'Fecha del hecho; la precisión depende de la fuente', 'Event date; precision depends on the source'], ['fecha_publicacion', 'fecha', 'Fecha en que se incorporó al observatorio', 'Date added to the observatory'], ['pais / iso3 / region', 'texto', 'País donde ocurrió el hecho, código ISO 3166-1 alfa-3 y región', 'Country where the event occurred, ISO 3166-1 alpha-3 code and region'], ['modalidad', 'categoría', 'Aéreo, Marítimo o Terrestre', 'Air, Maritime or Land'], ['categoria', 'categoría', 'Tipo de acontecimiento (incautación)', 'Event type (seizure)'], ['sustancia', 'categoría', 'Sustancia (cocaína)', 'Substance (cocaine)'], ['cantidad / unidad', 'número / texto', 'Cantidad reportada por la fuente; vacío = no publicada (no es cero)', 'Quantity reported by the source; empty = not published (not zero)'], ['destino', 'categoría', 'Destino solo si la fuente lo dice explícitamente', 'Destination only if the source states it explicitly'], ['instituciones', 'lista de ids', 'Instituciones que reportan o intervienen (ver organizations)', 'Reporting or involved agencies (see organizations)'], ['fuentes', 'lista de ids', 'Fuentes asociadas (ver sources)', 'Linked sources (see sources)'], ['verificacion', 'categoría', 'varias_fuentes, fuente_unica o basado_en_resumen', 'varias_fuentes, fuente_unica or basado_en_resumen'], ['estado_editorial', 'categoría', 'borrador, en_revision, publicado, corregido o archivado', 'draft, under review, published, corrected or archived'], ['cuenta_en_estadisticas', 'booleano', 'Si se suma en los indicadores (falso si es duplicado de otro registro)', 'Whether it counts in indicators (false if it duplicates another record)']],
};
function writeData() {
  const v = 'v1';
  const coverage = [INC.map((r) => r.fecha_evento).sort()[0], INC.map((r) => r.fecha_evento).sort().slice(-1)[0]];
  const meta = { nombre: 'NarcoWatch', version: VERSION, generado: new Date().toISOString(), cobertura: coverage, licencia: 'CC-BY-4.0', licencia_url: 'https://creativecommons.org/licenses/by/4.0/', cita: 'NarcoWatch (narcowatch.org)' };
  // Los datos abiertos conservan su esquema es/en: se quitan las traducciones pt/nl/fr inyectadas para las páginas.
  const noTr = (x) => Array.isArray(x) ? x.map(noTr) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k]) => !/_(pt|nl|fr)$/.test(k)).map(([k, v]) => [k, noTr(v)])) : x;
  const sets = Object.fromEntries(Object.entries({ incidents: INC.filter((r) => r.estado_editorial === 'publicado' || r.estado_editorial === 'corregido'), operations: OPS, statistics: STATS, reports: REPS, countries: CTRY, organizations: ORGS, sources: SRCS, verification: VER, revisions: REVS, corrections: CORR, agreements: AGR, routes: RUTAS }).map(([k, r]) => [k, noTr(r)]));
  const csvCell = (x) => { if (x == null) return ''; let s = Array.isArray(x) ? x.join('; ') : typeof x === 'object' ? JSON.stringify(x) : String(x); if (/^[=+\-@]/.test(s) && isNaN(+s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  for (const [k, rows] of Object.entries(sets)) {
    write(`data/${v}/${k}.json`, JSON.stringify({ meta: { ...meta, conjunto: k, registros: rows.length }, data: rows }, null, 1));
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    write(`data/${v}/${k}.csv`, '\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n');
  }
  write(`data/${v}/datapackage.json`, JSON.stringify({ ...meta, resources: Object.entries(sets).map(([k, rows]) => ({ name: k, path: `${k}.csv`, format: 'csv', encoding: 'utf-8', registros: rows.length })) }, null, 1));
  // diccionario de datos
  const dictRows = Object.entries(DICTIONARY).flatMap(([k, d]) => d.vars.map((x) => ({ conjunto: k, variable: x[0], tipo: x[1], descripcion_es: x[2], descripcion_en: x[3] })));
  write(`data/${v}/dictionary.json`, JSON.stringify({ meta, conjuntos: Object.fromEntries(Object.entries(DICTIONARY).map(([k, d]) => [k, { descripcion_es: d.es, descripcion_en: d.en }])), variables: dictRows }, null, 1));
  write(`data/${v}/dictionary.csv`, '\ufeff' + ['conjunto,variable,tipo,descripcion_es,descripcion_en', ...dictRows.map((r) => [r.conjunto, r.variable, r.tipo, r.descripcion_es, r.descripcion_en].map(csvCell).join(','))].join('\r\n') + '\r\n');
  // libro XLSX con todos los conjuntos, metadatos y diccionario
  const sheet = (name, rows) => { const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]; return { name, header: true, rows: [cols, ...rows.map((r) => cols.map((c) => r[c]))], widths: cols.map((c) => Math.min(60, Math.max(10, c.length + 2, ...rows.slice(0, 50).map((r) => String(Array.isArray(r[c]) ? r[c].join('; ') : r[c] ?? '').length * 0.9)))) }; };
  const readme = { name: 'LEAME README', rows: [['NarcoWatch — datos abiertos / open data'], [], ['Versión / Version', meta.version], ['Generado / Generated', meta.generado], ['Cobertura / Coverage', meta.cobertura.join(' – ')], ['Licencia / Licence', 'CC BY 4.0 — ' + meta.licencia_url], ['Cita / Credit', meta.cita], ['Fuente de cada registro / Source of each record', 'Columna fuentes → hoja sources / fuentes column → sources sheet'], [], ['Hoja / Sheet', 'Descripción', 'Description', 'Registros / Records'], ...Object.entries(sets).map(([k, r]) => [k, DICTIONARY[k]?.es || '', DICTIONARY[k]?.en || '', r.length])], widths: [28, 70, 70, 16] };
  const xlsx = writeXlsx([readme, ...Object.entries(sets).map(([k, r]) => sheet(k, r)), sheet('dictionary', dictRows)], { title: 'NarcoWatch ' + meta.version, created: meta.generado.replace(/\.\d+Z$/, 'Z') });
  fs.mkdirSync(path.join(OUT, 'data', v), { recursive: true }); fs.writeFileSync(path.join(OUT, 'data', v, 'narcowatch.xlsx'), xlsx);
  // API de solo lectura: agregados estables
  const counted = INC.filter((r) => r.cuenta_en_estadisticas);
  const agg = (keyFn) => { const o = {}; counted.forEach((r) => { const k = keyFn(r); if (!k) return; o[k] = o[k] || { casos: 0, kg: 0, casos_sin_peso: 0 }; o[k].casos++; if (r.cantidad != null) o[k].kg += r.cantidad; else o[k].casos_sin_peso++; }); return o; };
  const api = {
    'summary': { meta, casos: counted.length, kg: counted.reduce((s, r) => s + (r.cantidad || 0), 0), operaciones: OPS.length, operaciones_contadas_aparte: OPS.filter((o) => o.cuenta_en_estadisticas).length, paises: [...new Set(counted.map((r) => r.iso3))].length },
    'by-country': { meta, datos: agg((r) => r.iso3) },
    'by-month': { meta, nota: 'Solo casos con fecha de mes; los casos con fecha solo anual están en by-year.', datos: agg((r) => /^\d{4}-\d{2}/.test(r.fecha_evento) ? r.fecha_evento.slice(0, 7) : null) },
    'by-year': { meta, datos: agg((r) => r.fecha_evento.slice(0, 4)) },
    'by-mode': { meta, datos: agg((r) => r.modalidad) },
  };
  for (const [k, o] of Object.entries(api)) write(`data/${v}/api/${k}.json`, JSON.stringify(o, null, 1));
  return { meta, sets };
}

function pageData(L, info) {
  const T = S[L];
  const { meta, sets } = info;
  const rows = Object.entries(sets).map(([k, r]) => `<tr><td class="mono">${esc(k)}</td><td class="num">${r.length}</td><td><a href="${BASE}/data/v1/${k}.csv" download>CSV</a> · <a href="${BASE}/data/v1/${k}.json">JSON</a></td></tr>`).join('');
  const dict = Object.entries(DICTIONARY).map(([k, d]) => `<details class="dict"${k === 'incidents' ? ' open' : ''}><summary><span class="mono">${esc(k)}</span> — ${esc(txv(L, d.es, d.en))}</summary><div class="tbl"><table><thead><tr><th>${esc(T.d_var)}</th><th>${esc(T.d_typ)}</th><th>${esc(T.d_desc)}</th></tr></thead><tbody>${d.vars.map(([v, t, es, en]) => `<tr><td class="mono">${esc(v)}</td><td>${esc(t)}</td><td>${esc(txv(L, es, en))}</td></tr>`).join('')}</tbody></table></div></details>`).join('');
  const body = `<h1 class="h1">${esc(T.data_page_h)}</h1><p class="lead">${esc(T.data_intro)}</p>
<dl class="facts"><div><dt>${esc(T.d_version)}</dt><dd class="mono">${esc(meta.version)}</dd></div><div><dt>${esc(T.d_generated)}</dt><dd class="mono">${esc(meta.generado.slice(0, 16).replace('T', ' '))} UTC</dd></div><div><dt>${esc(T.d_coverage)}</dt><dd>${esc(fmtDate(L, meta.cobertura[0]))} – ${esc(fmtDate(L, meta.cobertura[1]))}</dd></div><div><dt>${esc(T.d_license)}</dt><dd><a href="https://creativecommons.org/licenses/by/4.0/deed.${L}" rel="license">CC BY 4.0</a></dd></div></dl>
<p>${esc(T.d_license_t)}</p>
<div class="tbl"><table><thead><tr><th>${tx(L, 'Conjunto', 'Dataset')}</th><th class="num">${esc(T.d_records)}</th><th>${tx(L, 'Descarga', 'Download')}</th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="dl-row"><a class="btn" href="${BASE}/data/v1/narcowatch.xlsx" download>${tx(L, 'Descargar todo en Excel (XLSX)', 'Download everything as Excel (XLSX)')}</a> <a class="btn-sec" href="${BASE}/data/v1/dictionary.csv" download>${tx(L, 'Diccionario de datos (CSV)', 'Data dictionary (CSV)')}</a> <a class="btn-sec" href="${BASE}/data/v1/datapackage.json">datapackage.json</a></div>
<p class="note">${tx(L, 'El libro Excel incluye una hoja por conjunto, una hoja de metadatos (versión, fecha, cobertura y licencia) y el diccionario de datos.', 'The Excel workbook has one sheet per dataset, a metadata sheet (version, date, coverage and licence) and the data dictionary.')}</p>
<section class="sec"><h2>${tx(L, 'API de solo lectura', 'Read-only API')}</h2><p>${esc(T.d_api)} ${tx(L, 'Además, estos agregados se recalculan con cada actualización:', 'These aggregates are also recalculated with every update:')}</p>
<ul class="api">${['summary', 'by-country', 'by-month', 'by-year', 'by-mode'].map((k) => `<li><code>GET ${SITE}/data/v1/api/${k}.json</code> <a href="${BASE}/data/v1/api/${k}.json">${tx(L, 'ver', 'view')}</a></li>`).join('')}<li><code>GET ${SITE}/data/v1/{incidents|operations|statistics|countries|organizations|sources|reports|routes}.json</code></li></ul>
<p class="note">${tx(L, 'Cada respuesta incluye meta.version y meta.generado. Las direcciones con /v1/ no cambian de formato; un cambio incompatible usaría /v2/.', 'Each response includes meta.version and meta.generado. Addresses under /v1/ keep their format; an incompatible change would use /v2/.')}</p></section>
<section class="sec"><h2>${esc(T.d_dict)}</h2>${dict}</section>`;
  return layout(L, { path: '/data/', section: '/data/', title: T.data_page_h, body, jsonld: { '@context': 'https://schema.org', '@type': 'Dataset', name: 'NarcoWatch', license: 'https://creativecommons.org/licenses/by/4.0/', version: meta.version, temporalCoverage: meta.cobertura.join('/'), isAccessibleForFree: true, distribution: Object.keys(sets).map((k) => ({ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${SITE}/data/v1/${k}.csv` })) } });
}

function corrTable(L) {
  const T = S[L];
  const rows = REVS.filter((v) => v.tipo === 'correccion' || v.tipo === 'archivo').sort((a, b) => b.fecha.localeCompare(a.fecha) || a.registro.localeCompare(b.registro));
  if (!rows.length) return `<p class="nd">${esc(T.corr_none)}</p>`;
  const link = (id) => id.startsWith('ST-') ? `<a class="mono" href="${u(L, '/modes/#pistas')}">${esc(id)}</a>` : INC_ALL.some((r) => r.id === id) ? `<a class="mono" href="${u(L, `/incidents/${id}/`)}">${esc(id)}</a>` : `<a class="mono" href="${u(L, `/operations/#${id}`)}">${esc(id)}</a>`;
  return `<div class="tbl"><table><caption class="sr">${esc(T.corr_log)}</caption><thead><tr><th scope="col">${esc(T.corr_date)}</th><th scope="col">${esc(T.corr_record)}</th><th scope="col">${esc(T.corr_type)}</th><th scope="col">${esc(T.corr_detail)}</th></tr></thead><tbody>${rows.map((v) => `<tr><td class="nowrap mono">${esc(v.fecha)}</td><td>${link(v.registro)}</td><td>${esc(v.tipo === 'archivo' ? T.editorial.archivado : T.editorial.corregido)}</td><td>${esc(loc(v, 'nota', L))}</td></tr>`).join('')}</tbody></table></div>`;
}
function pageMethodology(L) {
  const T = S[L];
  global.window = global.window || {}; require('../../assets/i18n.js'); const M = { es: global.window.NW_I18N.es.method, en: global.window.NW_I18N.en.method };
  const v = Object.entries(T.verif).map(([k, n]) => `<li><b>${esc(n)}</b>: ${esc(T.verif_d[k])}</li>`).join('');
  const st = Object.entries(T.src_types).map(([k, n]) => `<li>${srcBadge(L, k)} ${esc(txv(L, { oficial: 'Gobiernos, fuerzas armadas, policías y agencias públicas (dominios .gov, .gob, .mil y equivalentes).', analisis: 'Organismos internacionales y centros de investigación (UNODC, InSight Crime, GI-TOC, entre otros).', prensa: 'Medios de comunicación.' }[k], { oficial: 'Governments, armed forces, police and public agencies (.gov, .gob, .mil and equivalent domains).', analisis: 'International bodies and research centres (UNODC, InSight Crime, GI-TOC, among others).', prensa: 'News media.' }[k]))}</li>`).join('');
  const ed = Object.entries(T.editorial).map(([k, n]) => `<li><b>${esc(n)}</b></li>`).join('');
  const body = `<h1 class="h1">${esc(T.meth_h)}</h1>
<section class="sec"><h2>${tx(L, 'Principios', 'Principles')}</h2><ul>${(M[L] || M.en.map((x) => tx(L, x, x))).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>
<section class="sec" id="cobertura"><h2>${tx(L, 'Cobertura', 'Coverage')}</h2><p>${esc(tx(L, 'NarcoWatch registra casos y operaciones en Centroamérica, el Caribe y las Guayanas, con énfasis en Guyana. Brasil y otros países de Suramérica se incluyen cuando el caso conecta con esas rutas o va hacia o desde Colombia o Venezuela. Desde diciembre de 2026, el mapa de rutas también muestra los corredores suramericanos que alimentan esas rutas (Colombia con sus vecinos, los ríos amazónicos y el corredor Perú–Bolivia–Paraguay–Brasil) y las salidas generales hacia otros continentes. Esas rutas se describen con fuente, pero los casos de esos países no se registran de forma sistemática.', 'NarcoWatch records incidents and operations in Central America, the Caribbean and the Guianas, with an emphasis on Guyana. Brazil and other South American countries are included when a case connects with those routes or runs to or from Colombia or Venezuela. Since December 2026, the routes map also shows the South American corridors that feed those routes (Colombia and its neighbours, the Amazon rivers and the Peru–Bolivia–Paraguay–Brazil corridor) and the general exits to other continents. Those routes are described with sources, but incidents in those countries are not recorded systematically.'))}</p></section>
<div class="two"><section class="sec"><h2>${esc(T.f_verif)}</h2><ul>${v}</ul></section><section class="sec"><h2>${esc(T.f_srctype)}</h2><ul class="plain">${st}</ul></section></div>
<div class="two"><section class="sec"><h2>${tx(L, 'Estados editoriales', 'Editorial statuses')}</h2><ul>${ed}</ul><p>${esc(tx(L, 'El estado editorial es independiente de la verificación de fuentes. Cada corrección queda en el historial del registro, con fecha y motivo.', 'Editorial status is independent from source verification. Every correction is kept in the record history, with date and reason.'))}</p></section>
<section class="sec"><h2>${tx(L, 'Duplicados y agregados', 'Duplicates and aggregates')}</h2><p>${esc(tx(L, 'Varias publicaciones sobre un mismo hecho forman un solo caso con varias fuentes. Si una operación describe un caso ya registrado, se enlazan y solo el caso se suma. Los totales nacionales anuales se guardan como estadísticas, separados de los casos. Un control automático busca casos del mismo país y mes con pesos parecidos.', 'Several publications about the same event form one incident with several sources. If an operation describes an incident already recorded, they are linked and only the incident is counted. National annual totals are stored as statistics, separate from incidents. An automatic check flags incidents from the same country and month with similar weights.'))}</p></section></div>
<section class="sec"><h2>${tx(L, 'Geografía', 'Geography')}</h2><p>${esc(tx(L, 'Los mapas usan los límites de Natural Earth 1:50m (dominio público). No toman posición sobre territorios en disputa, como el Esequibo: muestran la representación de esa fuente y lo indican. Los casos se ubican por país, no por coordenadas exactas, para no exponer información operativa sensible.', 'Maps use Natural Earth 1:50m boundaries (public domain). They take no position on disputed territories such as the Essequibo: they show that source\'s representation and say so. Incidents are placed by country, not exact coordinates, to avoid exposing sensitive operational information.'))}</p></section>
<section class="sec" id="correcciones" aria-labelledby="h-corr"><h2 id="h-corr">${esc(T.corr_log)}</h2><p>${esc(tx(L, 'Si encuentras un error, escribe a contacto@narcowatch.org indicando el identificador del registro. Revisamos cada solicitud y, si corresponde, corregimos el registro y anotamos la corrección en su historial. Un registro archivado deja de contar en totales y descargas, pero su ficha sigue disponible con el motivo.', 'If you find an error, write to contacto@narcowatch.org with the record identifier. We review every request and, where appropriate, correct the record and note the correction in its history. An archived record stops counting in totals and downloads, but its page remains available with the reason.'))}</p>${corrTable(L)}</section>`;
  return layout(L, { path: '/methodology/', section: '/methodology/', title: T.meth_h, body });
}

// ---------- dónde denunciar: canales oficiales por país (data/canales_denuncia.json) ----------
const CANALES = (() => { const f = path.join(ROOT, 'data', 'canales_denuncia.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; })();
function pageReportCrime(L) {
  const C = CANALES;
  const lab = {
    email: tx(L, 'Correo', 'Email'), tel: tx(L, 'Teléfono', 'Phone'), tel24: tx(L, 'Teléfono (24 h)', 'Phone (24 h)'), free: tx(L, 'Línea gratuita', 'Toll-free line'),
    drugline: tx(L, 'Línea antidrogas', 'Anti-drug line'), emerg: tx(L, 'Emergencias', 'Emergencies'), cs: 'Crime Stoppers', police: tx(L, 'Policía', 'Police'),
    online: tx(L, 'En línea', 'Online'), online24: tx(L, 'En línea (24 h)', 'Online (24 h)'), whatsapp: 'WhatsApp', tipline: tx(L, 'Línea de avisos', 'Tip line'),
  };
  const anon = {
    si: tx(L, 'Sí', 'Yes'), conf: tx(L, 'Sí, confidencial', 'Yes, confidential'), reserva: tx(L, 'Con reserva de identidad', 'Identity kept confidential'),
    cs: tx(L, 'Sí (Crime Stoppers)', 'Yes (Crime Stoppers)'), form: tx(L, 'Según el formulario', 'Depends on the form'), no_ind: tx(L, 'No indicado', 'Not stated'),
  };
  const link = (k, v) => {
    if (k === 'email') return `<a href="mailto:${esc(v)}">${esc(v)}</a>`;
    if (k === 'online' || k === 'online24') { const host = v.match(/[a-z0-9.-]+\.[a-z]{2,}(\/[a-z/]+)?/i); return host ? `<a href="https://${esc(host[0])}" rel="noopener">${esc(v)}</a>` : esc(v); }
    if (/^[0-9+\s()-]+$/.test(v.split('·')[0]) && !v.includes('·')) return `<a href="tel:${esc(v.replace(/[^0-9+]/g, ''))}">${esc(v)}</a>`;
    return esc(v);
  };
  const cards = C.canales.map((c) => `<article class="den-card"><h3>${c.iso.map((i) => flag(i, 'flag', 20)).join('')} ${esc(c.pais ? (c.pais[L] || c.pais.en) : cByIso(L, c.iso[0]))}</h3><p class="den-inst">${esc(c.inst[L] || c.inst.en)}</p>
<dl>${c.canales.map(([k, v]) => `<dt>${esc(lab[k] || k)}</dt><dd>${link(k, v)}</dd>`).join('')}<dt>${esc(tx(L, 'Anónimo', 'Anonymous'))}</dt><dd>${esc(anon[c.anon] || c.anon)}</dd></dl>
${c.nota ? `<p class="dim">${esc(c.nota[L] || c.nota.en)}</p>` : ''}<p class="den-src">${esc(tx(L, 'Fuente oficial', 'Official source'))}: ${extLink(c.fuente.u, c.fuente.n[L] || c.fuente.n.en)}</p></article>`).join('');
  const pend = C.pendientes.map((i) => cByIso(L, i)).sort((a, b) => a.localeCompare(b, L)).join(', ');
  const body = `<h1 class="h1">${esc(tx(L, 'Dónde denunciar', 'Where to report'))}</h1>
<p class="lead">${esc(tx(L, 'Canales oficiales de cada país para informar sobre tráfico de drogas. NarcoWatch no recibe denuncias ni las reenvía: solo reúne los canales que publican las propias autoridades.', 'Official channels in each country for reporting drug trafficking. NarcoWatch does not receive or forward reports: it only lists the channels published by the authorities themselves.'))}</p>
<section class="den-safe" aria-labelledby="h-safe"><h2 id="h-safe">${esc(tx(L, 'Antes de denunciar', 'Before you report'))}</h2><ul>
<li>${esc(tx(L, 'Si hay peligro inmediato, llama al número de emergencias del país.', 'If there is immediate danger, call the country’s emergency number.'))}</li>
<li>${esc(tx(L, 'No investigues por tu cuenta: no sigas a personas, no tomes fotos de cerca y no confrontes a nadie.', 'Do not investigate on your own: do not follow people, take close-up photos or confront anyone.'))}</li>
<li>${esc(tx(L, 'Usa preferentemente los canales que aceptan denuncias anónimas y no compartas tu denuncia en redes sociales.', 'Prefer channels that accept anonymous reports, and do not share your report on social media.'))}</li>
<li>${esc(tx(L, 'Si sospechas que hay funcionarios involucrados, considera el canal de otra institución (la fiscalía en lugar de la policía, o al revés).', 'If you suspect officials are involved, consider another institution’s channel (the prosecutor’s office instead of the police, or the other way round).'))}</li></ul></section>
<section class="sec" aria-labelledby="h-can"><h2 id="h-can">${esc(tx(L, 'Canales por país', 'Channels by country'))}</h2><p class="dim">${esc(tx(L, `Cada canal enlaza a la página oficial donde se publica. Última revisión: ${fmtDate(L, C.revisado)}. Si un dato cambió, escríbenos a contacto@narcowatch.org.`, TP('Each channel links to the official page where it is published. Last reviewed: {0}. If something has changed, write to contacto@narcowatch.org.', [fmtDate(L, C.revisado)])))}</p>
<div class="den-grid">${cards}</div></section>
<section class="sec" aria-labelledby="h-us"><h2 id="h-us">${esc(tx(L, 'Tráfico hacia Estados Unidos', 'Trafficking to the United States'))}</h2><p>${esc(tx(L, 'La DEA recibe información sobre tráfico de drogas, también de forma anónima, en su formulario en línea:', 'The DEA accepts information on drug trafficking, including anonymously, through its online form:'))} ${extLink('https://www.dea.gov/submit-tip', 'dea.gov/submit-tip')}. ${esc(tx(L, 'Para un peligro inmediato, la propia DEA recomienda acudir a la policía local.', 'For immediate danger, the DEA itself advises contacting the local police.'))}</p></section>
<section class="sec" aria-labelledby="h-pend"><h2 id="h-pend">${esc(tx(L, 'Países pendientes', 'Pending countries'))}</h2><p>${esc(tx(L, 'Para estos países todavía no encontramos un canal publicado por la autoridad, o solo aparece en la prensa. Los agregaremos cuando lo confirmemos en una fuente oficial:', 'For these countries we have not yet found a channel published by the authorities, or it only appears in the press. We will add them once confirmed in an official source:'))} ${esc(pend)}.</p></section>`;
  return layout(L, { path: '/report/', section: '/report/', title: tx(L, 'Dónde denunciar', 'Where to report'), desc: tx(L, 'Canales oficiales para denunciar el tráfico de drogas en Centroamérica, el Caribe y las Guayanas.', 'Official channels for reporting drug trafficking in Central America, the Caribbean and the Guianas.'), body });
}

function pageAbout(L) {
  const T = S[L];
  const body = `<h1 class="h1">${esc(T.about_h)}</h1><div class="article">
<p class="lead">${esc(T.site_desc)}</p>
<p>${esc(tx(L, 'NarcoWatch es un observatorio independiente. Registra incautaciones, operaciones, pistas clandestinas y rutas a partir de fuentes abiertas, y publica cada dato con su fuente para que cualquiera pueda verificarlo.', 'NarcoWatch is an independent observatory. It records seizures, operations, clandestine airstrips and routes from open sources, and publishes every data point with its source so anyone can verify it.'))}</p>
<p>${esc(tx(L, 'No tiene afiliación con ningún gobierno, fuerza de seguridad ni organismo oficial, ni relación con observatorios oficiales como el Observatorio Interamericano sobre Drogas (OEA) o el Observatorio de Drogas de Colombia.', 'It has no affiliation with any government, security force or official body, and no relation to official observatories such as the OAS Inter-American Observatory on Drugs or the Colombian Drug Observatory.'))}</p>
<p>${esc(tx(L, 'No publica datos personales de particulares ni información que pueda comprometer operaciones en curso.', 'It does not publish personal data of private individuals or information that could compromise ongoing operations.'))}</p>
<p class="dim">${esc(tx(L, 'Banderas: flag-icons (licencia MIT). Mapas: Natural Earth (dominio público). Tipografías: IBM Plex (licencia OFL).', 'Flags: flag-icons (MIT licence). Maps: Natural Earth (public domain). Typefaces: IBM Plex (OFL licence).'))} <a href="/assets/flags/LICENSE-flag-icons.txt">${tx(L, 'Licencia de las banderas', 'Flag licence')}</a></p>
<p>${esc(T.contact)}: contacto@narcowatch.org · <a href="${u(L, '/privacy/')}">${esc(T.privacy)}</a> · <a href="${u(L, '/methodology/')}">${esc(T.meth_h)}</a></p></div>`;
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
  CTRY.filter((c) => c.centroide).forEach((c) => add({ type: 'country', title: txv(L, c.nombre_es, c.nombre_en), text: `${c.nombre_es} ${c.nombre_en} ${c.region} ${c.iso3}`, country: txv(L, c.nombre_es, c.nombre_en), date: '', cat: txv(L, c.region, c.region_en), inst: '', src: '', url: u(L, `/countries/${c.slug}/`) }));
  ORGS.forEach((o) => { const slug = CBY[o.iso3]?.slug; add({ type: 'organization', title: loc(o, 'nombre', L), text: `${o.nombre_es} ${o.nombre_en} ${o.id}`, country: cByIso(L, o.iso3), date: '', cat: txv(L, o.tipo, o.tipo_en), inst: '', src: '', url: slug && CBY[o.iso3]?.centroide ? u(L, `/countries/${slug}/`) : u(L, `/operations/?inst=${o.id}`) }); });
  SRCS.forEach((s) => add({ type: 'source', title: s.nombre || s.dominio, text: `${s.dominio}`, country: '', date: '', cat: T.src_types[s.tipo], inst: '', src: '', url: s.url }));
  REPS.forEach((r) => add({ type: 'report', title: loc(r, 'titulo', L), text: `${loc(r, 'resumen', L)} ${r.id}`, country: repPlace(L, r), date: r.fecha, cat: T.rep_types[r.tipo], inst: '', src: '', url: u(L, `/reports/${r.id}/`) }));
  AGR.forEach((a) => add({ type: 'page', title: loc(a, 'titulo', L), text: `${loc(a, 'resumen', L)} ${a.id} ${a.partes.map((i) => cByIso(L, i)).join(' ')}`, country: a.partes.map((i) => cByIso(L, i)).join(', '), date: a.firma || '', cat: T.ag_h, inst: '', src: '', url: u(L, `/agreements/#${a.id}`) }));
  Object.entries(T.nav).forEach(([p, name]) => add({ type: 'page', title: name, text: '', country: '', date: '', cat: '', inst: '', src: '', url: u(L, p) }));
  add({ type: 'page', title: T.an_balloon_h, text: tx(L, 'efecto globo Venezuela Guyana Brasil Roraima Amapá Surinam desplazamiento rutas', 'balloon effect Venezuela Guyana Brazil Roraima Amapá Suriname displacement routes'), country: '', date: '', cat: T.analysis_label, inst: '', src: '', url: u(L, '/analysis/#globo') });
  add({ type: 'page', title: T.an_value_h, text: tx(L, 'valor precio kilo dólares destino Estados Unidos Europa', 'value price kilo dollars destination United States Europe'), country: '', date: '', cat: T.analysis_label, inst: '', src: '', url: u(L, '/analysis/#valor') });
  return docs;
}

// ---------- privacidad, 404 y archivos de lanzamiento ----------
// Antiguas anclas del sitio de una sola página → páginas nuevas.
const OLD_HASH = { modalidades: '/modes/', kpis: '/', mapa: '/', map: '/', legend: '/', guyana: '/countries/guyana/', 'guy-sum': '/countries/guyana/', 'guy-list': '/countries/guyana/', 'canu-note': '/countries/guyana/', 'chart-canu': '/countries/guyana/', report: '/reports/', globo: '/analysis/#globo', decisions: '/analysis/#globo', 'bra-list': '/countries/brazil/', tendencia: '/analysis/', 'chart-paises': '/analysis/', 'serie-pistas': '/modes/#pistas', 'chart-pistas': '/modes/#pistas', pistas: '/modes/#pistas', 'strip-cards': '/modes/#pistas', 'tbl-pistas': '/modes/#pistas', operaciones: '/operations/', 'ops-sum': '/operations/', ops: '/operations/', analisis: '/analysis/', registro: '/incidents/', 'vbox-precios': '/analysis/#valor', prices: '/analysis/#valor', avg: '/analysis/#valor', 'vbox-valor': '/analysis/#valor', vtotal: '/analysis/#valor', vrows: '/analysis/#valor' };
function pagePrivacy(L) {
  const src = fs.readFileSync(path.join(ROOT, 'privacidad.html'), 'utf8');
  const m = src.match(new RegExp(`<article class="legal" lang="${L}" id="${L}"[^>]*>([\\s\\S]*?)</article>`));
  let inner = m ? m[1] : '';
  const xf = path.join(__dirname, 'i18n', `privacy-${L}.html`);
  if (XL.includes(L) && fs.existsSync(xf)) inner = fs.readFileSync(xf, 'utf8');
  inner = inner.replace(/<p><a href="\/">[^<]*<\/a><\/p>/, '').replace(/<p class="brand">[\s\S]*?<\/p>/, '').replace(/<h1>[\s\S]*?<\/h1>/, '');
  inner = inner.replace(/<h2>/g, '<h2 class="h2">');
  return layout(L, { path: '/privacy/', section: '', title: S[L].privacy, body: `<h1 class="h1">${esc(S[L].privacy)}</h1><div class="article">${inner}</div>` });
}
function page404() {
  const body = `<h1 class="h1">Página no encontrada <span class="dim">· Page not found</span></h1>
<p class="lead">La dirección no existe o cambió. <span lang="en">This address does not exist or has changed.</span></p>
<p><a class="btn" href="${u('es', '/')}">Ir al inicio</a> <a class="btn-sec" href="${u('en', '/')}" lang="en">Go to the home page</a></p>
<p>${esc('Puedes usar el buscador de arriba. Si llegaste desde un enlace antiguo de NarcoWatch, escríbenos a contacto@narcowatch.org.')}</p>`;
  return layout('es', { path: '/', section: '', title: 'Página no encontrada', body, noindex: true });
}
function launchFiles(paths) {
  // _redirects: el beta y la vista previa pasan a la raíz; los datos antiguos a los nuevos conjuntos.
  write('_redirects', [
    '/beta /es/ 301', '/beta/ /es/ 301', '/beta/* /:splat 301',
    '/prueba /es/ 301', '/prueba/* /es/ 301',
    '/privacidad /es/privacy/ 301', '/privacidad.html /es/privacy/ 301',
    '/data/eventos.json /data/v1/incidents.json 301', '/data/operaciones.json /data/v1/operations.json 301',
    '/data/rutas.json /data/v1/routes.json 301', '/data/informes.json /data/v1/reports.json 301',
    '/data/pistas_reportes.json /data/v1/statistics.json 301', '/data/incautaciones.json /data/v1/statistics.json 301',
    '/data/pistas_serie.json /data/v1/statistics.json 301', '/data/guyana_canu.json /data/v1/statistics.json 301',
    '/data/precios.json /es/analysis/ 301', '/data/decisiones.json /es/analysis/ 301', '/data/meta.json /data/v1/datapackage.json 301',
    '',
  ].join('\n'));
  // _headers: seguridad y caché.
  write('_headers', `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
/assets/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/static/*
  Cache-Control: public, max-age=3600
/data/*
  Access-Control-Allow-Origin: *
`);
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  const urls = paths.filter((p) => /^es\/.*index\.html$/.test(p)).map((p) => p.replace(/index\.html$/, ''));
  const sm = urls.map((p) => { const rest = p.slice(3); const pr = /\/(incidents|reports)\/NW-/.test(p) ? '0.6' : rest === '' ? '1.0' : '0.8';
    const alts = LANGS.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE}/${l}/${rest}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/es/${rest}"/>`;
    return LANGS.map((l) => `<url><loc>${SITE}/${l}/${rest}</loc><lastmod>${REF}</lastmod><priority>${pr}</priority>${alts}</url>`).join('\n'); }).join('\n');
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sm}\n</urlset>\n`);
  // recursos estáticos que usan las páginas
  const cp = (rel) => { const d = path.join(OUT, rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(ROOT, rel), d); };
  for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'fonts'))) cp(`assets/fonts/${f}`);
  ['assets/favicon.svg', 'assets/og-es.png', 'assets/og-en.png'].forEach(cp);
  for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'flags'))) cp(`assets/flags/${f}`);
  write('CNAME', fs.readFileSync(path.join(ROOT, 'CNAME'), 'utf8'));
}
// ---------- principal ----------
function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'static'), { recursive: true });
  for (const f of ['platform.css', 'platform.js', 'map.js']) fs.copyFileSync(path.join(__dirname, f), path.join(OUT, 'static', f));
  fs.copyFileSync(path.join(ROOT, 'assets', 'd3.v7.9.0.min.js'), path.join(OUT, 'static', 'd3.min.js'));
  fs.copyFileSync(path.join(ROOT, 'assets', 'vendor', 'topojson-client-3.1.0.min.js'), path.join(OUT, 'static', 'topojson-client.min.js'));
  fs.copyFileSync(path.join(ROOT, 'assets', 'geo', 'countries-50m.json'), path.join(OUT, 'static', 'countries-50m.json'));
  fs.copyFileSync(path.join(ROOT, 'assets', 'vendor', 'minisearch-7.1.0.js'), path.join(OUT, 'static', 'minisearch.js'));
  const info = writeData();
  const pdfDir = path.join(ROOT, 'db', 'pdf');
  if (fs.existsSync(pdfDir)) { fs.mkdirSync(path.join(OUT, 'data', 'v1', 'reports'), { recursive: true }); for (const f of fs.readdirSync(pdfDir)) if (f.endsWith('.pdf') || f.endsWith('.png')) fs.copyFileSync(path.join(pdfDir, f), path.join(OUT, 'data', 'v1', 'reports', f)); }
  let pages = 0;
  const done = [];
  const put = (rel, html) => { write(rel, html); pages++; done.push(rel); };
  for (const L of LANGS) {
    put(`${L}/index.html`, pageHome(L));
    put(`${L}/latest/index.html`, pageLatest(L));
    put(`${L}/incidents/index.html`, pageIncidents(L));
    INC_ALL.forEach((r) => put(`${L}/incidents/${r.id}/index.html`, pageIncident(L, r)));
    put(`${L}/countries/index.html`, pageCountries(L));
    CTRY.filter((c) => c.centroide).forEach((c) => put(`${L}/countries/${c.slug}/index.html`, pageCountry(L, c)));
    put(`${L}/modes/index.html`, pageModes(L));
    put(`${L}/operations/index.html`, pageOperations(L));
    put(`${L}/analysis/index.html`, pageAnalysis(L));
    ANS.forEach((a) => put(`${L}/analysis/countries/${a.slug}/index.html`, pageCountryAnalysis(L, a)));
    put(`${L}/reports/index.html`, pageReports(L));
    REPS.forEach((r) => put(`${L}/reports/${r.id}/index.html`, pageReport(L, r)));
    put(`${L}/agreements/index.html`, pageAgreements(L));
    put(`${L}/data/index.html`, pageData(L, info));
    put(`${L}/methodology/index.html`, pageMethodology(L));
    if (CANALES) put(`${L}/report/index.html`, pageReportCrime(L));
    put(`${L}/about/index.html`, pageAbout(L));
    put(`${L}/privacy/index.html`, pagePrivacy(L));
    write(`static/search-${L}.json`, JSON.stringify(searchIndex(L)));
  }
  // raíz: elige idioma; las anclas del sitio anterior (/#operaciones…) van a su página nueva
  write('index.html', `<!doctype html><html lang="es"><head><meta charset="utf-8">${BETA ? '<meta name="robots" content="noindex">' : ''}<meta name="viewport" content="width=device-width,initial-scale=1"><title>NarcoWatch — Observatorio del narcotráfico en Centroamérica, el Caribe y las Guayanas</title>
<link rel="canonical" href="${SITE}/es/">${LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE}/${l}/">`).join('')}<link rel="alternate" hreflang="x-default" href="${SITE}/es/">
<script>(function(){var H=${JSON.stringify(OLD_HASH)};var A=${JSON.stringify(LANGS)};var C=null;var h=location.hash.slice(1);var l=null,s=null;try{l=localStorage.getItem('nw-lang-pick');s=localStorage.getItem('nw-lang')}catch(e){}if(A.indexOf(l)<0)l=C;if(A.indexOf(l)<0)l=s;if(A.indexOf(l)<0){var n=(navigator.language||'es').toLowerCase().slice(0,2);l=A.indexOf(n)>=0?n:'en'}if(h&&H[h])l='es';location.replace('${BASE}/'+l+(h&&H[h]?H[h]:'/'))})();</script></head>
<body><p><a href="${BASE}/es/">Español</a> · <a href="${BASE}/en/">English</a> · <a href="${BASE}/pt/">Português</a> · <a href="${BASE}/nl/">Nederlands</a> · <a href="${BASE}/fr/">Français</a></p></body></html>`);
  write('404.html', page404());
  if (!BETA) launchFiles(done);
  console.log(`Páginas: ${pages} · salida: ${path.relative(ROOT, OUT)}/ · base: ${BASE || '/'}`);
  if (TM_MISS.size) console.log(`Textos de registros sin traducir (pt/nl/fr): ${TM_MISS.size} · python3 -I scripts/i18n_records.py pending`);
  if (I18N_MISS.size) { console.log(`Textos sin traducir (pt/nl/fr): ${I18N_MISS.size}`); if (process.env.NW_I18N_DUMP) fs.writeFileSync(process.env.NW_I18N_DUMP, JSON.stringify([...I18N_MISS].sort(), null, 1)); }
}
main();
