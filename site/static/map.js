// NarcoWatch: mapa interactivo de rutas (página de inicio). Mejora progresiva: sin JavaScript queda el mapa fijo y las tablas.
(function () {
  'use strict';
  const dataEl = document.getElementById('map-data');
  const wrap = document.getElementById('home-map');
  if (!dataEl || !wrap || !window.d3 || !window.topojson) return;
  const D = JSON.parse(dataEl.textContent);
  const ES = D.lang === 'es';
  const T = ES ? {
    view: 'Vista', views: { guy: 'Guyana', car: 'Caribe y Centroamérica', sud: 'Suramérica y Brasil', ame: 'Américas', world: 'Mundo' },
    byMode: 'Rutas por vía', other: 'Otras capas', decl: 'Rutas en declive', world: 'Rutas mundiales', inc: 'Incautaciones', pis: 'Pistas clandestinas',
    hint: 'Combine las vías libremente. Acerque con la rueda o con + y −; arrastre para moverse. En el teléfono, mueva y acerque el mapa con dos dedos. Toque una ruta, burbuja, pista o país para ver el detalle.',
    worldHint: 'Las rutas mundiales muestran salidas generales hacia otros continentes.',
    zin: 'Acercar', zout: 'Alejar', close: 'Cerrar detalle', loading: 'Cargando el mapa…', fail: 'No se pudo cargar el mapa interactivo. Se muestra el mapa fijo.',
    status: 'Estado', source: 'Fuente', profile: 'Ver el perfil del país', cases: (n) => n === 1 ? 'caso registrado' : 'casos registrados',
    noKg: 'Sin incautaciones con peso en el periodo elegido.', routesHere: (n) => n === 1 ? '1 ruta pasa por aquí.' : `${n} rutas pasan por aquí.`,
    strips: 'pistas', noNarco: 'sin vínculo confirmado con el narcotráfico', label: 'Mapa interactivo de rutas del tráfico de cocaína',
    places: [['Manaos', -60.0, -3.1], ['Leticia · Tabatinga', -69.95, -4.2], ['Santos', -46.3, -23.95], ['Barcarena', -48.6, -1.5], ['Tumaco', -78.8, 1.8], ['Urabá', -76.7, 8.1], ['VRAEM', -73.9, -12.6], ['Guayaquil', -79.9, -2.2], ['Ponta Porã', -55.7, -22.5], ['Macapá', -51.1, 0.0]],
    regions: [['Europa', 8, 50], ['África Occidental', -5, 13], ['Estados Unidos', -98, 38], ['México', -102, 23.5], ['Perú', -75, -9.5], ['Bolivia', -64.5, -16.5], ['Paraguay', -58.4, -23.4], ['Asia', 100, 35], ['Australia', 134, -25]],
    none: 'Ninguna vía encendida.',
    year: 'Año (efecto globo)', allYears: 'Todos', play: 'Recorrer los años', stop: 'Detener',
    yearHint: 'Con un año elegido, las burbujas y las pistas muestran solo ese año y reemplazan al periodo de arriba; se resaltan las rutas cuya fuente es de ese año y las demás quedan atenuadas. Las diferencias reflejan también cuánto se documentó cada año.',
    twoFingers: 'Use dos dedos para mover el mapa', yearOf: (y) => `Año ${y}`,
    showing: (n) => n === 1 ? 'Se muestra 1 ruta' : `Se muestran ${n} rutas`, clear: 'Quitar filtro', noneF: 'Ninguna ruta cumple el filtro.'
  } : {
    view: 'View', views: { guy: 'Guyana', car: 'Caribbean and Central America', sud: 'South America and Brazil', ame: 'Americas', world: 'World' },
    byMode: 'Routes by type', other: 'Other layers', decl: 'Declining routes', world: 'Global routes', inc: 'Seizures', pis: 'Clandestine airstrips',
    hint: 'Combine route types freely. Zoom with the wheel or + and −; drag to move. On a phone, move and zoom the map with two fingers. Tap a route, bubble, airstrip or country for details.',
    worldHint: 'Global routes show general exits to other continents.',
    zin: 'Zoom in', zout: 'Zoom out', close: 'Close details', loading: 'Loading the map…', fail: 'The interactive map could not be loaded. Showing the static map.',
    status: 'Status', source: 'Source', profile: 'View the country profile', cases: (n) => n === 1 ? 'recorded incident' : 'recorded incidents',
    noKg: 'No seizures with a weight in the selected period.', routesHere: (n) => n === 1 ? '1 route passes through here.' : `${n} routes pass through here.`,
    strips: 'airstrips', noNarco: 'no confirmed link to drug trafficking', label: 'Interactive map of cocaine trafficking routes',
    places: [['Manaus', -60.0, -3.1], ['Leticia · Tabatinga', -69.95, -4.2], ['Santos', -46.3, -23.95], ['Barcarena', -48.6, -1.5], ['Tumaco', -78.8, 1.8], ['Urabá', -76.7, 8.1], ['VRAEM', -73.9, -12.6], ['Guayaquil', -79.9, -2.2], ['Ponta Porã', -55.7, -22.5], ['Macapá', -51.1, 0.0]],
    regions: [['Europe', 8, 50], ['West Africa', -5, 13], ['United States', -98, 38], ['Mexico', -102, 23.5], ['Peru', -75, -9.5], ['Bolivia', -64.5, -16.5], ['Paraguay', -58.4, -23.4], ['Asia', 100, 35], ['Australia', 134, -25]],
    none: 'No route type switched on.',
    year: 'Year (balloon effect)', allYears: 'All', play: 'Step through the years', stop: 'Stop',
    yearHint: 'With a year selected, bubbles and airstrips show that year only and replace the period above; routes whose source is from that year are highlighted and the rest are dimmed. Differences also reflect how much was documented each year.',
    twoFingers: 'Use two fingers to move the map', yearOf: (y) => `Year ${y}`,
    showing: (n) => n === 1 ? 'Showing 1 route' : `Showing ${n} routes`, clear: 'Clear filter', noneF: 'No route matches the filter.'
  };
  // portugués, neerlandés y francés: traducción del observatorio sobre la base inglesa
  const XT = {
    pt: {
      view: 'Vista', views: { guy: 'Guiana', car: 'Caribe e América Central', sud: 'América do Sul e Brasil', ame: 'Américas', world: 'Mundo' },
      byMode: 'Rotas por via', other: 'Outras camadas', decl: 'Rotas em declínio', world: 'Rotas mundiais', inc: 'Apreensões', pis: 'Pistas clandestinas',
      hint: 'Combine as vias livremente. Aproxime com a roda do mouse ou com + e −; arraste para mover. No celular, mova e aproxime o mapa com dois dedos. Toque em uma rota, bolha, pista ou país para ver o detalhe.',
      worldHint: 'As rotas mundiais mostram saídas gerais para outros continentes.',
      zin: 'Aproximar', zout: 'Afastar', close: 'Fechar detalhe', loading: 'Carregando o mapa…', fail: 'Não foi possível carregar o mapa interativo. Mostra-se o mapa fixo.',
      status: 'Estado', source: 'Fonte', profile: 'Ver o perfil do país', cases: (n) => n === 1 ? 'caso registrado' : 'casos registrados',
      noKg: 'Sem apreensões com peso no período escolhido.', routesHere: (n) => n === 1 ? '1 rota passa por aqui.' : `${n} rotas passam por aqui.`,
      strips: 'pistas', noNarco: 'sem vínculo confirmado com o narcotráfico', label: 'Mapa interativo das rotas do tráfico de cocaína',
      regions: [['Europa', 8, 50], ['África Ocidental', -5, 13], ['Estados Unidos', -98, 38], ['México', -102, 23.5], ['Peru', -75, -9.5], ['Bolívia', -64.5, -16.5], ['Paraguai', -58.4, -23.4], ['Ásia', 100, 35], ['Austrália', 134, -25]],
      none: 'Nenhuma via ativada.', year: 'Ano (efeito balão)', allYears: 'Todos', play: 'Percorrer os anos', stop: 'Parar',
      yearHint: 'Com um ano escolhido, as bolhas e as pistas mostram só esse ano e substituem o período acima; as rotas cuja fonte é desse ano ficam destacadas e as demais, atenuadas. As diferenças refletem também quanto foi documentado em cada ano.',
      twoFingers: 'Use dois dedos para mover o mapa', yearOf: (y) => `Ano ${y}`,
      showing: (n) => n === 1 ? 'Mostrando 1 rota' : `Mostrando ${n} rotas`, clear: 'Remover filtro', noneF: 'Nenhuma rota corresponde ao filtro.'
    },
    nl: {
      view: 'Weergave', views: { guy: 'Guyana', car: 'Caribisch gebied en Midden-Amerika', sud: 'Zuid-Amerika en Brazilië', ame: 'Amerika', world: 'Wereld' },
      byMode: 'Routes per vervoerswijze', other: 'Andere lagen', decl: 'Dalende routes', world: 'Wereldwijde routes', inc: 'Inbeslagnames', pis: 'Clandestiene landingsbanen',
      hint: 'Combineer vervoerswijzen naar keuze. Zoom met het scrollwiel of met + en −; sleep om te verplaatsen. Op een telefoon verplaatst en zoomt u met twee vingers. Tik op een route, bel, landingsbaan of land voor details.',
      worldHint: 'Wereldwijde routes tonen algemene uitgangen naar andere continenten.',
      zin: 'Inzoomen', zout: 'Uitzoomen', close: 'Details sluiten', loading: 'Kaart laden…', fail: 'De interactieve kaart kon niet worden geladen. De vaste kaart wordt getoond.',
      status: 'Status', source: 'Bron', profile: 'Landenprofiel bekijken', cases: (n) => n === 1 ? 'geregistreerde zaak' : 'geregistreerde zaken',
      noKg: 'Geen inbeslagnames met gewicht in de gekozen periode.', routesHere: (n) => n === 1 ? 'Hier loopt 1 route.' : `Hier lopen ${n} routes.`,
      strips: 'landingsbanen', noNarco: 'geen bevestigde band met drugshandel', label: 'Interactieve kaart van cocaïnesmokkelroutes',
      regions: [['Europa', 8, 50], ['West-Afrika', -5, 13], ['Verenigde Staten', -98, 38], ['Mexico', -102, 23.5], ['Peru', -75, -9.5], ['Bolivia', -64.5, -16.5], ['Paraguay', -58.4, -23.4], ['Azië', 100, 35], ['Australië', 134, -25]],
      none: 'Geen vervoerswijze ingeschakeld.', year: 'Jaar (ballonneffect)', allYears: 'Alle', play: 'Door de jaren lopen', stop: 'Stoppen',
      yearHint: 'Met een gekozen jaar tonen bellen en landingsbanen alleen dat jaar en vervangen ze de periode hierboven; routes met een bron uit dat jaar worden gemarkeerd en de rest wordt gedimd. De verschillen weerspiegelen ook hoeveel er elk jaar werd gedocumenteerd.',
      twoFingers: 'Gebruik twee vingers om de kaart te verplaatsen', yearOf: (y) => `Jaar ${y}`,
      showing: (n) => n === 1 ? '1 route getoond' : `${n} routes getoond`, clear: 'Filter wissen', noneF: 'Geen route voldoet aan het filter.'
    },
    fr: {
      view: 'Vue', views: { guy: 'Guyana', car: 'Caraïbes et Amérique centrale', sud: 'Amérique du Sud et Brésil', ame: 'Amériques', world: 'Monde' },
      byMode: 'Routes par mode', other: 'Autres couches', decl: 'Routes en déclin', world: 'Routes mondiales', inc: 'Saisies', pis: 'Pistes clandestines',
      hint: 'Combinez les modes librement. Zoomez avec la molette ou avec + et − ; faites glisser pour vous déplacer. Sur un téléphone, déplacez et zoomez la carte avec deux doigts. Touchez une route, une bulle, une piste ou un pays pour voir le détail.',
      worldHint: 'Les routes mondiales montrent les sorties générales vers les autres continents.',
      zin: 'Zoomer', zout: 'Dézoomer', close: 'Fermer le détail', loading: 'Chargement de la carte…', fail: 'La carte interactive n’a pas pu être chargée. La carte fixe est affichée.',
      status: 'Statut', source: 'Source', profile: 'Voir la fiche du pays', cases: (n) => n === 1 ? 'cas enregistré' : 'cas enregistrés',
      noKg: 'Aucune saisie avec poids sur la période choisie.', routesHere: (n) => n === 1 ? '1 route passe par ici.' : `${n} routes passent par ici.`,
      strips: 'pistes', noNarco: 'sans lien confirmé avec le narcotrafic', label: 'Carte interactive des routes du trafic de cocaïne',
      regions: [['Europe', 8, 50], ['Afrique de l’Ouest', -5, 13], ['États-Unis', -98, 38], ['Mexique', -102, 23.5], ['Pérou', -75, -9.5], ['Bolivie', -64.5, -16.5], ['Paraguay', -58.4, -23.4], ['Asie', 100, 35], ['Australie', 134, -25]],
      none: 'Aucun mode activé.', year: 'Année (effet ballon)', allYears: 'Toutes', play: 'Parcourir les années', stop: 'Arrêter',
      yearHint: 'Avec une année choisie, les bulles et les pistes ne montrent que cette année et remplacent la période ci-dessus ; les routes dont la source date de cette année sont mises en évidence et les autres atténuées. Les écarts reflètent aussi le volume documenté chaque année.',
      twoFingers: 'Utilisez deux doigts pour déplacer la carte', yearOf: (y) => `Année ${y}`,
      showing: (n) => n === 1 ? '1 route affichée' : `${n} routes affichées`, clear: 'Retirer le filtre', noneF: 'Aucune route ne correspond au filtre.'
    }
  };
  if (XT[D.lang]) Object.assign(T, XT[D.lang]);
  // códigos numéricos ISO 3166 de la geografía → ISO3 de los países con perfil
  const NUM = { '533': 'ABW', '660': 'AIA', '028': 'ATG', '044': 'BHS', '084': 'BLZ', '076': 'BRA', '052': 'BRB', '170': 'COL', '188': 'CRI', '192': 'CUB', '531': 'CUW', '136': 'CYM', '212': 'DMA', '214': 'DOM', '218': 'ECU', '308': 'GRD', '320': 'GTM', '328': 'GUY', '340': 'HND', '332': 'HTI', '388': 'JAM', '659': 'KNA', '662': 'LCA', '500': 'MSR', '558': 'NIC', '591': 'PAN', '630': 'PRI', '222': 'SLV', '740': 'SUR', '534': 'SXM', '796': 'TCA', '780': 'TTO', '670': 'VCT', '862': 'VEN', '092': 'VGB', '850': 'VIR' };
  const BIG = new Set(['VEN', 'COL', 'BRA', 'GUY', 'SUR', 'GUF', 'ECU', 'PAN', 'CRI', 'NIC', 'HND', 'GTM', 'BLZ', 'SLV', 'CUB', 'DOM', 'HTI', 'JAM']);
  const LABEL_AT = { BRA: [-52, -10] };
  const VIEWS = { guy: [[-64.5, -1], [-52.5, 11]], car: [[-93, 6.5], [-58, 27]], sud: [[-82, -34], [-34, 13]], ame: [[-118, -56], [-32, 33]], world: [[-172, -50], [178, 72]] };
  const MODE_ORDER = ['air', 'sea', 'river', 'land'];
  const PAIS = Object.fromEntries(D.paises.map((p) => [p.iso3, p]));
  const nf = (n) => new Intl.NumberFormat(D.lang).format(Math.round(n));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const h = (tag, attrs, html) => { const e = document.createElement(tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; };

  const state = { air: true, sea: true, river: true, land: true, decl: true, world: false, inc: true, pis: true, sel: null, view: 'guy', year: 'all', rf: null };
  // filtro del contador de rutas (?rutas=grupo&via=vía): muestra solo esas rutas, incluidas las mundiales y en declive
  const RF = { all: () => true, act: (r) => r.g === 'act', up: (r) => r.up, doc: (r) => r.g === 'doc', off: (r) => r.g === 'off', new: (r) => Number(r.y) >= D.refY - 1, old: (r) => !(Number(r.y) >= D.refY - 1) };
  const parseRF = (q) => { const p = new URLSearchParams(q); const k = p.get('rutas'), m = p.get('via'); return k && RF[k] && (!m || D.modes[m]) ? { k, m: m || null } : null; };
  const period = () => document.body.dataset.period || 'all';
  const YEARS = Object.keys(D.incY || {}).sort();
  const incNow = () => state.year === 'all' ? (D.inc[period()] || []) : (D.incY[state.year] || []);

  // ---------- interfaz ----------
  const box = h('div', { class: 'imap' });
  const ctl = h('div', { class: 'imap-ctl', role: 'group', 'aria-label': T.view + ' · ' + T.byMode });
  const viewBtns = Object.keys(VIEWS).map((v) => `<button type="button" data-v="${v}" aria-pressed="${v === state.view}">${esc(T.views[v])}</button>`).join('');
  const chip = (k, label, cls) => `<button type="button" class="imap-chip" data-l="${k}" aria-pressed="${state[k]}"><i class="${cls}"></i>${esc(label)}</button>`;
  ctl.innerHTML = `<fieldset><legend>${esc(T.view)}</legend><div class="imap-views">${viewBtns}</div></fieldset>
<fieldset><legend>${esc(T.byMode)}</legend><div class="imap-row">${MODE_ORDER.map((m) => chip(m, D.modes[m], 'lg m-' + m)).join('')}</div></fieldset>
<fieldset><legend>${esc(T.other)}</legend><div class="imap-row">${chip('decl', T.decl, 'lg m-decl')}${chip('world', T.world, 'lg m-world')}${chip('inc', T.inc, 'lg bub')}${chip('pis', T.pis, 'lg lg-x')}</div><p class="imap-hint">${esc(T.worldHint)}</p></fieldset>
${YEARS.length ? `<fieldset><legend>${esc(T.year)}</legend><div class="imap-row imap-years">${['all'].concat(YEARS).map((y) => `<button type="button" class="imap-yr" data-y="${y}" aria-pressed="${y === state.year}">${esc(y === 'all' ? T.allYears : y)}</button>`).join('')}<button type="button" class="imap-play" aria-pressed="false">▶ ${esc(T.play)}</button></div><p class="imap-hint">${esc(T.yearHint)}</p></fieldset>` : ''}
<p class="imap-hint">${esc(T.hint)}</p>`;
  const stage = h('div', { class: 'imap-map' });
  stage.innerHTML = `<svg role="img" aria-label="${esc(T.label)}" tabindex="0"><g class="vp"><g class="g-land"></g><g class="g-rt"></g><g class="g-bub"></g><g class="g-pis"></g><g class="g-lbl"></g></g></svg>
<div class="imap-zoom"><button type="button" data-z="in" aria-label="${esc(T.zin)}">+</button><button type="button" data-z="out" aria-label="${esc(T.zout)}">−</button></div>
<p class="imap-year" hidden></p><div class="imap-filter" hidden aria-live="polite"><span></span> <button type="button">×&nbsp;${esc(T.clear)}</button></div><p class="imap-touch" hidden>${esc(T.twoFingers)}</p>
<p class="imap-load">${esc(T.loading)}</p>
<div class="imap-panel" hidden aria-live="polite"><button type="button" class="imap-x" aria-label="${esc(T.close)}">×</button><div class="imap-pb"></div></div>`;
  box.append(ctl, stage);

  const legend = wrap.parentNode.querySelector('.legend');
  const hint = wrap.parentNode.querySelector('.map-hint');
  const staticMap = wrap;
  staticMap.after(box);
  staticMap.hidden = true; if (legend) legend.hidden = true; if (hint) hint.hidden = true;

  const svgEl = stage.querySelector('svg');
  const svg = d3.select(svgEl), vp = svg.select('.vp');
  let W = stage.clientWidth, H = stage.clientHeight, k = 1;
  const proj = d3.geoMercator().fitExtent([[0, 0], [W, H]], { type: 'MultiPoint', coordinates: VIEWS.world });
  const P = (c) => proj(c);
  const path = d3.geoPath(proj);
  const line = d3.line().curve(d3.curveCatmullRom.alpha(0.5));
  const curve = (a0, b0, m) => { const a = P(a0), b = P(b0), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], f = m === 'air' ? 0.22 : 0.12; return `M${a[0]},${a[1]} Q${mx - dy * f},${my + dx * f} ${b[0]},${b[1]}`; };
  const routes = D.routes.map((r) => Object.assign({}, r, {
    dd: r.pts ? r.pts.map((s) => line(s.map(P))).join(' ') : curve(r.a, r.b, r.m),
    ends: r.pts ? r.pts.map((s) => P(s[s.length - 1])) : [P(r.b)]
  }));
  const visible = (r) => state.rf ? RF[state.rf.k](r) && (!state.rf.m || r.m === state.rf.m) : state[r.m] && (state.world || !r.w) && (state.decl || !r.decl);

  // ---------- detalle ----------
  const panel = stage.querySelector('.imap-panel'), pb = stage.querySelector('.imap-pb');
  const show = (html) => { pb.innerHTML = html; panel.hidden = false; };
  const hide = () => { panel.hidden = true; state.sel = null; draw(); };
  stage.querySelector('.imap-x').addEventListener('click', hide);
  const pill = (m) => `<span class="pill m-${m}">${esc(D.modes[m])}</span>`;
  const routeHTML = (r) => `${pill(r.m)}<h3>${esc(r.o)} → ${esc(r.d)}</h3><p>${esc(r.desc)}.</p><p class="dim">${esc(T.status)}: ${esc(r.est)} · <span class="mono">${esc(r.id)}</span></p><p class="dim">${esc(T.source)}: ${[r, ...(r.pv || [])].map((p) => `<a href="${esc(p.u)}" rel="noopener" target="_blank">${esc(p.f)}</a>${p.y ? ` (${esc(p.y)})` : ''}`).join('; ')}</p>`;
  const countryHTML = (iso) => {
    const p = PAIS[iso]; const i = incNow().find((x) => x.iso3 === iso);
    const n = routes.filter((r) => r.ps.includes(p.ne)).length;
    return `<h3>${esc(p.n)}</h3>${i ? `<p><b>${nf(i.kg)} kg</b> · ${i.n} ${esc(T.cases(i.n))}</p><p class="dim">${esc(i.m.map(([m, kg]) => `${m}: ${nf(kg)} kg`).join(' · '))}</p>` : `<p class="dim">${esc(T.noKg)}</p>`}${n ? `<p class="dim">${esc(T.routesHere(n))}</p>` : ''}<p><a href="${D.base}/${D.lang}/countries/${p.slug}/">${esc(T.profile)}</a></p>`;
  };

  // ---------- dibujo ----------
  const rowsTbl = Array.from(document.querySelectorAll('#map-routes tr[data-rid]'));
  const countEl = document.querySelector('[data-route-count]');
  function draw() {
    const vis = routes.filter(visible);
    const g = vp.select('.g-rt').selectAll('g.r').data(vis, (r) => r.id).join((en) => {
      const e = en.append('g').attr('class', 'r');
      e.append('path').attr('class', 'v');
      e.append('path').attr('class', 'hit').on('click', (ev, r) => { ev.stopPropagation(); state.sel = r.id; show(routeHTML(r)); draw(); }).append('title');
      return e;
    });
    const yr = state.year === 'all' ? null : Number(state.year);
    g.classed('yr-dim', (r) => yr != null && Number(r.y) !== yr).classed('yr-hit', (r) => yr != null && Number(r.y) === yr);
    g.select('path.v').attr('d', (r) => r.dd).attr('class', (r) => `v rt m-${r.m}${r.decl ? ' decl' : ''}${r.w ? ' world' : ''}${state.sel === r.id ? ' sel' : ''}`);
    g.selectAll('circle.end').data((r) => r.ends.map((e) => ({ e, m: r.m }))).join('circle').attr('cx', (d) => d.e[0]).attr('cy', (d) => d.e[1]).attr('r', 3.2 / k).attr('class', (d) => 'end m-' + d.m);
    g.select('path.hit').attr('d', (r) => r.dd).select('title').text((r) => `${r.o} → ${r.d} · ${D.modes[r.m]}`);

    const inc = incNow();
    const max = d3.max(D.inc.all || inc, (d) => d.kg) || 1, rs = d3.scaleSqrt().domain([0, max]).range([0, 26]);
    vp.select('.g-bub').attr('display', state.inc ? null : 'none').selectAll('circle').data(inc, (d) => d.iso3).join((en) => en.append('circle').attr('class', 'bub')
      .on('click', (ev, d) => { ev.stopPropagation(); show(countryHTML(d.iso3)); }).call((c) => c.append('title')))
      .attr('cx', (d) => P(PAIS[d.iso3].c)[0]).attr('cy', (d) => P(PAIS[d.iso3].c)[1]).attr('r', (d) => Math.max(4, rs(d.kg)) / k)
      .select('title').text((d) => `${PAIS[d.iso3].n}: ${nf(d.kg)} kg`);

    vp.select('.g-pis').attr('display', state.pis ? null : 'none').selectAll('g.px').data(state.year === 'all' ? D.pistas : D.pistas.filter((s) => String(s.y).slice(0, 4) === state.year), (s, i) => s.n + s.z + s.y + i).join((en) => {
      const e = en.append('g').attr('class', 'px').on('click', (ev, s) => { ev.stopPropagation(); show(`<h3>${esc(s.n)} · ${esc(s.z)}</h3><p><b>${s.v == null ? '—' : s.v}</b> ${esc(T.strips)} · ${esc(s.a)}</p><p class="dim">${esc(s.per)} · ${esc(s.y)}${s.narco ? '' : ' · ' + esc(T.noNarco)}</p>`); });
      e.append('path').attr('class', 'xh').attr('d', 'M-5,-5L5,5M5,-5L-5,5');
      e.append('path').attr('class', 'x').attr('d', 'M-5,-5L5,5M5,-5L-5,5');
      e.append('title').text((s) => `${s.n} · ${s.z}: ${s.v == null ? '—' : s.v} ${T.strips}`);
      return e;
    }).classed('faint', (s) => !s.narco).attr('transform', (s) => { const [x, y] = P(s.c); return `translate(${x},${y}) scale(${1 / k})`; });

    const lbls = D.paises.filter((p) => p.iso3 !== 'BES').map((p) => ({ t: p.n, c: LABEL_AT[p.iso3] || p.c, cls: p.iso3 === 'GUY' ? 'guy' : BIG.has(p.iso3) ? 'c' : 'i', min: p.iso3 === 'GUY' ? 1.5 : BIG.has(p.iso3) ? 2.6 : 12 }))
      .concat(T.regions.map(([t, x, y]) => ({ t, c: [x, y], cls: 'r', min: 1, max: 6 })))
      .concat(T.places.map(([t, x, y]) => ({ t, c: [x, y], cls: 'pl', min: 4 })));
    vp.select('.g-lbl').selectAll('text').data(lbls).join('text').attr('class', (l) => 'lb-' + l.cls).attr('text-anchor', 'middle')
      .attr('x', (l) => P(l.c)[0]).attr('y', (l) => P(l.c)[1] - 8 / k)
      .attr('font-size', (l) => (l.cls === 'c' || l.cls === 'guy' ? 12.5 : 10.5) / k).attr('stroke-width', 3 / k)
      .attr('display', (l) => k >= l.min && (!l.max || k < l.max) ? null : 'none').text((l) => l.t);

    const ids = new Set(vis.map((r) => r.id));
    rowsTbl.forEach((tr) => { tr.hidden = !ids.has(tr.dataset.rid); });
    if (countEl) countEl.textContent = `(${vis.length})`;
    const fb = stage.querySelector('.imap-filter'); fb.hidden = !state.rf;
    if (state.rf) fb.querySelector('span').textContent = vis.length ? `${T.showing(vis.length)}: ${[state.rf.m ? D.modes[state.rf.m] : '', D.rfl[state.rf.k]].filter(Boolean).join(' · ')}` : T.noneF;
    const yb = stage.querySelector('.imap-year'); yb.hidden = state.year === 'all'; yb.textContent = state.year === 'all' ? '' : T.yearOf(state.year);
  }

  // ---------- zoom ----------
  const zoom = d3.zoom().scaleExtent([0.9, 60]).filter((ev) => !ev.type.startsWith('touch') && (!ev.ctrlKey || ev.type === 'wheel') && !ev.button).on('zoom', (ev) => { const t = ev.transform, ch = Math.abs(t.k - k) > 1e-3; vp.attr('transform', t); k = t.k; if (ch) draw(); });
  svg.call(zoom).on('dblclick.zoom', null).on('click', () => { if (!panel.hidden) hide(); });
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tr = (ms) => reduce() ? svg : svg.transition().duration(ms);
  function goto(v, animate) {
    const [[x0, y0], [x1, y1]] = VIEWS[v].map(P);
    const s = Math.min(W / (x1 - x0), H / (y0 - y1)) * 0.95;
    const t = d3.zoomIdentity.translate(W / 2, H / 2).scale(s).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    (animate ? tr(750) : svg).call(zoom.transform, t);
    state.view = v; ctl.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  }
  ctl.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => goto(b.dataset.v, true)));
  stage.querySelectorAll('[data-z]').forEach((b) => b.addEventListener('click', () => tr(300).call(zoom.scaleBy, b.dataset.z === 'in' ? 1.6 : 1 / 1.6)));
  svgEl.addEventListener('keydown', (e) => {
    const step = 60, mv = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (mv) { e.preventDefault(); svg.call(zoom.translateBy, mv[0] / k, mv[1] / k); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); tr(300).call(zoom.scaleBy, 1.6); }
    else if (e.key === '-') { e.preventDefault(); tr(300).call(zoom.scaleBy, 1 / 1.6); }
    else if (e.key === 'Escape' && !panel.hidden) hide();
  });
  ctl.querySelectorAll('.imap-chip').forEach((b) => b.addEventListener('click', () => {
    if (state.rf) { state.rf = null; syncURL(); }
    const l = b.dataset.l; state[l] = !state[l]; b.setAttribute('aria-pressed', String(state[l]));
    if (l === 'world' && state.world) goto('world', true);
    draw();
  }));
  // ---------- teléfono: un dedo baja la página, dos dedos mueven y acercan el mapa ----------
  const tip = stage.querySelector('.imap-touch'); let tipT = 0, g0 = null;
  const mid = (ts) => { const r = svgEl.getBoundingClientRect(); return [((ts[0].clientX + ts[1].clientX) / 2) - r.left, ((ts[0].clientY + ts[1].clientY) / 2) - r.top]; };
  const dist = (ts) => Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY) || 1;
  svgEl.addEventListener('touchstart', (e) => {
    if (e.touches.length >= 2) { const t = d3.zoomTransform(svgEl); const m = mid(e.touches); g0 = { t, d: dist(e.touches), p: t.invert(m) }; tip.hidden = true; }
  }, { passive: true });
  svgEl.addEventListener('touchmove', (e) => {
    if (e.touches.length >= 2 && g0) {
      e.preventDefault();
      const m = mid(e.touches), s = Math.max(0.9, Math.min(60, g0.t.k * dist(e.touches) / g0.d));
      svg.call(zoom.transform, d3.zoomIdentity.translate(m[0] - g0.p[0] * s, m[1] - g0.p[1] * s).scale(s));
    } else if (e.touches.length === 1) { tip.hidden = false; clearTimeout(tipT); tipT = setTimeout(() => { tip.hidden = true; }, 1200); }
  }, { passive: false });
  svgEl.addEventListener('touchend', (e) => { if (e.touches.length < 2) g0 = null; });

  // ---------- filtro del contador ----------
  function fitRoutes(rs) {
    const pts = []; rs.forEach((r) => { (r.pts ? r.pts.flat() : [r.a, r.b]).forEach((c) => pts.push(P(c))); });
    if (!pts.length) return;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const s = Math.max(0.9, Math.min(12, 0.85 * Math.min(W / Math.max(x1 - x0, 1), H / Math.max(y1 - y0, 1))));
    tr(750).call(zoom.transform, d3.zoomIdentity.translate(W / 2, H / 2).scale(s).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
    ctl.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  }
  function syncURL() {
    try { const q = new URLSearchParams(location.search); q.delete('rutas'); q.delete('via'); if (state.rf) { q.set('rutas', state.rf.k); if (state.rf.m) q.set('via', state.rf.m); } const qs = q.toString(); history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) { /* sin historial */ }
  }
  function setRF(rf, scroll) {
    state.rf = rf; state.sel = null; panel.hidden = true; syncURL(); draw();
    if (rf) fitRoutes(routes.filter(visible)); else goto(state.view || 'guy', true);
    if (scroll) { const sec = document.getElementById('mapa') || box; sec.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' }); }
  }
  stage.querySelector('.imap-filter button').addEventListener('click', () => setRF(null, false));
  document.querySelectorAll('a[data-rf]').forEach((a) => a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    const rf = parseRF(a.dataset.rf); if (!rf) return;
    e.preventDefault(); setRF(rf, true);
  }));

  // ---------- año ----------
  let playT = 0; const playBtn = ctl.querySelector('.imap-play');
  const setYear = (y) => { state.year = y; ctl.querySelectorAll('[data-y]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.y === y))); draw(); };
  const stopPlay = () => { clearInterval(playT); playT = 0; if (playBtn) { playBtn.setAttribute('aria-pressed', 'false'); playBtn.textContent = '▶ ' + T.play; } };
  ctl.querySelectorAll('[data-y]').forEach((b) => b.addEventListener('click', () => { stopPlay(); setYear(b.dataset.y); }));
  if (playBtn) playBtn.addEventListener('click', () => {
    if (playT) { stopPlay(); return; }
    let i = 0; setYear(YEARS[0]); playBtn.setAttribute('aria-pressed', 'true'); playBtn.textContent = '■ ' + T.stop;
    playT = setInterval(() => { i++; if (i >= YEARS.length) { stopPlay(); return; } setYear(YEARS[i]); }, reduce() ? 3000 : 1800);
  });

  new MutationObserver(draw).observe(document.body, { attributes: true, attributeFilter: ['data-period'] });

  draw();
  goto('guy', false);
  const rf0 = parseRF(location.search); if (rf0) { state.rf = rf0; draw(); fitRoutes(routes.filter(visible)); }
  fetch(D.geo).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((w) => {
    const feats = topojson.feature(w, w.objects.countries).features;
    vp.select('.g-land').selectAll('path').data(feats).join('path').attr('d', path)
      .attr('class', (f) => { const iso = NUM[f.id]; return 'land' + (iso ? ' cov' : '') + (iso === 'GUY' ? ' guy' : ''); })
      .on('click', (ev, f) => { const iso = NUM[f.id]; if (iso && PAIS[iso]) { ev.stopPropagation(); show(countryHTML(iso)); } })
      .append('title').text((f) => { const iso = NUM[f.id]; return iso && PAIS[iso] ? PAIS[iso].n : f.properties.name; });
    stage.querySelector('.imap-load').remove();
  }).catch(() => {
    box.remove(); staticMap.hidden = false; if (legend) legend.hidden = false; if (hint) hint.hidden = false;
    rowsTbl.forEach((r) => { r.hidden = false; });
    const p = h('p', { class: 'note' }, esc(T.fail)); staticMap.before(p);
  });
})();
