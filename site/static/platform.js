// NarcoWatch plataforma: mejoras en el navegador (buscador, filtros, periodo, copiar). El contenido ya viene en el HTML.
(function () {
  'use strict';
  const B = document.body.dataset.base || '';
  const L = document.body.dataset.lang || 'es';
  const STR = window.NW_STR || {};
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  try { localStorage.setItem('nw-lang', L); } catch (e) {}
  // elección expresa en el selector: manda sobre el país y el navegador en la página raíz
  document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('.lang-m a[lang]'); if (a) { try { localStorage.setItem('nw-lang-pick', a.getAttribute('lang')); } catch (err) {} } });

  // enlaces antiguos del sitio de una sola página: /en/#operaciones → /en/operations/
  const OLD = window.NW_OLD_HASH;
  if (OLD && location.hash && OLD[location.hash.slice(1)] && OLD[location.hash.slice(1)] !== '/' && /^\/(es|en)\/?$/.test(location.pathname.slice(B.length))) { location.replace(B + '/' + L + OLD[location.hash.slice(1)]); return; }

  // ---------- periodo ----------
  const params = new URLSearchParams(location.search);
  function setPeriod(p) {
    document.body.dataset.period = p;
    $$('[data-p]').forEach((el) => {
      const on = el.dataset.p === p;
      if (el instanceof SVGElement) { if (on) el.removeAttribute('display'); else el.setAttribute('display', 'none'); }
      else el.hidden = !on;
    });
    $$('[data-period-link]').forEach((x) => x.toggleAttribute('aria-current', x.dataset.periodLink === p));
  }
  const per = params.get('periodo');
  if (per && ['90d', '12m', 'all'].includes(per)) setPeriod(per);
  else $$('[data-period-link="all"]').forEach((a) => a.setAttribute('aria-current', 'true'));
  $$('[data-period-link]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); const p = a.dataset.periodLink;
    requestAnimationFrame(() => setPeriod(p));
    const q = new URLSearchParams(location.search); if (p === 'all') q.delete('periodo'); else q.set('periodo', p);
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
  }));

  // ---------- copiar ----------
  $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    const t = $(b.dataset.copy)?.textContent || '';
    try { await navigator.clipboard.writeText(t); const o = b.textContent; b.textContent = STR.copied || '✓'; setTimeout(() => { b.textContent = o; }, 1500); }
    catch (e) { const r = document.createRange(); r.selectNodeContents($(b.dataset.copy)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }));

  // ---------- filtros (tablas con data-filter-table) ----------
  const form = $('[data-filter-form]'), table = $('[data-filter-table]');
  if (form && table) {
    const rows = $$('tbody tr', table);
    const size = +table.dataset.pageSize || 25;
    const pager = $('[data-pager]'), empty = $('[data-empty]'), count = $('[data-count]'), active = $('[data-active]');
    let page = 1;
    const fields = $$('select, input', form);
    fields.forEach((f) => { const v = params.get(f.name); if (v != null) f.value = v; });
    const state = () => Object.fromEntries(fields.filter((f) => f.value).map((f) => [f.name, f.value]));
    function apply(push) {
      const s = state();
      const q = norm(s.q || '').split(/\s+/).filter(Boolean);
      const vis = rows.filter((r) => {
        for (const [k, v] of Object.entries(s)) {
          if (k === 'q') continue;
          if (k === 'desde') { if (r.dataset.date < v) return false; continue; }
          if (k === 'hasta') { if (r.dataset.date > v) return false; continue; }
          const attr = r.getAttribute('data-f-' + k);
          if (attr == null) continue;
          if (!attr.split('|').includes(v)) return false;
        }
        if (q.length) { const t = norm(r.dataset.text); if (!q.every((w) => t.includes(w))) return false; }
        return true;
      });
      const pages = Math.max(1, Math.ceil(vis.length / size)); if (page > pages) page = pages;
      rows.forEach((r) => { r.hidden = true; });
      vis.slice((page - 1) * size, page * size).forEach((r) => { r.hidden = false; });
      count.textContent = ({ es: `${vis.length} de ${rows.length} registros`, pt: `${vis.length} de ${rows.length} registros`, nl: `${vis.length} van ${rows.length} records`, fr: `${vis.length} sur ${rows.length} enregistrements` })[L] || `${vis.length} of ${rows.length} records`;
      active.replaceChildren();
      const labels = Object.fromEntries(fields.map((f) => [f.name, f.closest('label')?.firstChild?.textContent?.trim() || f.name]));
      if (Object.keys(s).length) {
        active.append(document.createTextNode(' · ' + (STR.active || '') + ' '));
        Object.entries(s).forEach(([k, v]) => {
          const f = form.elements[k]; const txt = f.tagName === 'SELECT' ? f.options[f.selectedIndex].text : v;
          const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = `${labels[k]}: ${txt} ✕`;
          b.setAttribute('aria-label', `${labels[k]}: ${txt}`); b.addEventListener('click', () => { f.value = ''; page = 1; apply(true); }); active.appendChild(b);
        });
      }
      empty.hidden = vis.length > 0;
      pager.replaceChildren();
      if (pages > 1) {
        const mk = (t, p, dis) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.disabled = dis; b.addEventListener('click', () => { page = p; apply(false); table.scrollIntoView({ block: 'start' }); }); return b; };
        pager.append(mk('← ' + (STR.prev || ''), page - 1, page === 1), Object.assign(document.createElement('span'), { textContent: ({ es: `Página ${page} de ${pages}`, pt: `Página ${page} de ${pages}`, nl: `Pagina ${page} van ${pages}`, fr: `Page ${page} sur ${pages}` })[L] || `Page ${page} of ${pages}` }), mk((STR.next || '') + ' →', page + 1, page === pages));
      }
      if (push) { const u = new URLSearchParams(s); history.replaceState(null, '', location.pathname + (u.toString() ? '?' + u : '') + location.hash); }
      window.__nwVisible = vis;
    }
    let t; form.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { page = 1; apply(true); }, 120); });
    form.addEventListener('change', () => { page = 1; apply(true); });
    $('[data-reset]', form)?.addEventListener('click', () => setTimeout(() => { fields.forEach((f) => { f.value = ''; }); page = 1; apply(true); }, 0));
    apply(false);
    if (location.hash) { const target = document.getElementById(location.hash.slice(1)); if (target && target.hidden) { fields.forEach((f) => { f.value = ''; }); apply(false); } if (target) { target.hidden = false; target.classList.add('flash'); target.scrollIntoView(); } }
    // descarga CSV de la consulta
    const dl = $('[data-dl]');
    const dataEl = $('#rows-data');
    if (dl && dataEl) dl.addEventListener('click', () => {
      const all = JSON.parse(dataEl.textContent);
      const ids = new Set((window.__nwVisible || rows).map((r) => r.id || r.querySelector('td')?.textContent.trim()));
      const sel = all.filter((r) => ids.has(r.id));
      const cols = Object.keys(all[0] || {});
      const sep = ['es', 'pt', 'nl', 'fr'].includes(L) ? ';' : ',';
      const cell = (v) => { if (v == null) return ''; let s = String(v); if (/^[=+\-@]/.test(s) && isNaN(+s)) s = "'" + s; return (s.includes(sep) || /["\n\r]/.test(s)) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const csv = '﻿' + [cols.join(sep), ...sel.map((r) => cols.map((c) => cell(r[c])).join(sep))].join('\r\n') + '\r\n';
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `narcowatch-${dl.dataset.dl}-${new Date().toISOString().slice(0, 10)}.csv`; document.body.appendChild(a); a.click(); a.remove();
    });
  }

  // ---------- buscador universal ----------
  const input = $('#q'), list = $('#q-list');
  if (!input || !list) return;
  $$('[data-proxy]').forEach((p) => {
    p.addEventListener('focus', () => { input.scrollIntoView({ block: 'nearest' }); });
    p.addEventListener('input', () => { input.value = p.value; input.dispatchEvent(new Event('input')); input.focus(); });
  });
  const SYN = [
    ['cocaina', 'cocaine', 'coca', 'droga', 'drug', 'clorhidrato'], ['avioneta', 'aeronave', 'avion', 'plane', 'aircraft', 'narcoavioneta', 'cessna', 'aereo', 'air'],
    ['lancha', 'go-fast', 'gofast', 'embarcacion', 'boat', 'vessel', 'maritimo', 'maritime', 'semisumergible', 'semi-submersible', 'buque', 'ship'],
    ['pista', 'pistas', 'airstrip', 'airstrips', 'narcopista'], ['eeuu', 'ee.uu', 'usa', 'estados unidos', 'united states', 'us'],
    ['incautacion', 'decomiso', 'seizure', 'seized', 'incautado'], ['guyana', 'guayana'], ['brasil', 'brazil'], ['policia', 'police'], ['ejercito', 'army', 'militar', 'military'],
    ['contenedor', 'container', 'puerto', 'port'], ['camion', 'truck', 'vehiculo', 'vehicle', 'carretera', 'road', 'terrestre', 'land'],
  ];
  const synOf = (w) => { const n = norm(w); const g = SYN.find((s) => s.includes(n)); return g ? g : [n]; };
  let ms = null, docs = null, loading = null, idx = -1, items = [];
  function load() {
    if (ms) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = B + '/static/minisearch.js';
      s.onload = () => fetch(`${B}/static/search-${L}.json`).then((r) => r.json()).then((d) => {
        docs = d;
        ms = new window.MiniSearch({ fields: ['title', 'text', 'country', 'inst', 'src', 'cat'], storeFields: ['type', 'title', 'country', 'date', 'cat', 'url', 'text'], processTerm: (t) => norm(t), searchOptions: { boost: { title: 3, country: 2, inst: 1.5 }, fuzzy: 0.2, prefix: true, combineWith: 'OR' } });
        ms.addAll(d); res();
      }).catch(rej);
      s.onerror = rej; document.head.appendChild(s);
    });
    return loading;
  }
  input.addEventListener('focus', () => { load(); }, { once: true });
  const hl = (text, words) => {
    const span = document.createElement('span'); if (!words.length) { span.textContent = text; return span; }
    const nt = norm(text); let i = 0; const marks = [];
    words.forEach((w) => { let p = nt.indexOf(w); while (w && p !== -1) { marks.push([p, p + w.length]); p = nt.indexOf(w, p + w.length); } });
    marks.sort((a, b) => a[0] - b[0]);
    marks.forEach(([a, b]) => { if (a < i) return; span.append(text.slice(i, a)); const m = document.createElement('mark'); m.textContent = text.slice(a, b); span.append(m); i = b; });
    span.append(text.slice(i)); return span;
  };
  function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); idx = -1; }
  function setActive(i) {
    items.forEach((el, j) => el.setAttribute('aria-selected', String(j === i))); idx = i;
    if (items[i]) { input.setAttribute('aria-activedescendant', items[i].id); items[i].scrollIntoView({ block: 'nearest' }); }
  }
  async function run() {
    const q = input.value.trim();
    if (q.length < 2) { close(); return; }
    await load();
    const words = q.split(/\s+/).map(norm).filter(Boolean);
    const expanded = [...new Set(words.flatMap(synOf))].join(' ');
    let res = ms.search(expanded);
    const sortDate = /\b(reciente|recientes|latest|recent|ultimo|ultimos)\b/.test(norm(q));
    res = res.slice(0, 40);
    if (sortDate) res.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    list.replaceChildren(); items = [];
    if (!res.length) { const p = document.createElement('p'); p.className = 'q-none'; p.textContent = STR.none; list.appendChild(p); }
    const groups = {}; res.forEach((r) => { (groups[r.type] = groups[r.type] || []).push(r); });
    const order = ['incident', 'operation', 'country', 'organization', 'report', 'page', 'source'];
    let n = 0;
    // el grupo con el mejor resultado va primero (res ya viene ordenado por relevancia o por fecha)
    const rank = (t) => res.findIndex((r) => r.type === t);
    order.filter((t) => groups[t]).sort((a, b) => rank(a) - rank(b) || order.indexOf(a) - order.indexOf(b)).forEach((t) => {
      const g = document.createElement('div'); g.setAttribute('role', 'group'); const h = document.createElement('p'); h.className = 'q-h'; h.textContent = STR.types[t] || t; h.id = 'qg-' + t; g.setAttribute('aria-labelledby', h.id); g.appendChild(h);
      groups[t].slice(0, 5).forEach((r) => {
        const a = document.createElement('a'); a.href = r.url; a.className = 'q-item'; a.setAttribute('role', 'option'); a.id = 'qo-' + (n++);
        if (/^https?:/.test(r.url)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
        const t1 = document.createElement('span'); t1.className = 'q-t'; t1.appendChild(hl(r.title, words));
        const t2 = document.createElement('span'); t2.className = 'q-m'; t2.textContent = [r.date, r.country, r.cat].filter(Boolean).join(' · ');
        const t3 = document.createElement('span'); t3.className = 'q-d'; t3.appendChild(hl(String(r.text || '').slice(0, 140), words));
        a.append(t1, t2, t3); g.appendChild(a); items.push(a);
      });
      list.appendChild(g);
    });
    list.hidden = false; input.setAttribute('aria-expanded', 'true'); setActive(-1);
  }
  let tm; input.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 90); });
  input.addEventListener('keydown', (e) => {
    if (list.hidden && e.key === 'ArrowDown') { run(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(items.length - 1, idx + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(0, idx - 1)); }
    else if (e.key === 'Enter') { const t = items[idx] || items[0]; if (t) { e.preventDefault(); t.click(); } }
    else if (e.key === 'Escape') { close(); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) close(); });

  // ---------- mapa desplazable en pantallas chicas: empieza centrado en el Caribe ----------
  $$('.map-wrap').forEach((w) => { if (w.scrollWidth > w.clientWidth) w.scrollLeft = Math.round((w.scrollWidth - w.clientWidth) * 0.45); });

  // ---------- menú móvil: Escape lo cierra y devuelve el foco ----------
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const m = $('.menu-m[open]'); if (!m) return;
    m.open = false; const s = $('summary', m); if (s) s.focus();
  });

  // ---------- 2.4.11: que la cabecera fija no tape el elemento con foco ----------
  const hdr = $('.hdr');
  const pad = () => { if (hdr) document.documentElement.style.scrollPaddingTop = (hdr.offsetHeight + 8) + 'px'; };
  pad(); window.addEventListener('resize', pad);
  document.addEventListener('focusin', (e) => {
    if (!hdr || e.target.closest('.hdr')) return;
    const r = e.target.getBoundingClientRect(), h = hdr.getBoundingClientRect().bottom;
    if (r.top < h) window.scrollBy(0, r.top - h - 8);
  });
})();
