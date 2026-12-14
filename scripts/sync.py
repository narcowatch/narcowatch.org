#!/usr/bin/env python3
"""Sincroniza lo aprobado en el panel privado con los datos del sitio.

Uso (desde la raíz del repositorio):

  python3 -I scripts/sync.py pending EXPORT_DIR
      Lista, en JSON, los registros aprobados que todavía no están en data/
      y los campos en inglés que hay que traducir para cada uno.

  python3 -I scripts/sync.py merge EXPORT_DIR TRADUCCIONES.json
      Agrega esos registros a data/*.json con sus traducciones, actualiza
      data/meta.json y valida el resultado. No escribe nada si falta algo.

La traducción puede incluir también desc_es, res_es o nota_es para reescribir
el texto en español en tono neutro (por ejemplo, cambiar "Solo vi resúmenes"
por "Basado solo en resúmenes de prensa"), sin cambiar los hechos ni las cifras.

EXPORT_DIR es la carpeta donde ArtifactData guardó las colecciones con
out_dir: EXPORT_DIR/data/registro/{casos,pistas,operaciones,informes_guyana,
correcciones,informes_especiales,rutas,boletines}/<id>.json
Cada archivo contiene solo los campos del documento; el nombre es su id.

Estados editoriales: solo se sincronizan los registros publicados. Los que
están en borrador o en revisión (estado_editorial) se quedan en el panel.
Las rutas (nuevas, o con ruta_existente = R.. para actualizar fuente, año,
estado y descripción de una existente) se guardan en data/rutas.json. Una
actualización complementa la ruta: la descripción nueva se agrega a la
anterior y la fuente anterior se conserva en fuentes_previas.
Las correcciones se guardan en data/correcciones.json y las aplica
scripts/migrate_v2.py; los informes especiales en data/informes_especiales.json.
"""
import json, os, re, sys, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')

PAIS_EN = {
    'Guyana': 'Guyana', 'Brasil': 'Brazil', 'Surinam': 'Suriname', 'Venezuela': 'Venezuela', 'Colombia': 'Colombia',
    'Belice': 'Belize', 'Costa Rica': 'Costa Rica', 'El Salvador': 'El Salvador', 'Guatemala': 'Guatemala',
    'Haití': 'Haiti', 'Honduras': 'Honduras', 'Jamaica': 'Jamaica', 'Nicaragua': 'Nicaragua', 'Panamá': 'Panama',
    'República Dominicana': 'Dominican Republic', 'Trinidad y Tobago': 'Trinidad and Tobago', 'Bahamas': 'The Bahamas', 'San Martín (Sint Maarten)': 'Sint Maarten', 'Islas Vírgenes de EE.UU.': 'U.S. Virgin Islands', 'Islas Vírgenes Británicas': 'British Virgin Islands', 'Anguila': 'Anguilla', 'Montserrat': 'Montserrat', 'Antigua y Barbuda': 'Antigua and Barbuda', 'Barbados': 'Barbados', 'Dominica': 'Dominica', 'Granada': 'Grenada', 'San Cristóbal y Nieves': 'Saint Kitts and Nevis', 'Santa Lucía': 'Saint Lucia', 'San Vicente y las Granadinas': 'Saint Vincent and the Grenadines', 'Aruba': 'Aruba', 'Curazao': 'Curaçao', 'Bonaire': 'Bonaire', 'Guadalupe': 'Guadeloupe', 'Martinica': 'Martinique', 'Guayana Francesa': 'French Guiana', 'Islas Caimán': 'Cayman Islands', 'Islas Turcas y Caicos': 'Turks and Caicos Islands', 'Otro': 'Other',
    'EE.UU.': 'United States', 'Países Bajos': 'Netherlands', 'Ecuador': 'Ecuador', 'México': 'Mexico',
    'Francia': 'France', 'Reino Unido': 'United Kingdom', 'Cuba': 'Cuba', 'Puerto Rico': 'Puerto Rico',
}
MOTIVO_EN = {'Narcotráfico': 'Drug trafficking', 'Minería ilegal': 'Illegal mining',
             'Narcotráfico y minería ilegal': 'Drug trafficking and illegal mining'}
MODOS = {'Aéreo', 'Marítimo', 'Fluvial', 'Terrestre', 'Sin precisar'}
ESTADOS_RUTA = {'Activa': 'Active', 'En aumento': 'Rising', 'En declive': 'Declining', 'Indicios': 'Signs', 'Documentada': 'Documented'}
DESTINOS = {'EE.UU.', 'Europa', 'Asia y Oceanía', 'África', 'EE.UU. y Europa', 'Sin informar'}

# Campos en inglés que debe aportar la traducción, por tipo.
NEEDS = {
    'caso': ['desc_en'],
    'pista': ['zona_en', 'accion_en', 'periodo_en', 'agencias_en', 'nota_en'],
    'operacion': ['nombre_en', 'zona_en', 'res_en', 'agencias_en'],
    'informe': ['titulo_en', 'resumen_en', 'puntos_en'],
    'correccion': ['motivo_en'],
    'especial': ['titulo_en', 'resumen_en', 'hechos_en'],
    'ruta': ['o_en', 'd_en', 'desc_en'],
    'ruta_act': ['desc_en'],
    'boletin': ['titulo_en', 'resumen_en', 'analisis_en', 'guyana_en', 'globo_en', 'alertas_en', 'conclusiones_en', 'vigilar_en'],
}
# Boletín semanal: campos del panel que son listas (una línea por elemento) y su nombre en la traducción.
BOL_LISTAS = [('analisis', 'analisis_en'), ('guyana', 'guyana_en'), ('efecto_globo', 'globo_en'), ('alertas', 'alertas_en'),
              ('conclusiones', 'conclusiones_en'), ('vigilar', 'vigilar_en')]
NIVELES = {'baja', 'media', 'alta'}


def alerta(line):
    """Una alerta del panel: "nivel|texto" (nivel baja, media o alta); sin nivel válido queda en "media"."""
    n, _, t = line.partition('|')
    return (n.strip().lower(), t.strip()) if t and n.strip().lower() in NIVELES else ('media', line.strip())


def fuentes_txt(txt):
    out = []
    for line in str(txt or '').split('\n'):
        if '|' in line:
            n, u = line.split('|', 1)
            if safe_url(u.strip()):
                out.append({'n': n.strip(), 'u': u.strip()})
    return out
NO_PUBLICADO = {'borrador', 'en_revision', 'archivado'}
CAMPOS_TEXTO = {'titulo', 'resumen'}  # correcciones cuyo valor también se traduce
CAMPOS = {'titulo', 'fecha_evento', 'pais', 'modalidad', 'cantidad', 'destino', 'resumen', 'verificacion', 'fuente', 'otro'}
VERIF = {'varias_fuentes', 'fuente_unica', 'basado_en_resumen'}



def anio(v):
    """Año de la fuente como número (el panel lo guarda como texto)."""
    v = str(v or '').strip()[:4]
    return int(v) if v.isdigit() else None

def lines(s):
    return [x.strip() for x in str(s or '').split('\n') if x.strip()]


def load(name):
    with open(os.path.join(DATA, name + '.json'), encoding='utf-8') as f:
        return json.load(f)


def save(name, obj):
    path = os.path.join(DATA, name + '.json')
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
        f.write('\n')
    os.replace(tmp, path)


def read_export(export_dir, coll, all_states=False):
    d = os.path.join(export_dir, 'data', 'registro', coll)
    out = []
    if not os.path.isdir(d):
        return out
    for fn in sorted(os.listdir(d)):
        if fn.endswith('.json'):
            with open(os.path.join(d, fn), encoding='utf-8') as f:
                doc = json.load(f)
            if isinstance(doc, dict) and 'data' in doc and isinstance(doc['data'], dict) and len(doc) <= 6:
                doc = doc['data']
            if not all_states and isinstance(doc, dict) and doc.get('estado_editorial') in NO_PUBLICADO:
                continue
            out.append((fn[:-5], doc))
    return out


def num(v):
    if v is None or v == '':
        return None
    try:
        f = float(v)
        return int(f) if f.is_integer() else f
    except (TypeError, ValueError):
        return None


def safe_url(u):
    return u if isinstance(u, str) and re.match(r'^https?://', u) else ''


def split(s):
    if isinstance(s, list):
        return [str(x).strip() for x in s if str(x).strip()]
    return [x.strip() for x in str(s or '').split(';') if x.strip()]


def pending(export_dir):
    have_ev = {e['id'] for e in load('eventos')}
    have_pi = {e['id'] for e in load('pistas_reportes')}
    have_op = {e['id'] for e in load('operaciones')}
    have_in = {e['fecha'] for e in load('informes')}
    items = []
    for doc_id, d in read_export(export_dir, 'casos'):
        rid = 'R-' + doc_id
        if rid not in have_ev:
            items.append({'id': rid, 'tipo': 'caso', 'es': {'descripcion': d.get('descripcion', '')}, 'necesita': NEEDS['caso']})
    for doc_id, d in read_export(export_dir, 'pistas'):
        rid = 'R-' + doc_id
        if rid not in have_pi:
            items.append({'id': rid, 'tipo': 'pista', 'es': {k: d.get(k, '') for k in ('zona', 'accion', 'periodo', 'agencias', 'nota')}, 'necesita': NEEDS['pista']})
    for doc_id, d in read_export(export_dir, 'operaciones'):
        rid = 'R-' + doc_id
        if rid not in have_op:
            items.append({'id': rid, 'tipo': 'operacion', 'es': {'nombre': d.get('nombre', ''), 'zona': d.get('zona', ''), 'resultados': d.get('resultados', ''), 'agencias': split(d.get('agencias'))},
                          'necesita': NEEDS['operacion'], 'nota': 'agencias_en debe ser una lista con el mismo número de elementos que agencias'})
    for doc_id, d in read_export(export_dir, 'informes_guyana'):
        fecha = str(d.get('fecha') or doc_id)
        if fecha not in have_in:
            items.append({'id': fecha, 'tipo': 'informe', 'es': {'titulo': d.get('titulo', ''), 'resumen': d.get('resumen', ''), 'puntos': [p.strip() for p in str(d.get('puntos', '')).split('\n') if p.strip()]},
                          'necesita': NEEDS['informe'], 'nota': 'puntos_en debe ser una lista con el mismo número de elementos que puntos'})
    have_bo = {b['fecha'] for b in load_opt('boletines')}
    for doc_id, d in read_export(export_dir, 'boletines'):
        fecha = str(d.get('fecha') or doc_id)
        if fecha not in have_bo:
            es = {'titulo': d.get('titulo', ''), 'resumen': d.get('resumen', '')}
            for k, _ in BOL_LISTAS:
                es[k] = [alerta(x)[1] for x in lines(d.get(k))] if k == 'alertas' else lines(d.get(k))
            items.append({'id': 'B-' + fecha, 'tipo': 'boletin', 'es': es, 'necesita': NEEDS['boletin'],
                          'nota': 'cada campo *_en es una lista con el mismo número de elementos que su original (analisis, guyana, efecto_globo → globo_en, alertas: solo el texto, conclusiones, vigilar)'})
    rutas = load('rutas'); done = {x.get('panel_id') for x in rutas} | {u for x in rutas for u in x.get('panel_act', [])}
    for doc_id, d in read_export(export_dir, 'rutas'):
        if doc_id in done:
            continue
        act = str(d.get('ruta_existente') or '').strip()
        es = {'descripcion': d.get('descripcion', '')} if act else {'origen': d.get('origen', ''), 'destino': d.get('destino', ''), 'descripcion': d.get('descripcion', '')}
        items.append({'id': 'RT-' + doc_id, 'tipo': 'ruta_act' if act else 'ruta', 'es': es, 'necesita': NEEDS['ruta_act' if act else 'ruta']})
    have_co = {c['id'] for c in load_opt('correcciones')}
    for doc_id, d in read_export(export_dir, 'correcciones'):
        cid = 'C-' + doc_id
        if cid not in have_co:
            need = NEEDS['correccion'] + (['valor_en'] if d.get('campo') in CAMPOS_TEXTO else [])
            items.append({'id': cid, 'tipo': 'correccion', 'es': {k: d.get(k, '') for k in ('registro', 'accion', 'campo', 'valor', 'motivo')}, 'necesita': need})
    have_es = {r['id'] for r in load_opt('informes_especiales')}
    for doc_id, d in read_export(export_dir, 'informes_especiales'):
        if d.get('estado_editorial') != 'publicado':
            continue
        eid = 'X-' + doc_id
        if eid not in have_es:
            items.append({'id': eid, 'tipo': 'especial', 'es': {'titulo': d.get('titulo', ''), 'resumen': d.get('resumen', ''), 'hechos': lines(d.get('hechos')), 'analisis': lines(d.get('analisis'))},
                          'necesita': NEEDS['especial'] + (['analisis_en'] if lines(d.get('analisis')) else []),
                          'nota': 'hechos_en y analisis_en deben ser listas con el mismo número de elementos que hechos y analisis'})
    print(json.dumps(items, ensure_ascii=False, indent=1))


def load_opt(name):
    path = os.path.join(DATA, name + '.json')
    return load(name) if os.path.exists(path) else []


def fail(msg):
    print('ERROR: ' + msg, file=sys.stderr)
    sys.exit(1)


def merge(export_dir, tr_path):
    with open(tr_path, encoding='utf-8') as f:
        tr = json.load(f)
    ev, pi, op, inf = load('eventos'), load('pistas_reportes'), load('operaciones'), load('informes')
    have_ev, have_pi, have_op, have_in = {e['id'] for e in ev}, {e['id'] for e in pi}, {e['id'] for e in op}, {e['fecha'] for e in inf}
    added = {'casos': 0, 'pistas': 0, 'operaciones': 0, 'informes': 0}

    def need(rid, tipo):
        t = tr.get(rid)
        if not isinstance(t, dict):
            fail(f'falta la traducción de {rid}')
        for k in NEEDS[tipo]:
            if k not in t or t[k] in (None, '') and k != 'nota_en':
                fail(f'falta {k} en la traducción de {rid}')
        return t

    for doc_id, d in read_export(export_dir, 'casos'):
        rid = 'R-' + doc_id
        if rid in have_ev:
            continue
        t = need(rid, 'caso')
        pais = str(d.get('pais', 'Otro'))
        modo = d.get('modalidad')
        if modo not in MODOS - {'Sin precisar'}:
            fail(f'{rid}: modalidad no válida {modo!r}')
        destino = d.get('destino') if d.get('destino') in DESTINOS else 'Sin informar'
        ev.append({'id': rid, 'fecha': str(d.get('fecha', '')), 'pais': pais, 'pais_en': PAIS_EN.get(pais, pais), 'modalidad': modo, 'destino': destino,
                   'kg': num(d.get('kg')), 'desc_es': str(t.get('desc_es') or d.get('descripcion', '')), 'desc_en': str(t['desc_en']),
                   'fuente': str(d.get('fuente', '')), 'url': safe_url(d.get('url')), 'agregado': datetime.date.today().isoformat()})
        added['casos'] += 1

    for doc_id, d in read_export(export_dir, 'pistas'):
        rid = 'R-' + doc_id
        if rid in have_pi:
            continue
        t = need(rid, 'pista')
        pais = str(d.get('pais', 'Otro'))
        motivo = str(d.get('motivo') or 'Narcotráfico')
        pi.append({'id': rid, 'fecha': str(d.get('fecha', '')), 'pais': pais, 'pais_en': PAIS_EN.get(pais, pais),
                   'lat': num(d.get('lat')), 'lon': num(d.get('lon')), 'pistas': num(d.get('pistas')),
                   'zona_es': str(d.get('zona', '')), 'zona_en': str(t['zona_en']),
                   'accion_es': str(d.get('accion', '')), 'accion_en': str(t['accion_en']),
                   'periodo_es': str(d.get('periodo', '')), 'periodo_en': str(t['periodo_en']),
                   'motivo': motivo, 'motivo_en': MOTIVO_EN.get(motivo, motivo), 'narco': motivo.startswith('Narcotr'),
                   'agencias_es': str(d.get('agencias', '')), 'agencias_en': str(t['agencias_en']),
                   'operacion': str(d.get('operacion') or ''), 'nota_es': str(t.get('nota_es') or d.get('nota') or ''), 'nota_en': str(t.get('nota_en') or ''),
                   'fuente': str(d.get('fuente', '')), 'url': safe_url(d.get('url'))})
        added['pistas'] += 1

    orden = max([o.get('orden', 0) for o in op] + [1000])
    for doc_id, d in read_export(export_dir, 'operaciones'):
        rid = 'R-' + doc_id
        if rid in have_op:
            continue
        t = need(rid, 'operacion')
        ag_es = split(d.get('agencias'))
        ag_en = split(t['agencias_en'])
        if len(ag_en) != len(ag_es):
            fail(f'{rid}: agencias_en tiene {len(ag_en)} elementos y agencias {len(ag_es)}')
        modo = d.get('modalidad') if d.get('modalidad') in MODOS else 'Sin precisar'
        orden += 1
        op.append({'id': rid, 'fecha': str(d.get('fecha', '')), 'orden': orden, 'nombre_es': str(d.get('nombre', '')), 'nombre_en': str(t['nombre_en']),
                   'paises': split(d.get('paises')), 'agencias_es': ag_es, 'agencias_en': ag_en,
                   'zona_es': str(d.get('zona', '')), 'zona_en': str(t['zona_en']), 'modalidad': modo,
                   'res_es': str(t.get('res_es') or d.get('resultados', '')), 'res_en': str(t['res_en']), 'kg': num(d.get('kg')),
                   'fuente': str(d.get('fuente', '')), 'url': safe_url(d.get('url')), 'agregado': datetime.date.today().isoformat()})
        added['operaciones'] += 1

    for doc_id, d in read_export(export_dir, 'informes_guyana'):
        fecha = str(d.get('fecha') or doc_id)
        if fecha in have_in:
            continue
        t = need(fecha, 'informe')
        puntos_es = [p.strip() for p in str(d.get('puntos', '')).split('\n') if p.strip()]
        puntos_en = [str(p).strip() for p in t['puntos_en'] if str(p).strip()]
        if len(puntos_en) != len(puntos_es):
            fail(f'informe {fecha}: puntos_en tiene {len(puntos_en)} elementos y puntos {len(puntos_es)}')
        fuentes = []
        for line in str(d.get('fuentes', '')).split('\n'):
            if '|' in line:
                n, u = line.split('|', 1)
                if safe_url(u.strip()):
                    fuentes.append({'n': n.strip(), 'u': u.strip()})
        inf.append({'fecha': fecha, 'titulo_es': str(d.get('titulo', '')), 'titulo_en': str(t['titulo_en']),
                    'resumen_es': str(d.get('resumen', '')), 'resumen_en': str(t['resumen_en']),
                    'puntos_es': puntos_es, 'puntos_en': puntos_en, 'fuentes': fuentes})
        added['informes'] += 1

    rutas = load('rutas'); by_rid = {x['id']: x for x in rutas}
    done = {x.get('panel_id') for x in rutas} | {u for x in rutas for u in x.get('panel_act', [])}
    added['rutas'] = 0
    for doc_id, d in read_export(export_dir, 'rutas'):
        if doc_id in done:
            continue
        key = 'RT-' + doc_id
        act = str(d.get('ruta_existente') or '').strip()
        modo = d.get('modalidad')
        estado = str(d.get('estado') or 'Documentada')
        if estado not in ESTADOS_RUTA:
            fail(f'{key}: estado no válido {estado!r}')
        url = safe_url(d.get('url'))
        if not url:
            fail(f'{key}: sin url https://')
        if act:
            if act not in by_rid:
                fail(f'{key}: la ruta {act} no existe')
            t = need(key, 'ruta_act'); r = by_rid[act]
            # Una actualización complementa la ruta: la fuente anterior pasa a fuentes_previas
            # y la descripción nueva se agrega a la anterior (no se borra contenido publicado).
            if r.get('url') and r['url'] != url and all(p.get('url') != r['url'] for p in r.get('fuentes_previas', [])):
                r.setdefault('fuentes_previas', []).insert(0, {'fuente': r.get('fuente', ''), 'url': r['url'], 'anio_fuente': r.get('anio_fuente')})
            r.update({'fuente': str(d.get('fuente', '')), 'url': url, 'anio_fuente': anio(d.get('anio_fuente')),
                      'estado': {'es': estado, 'en': ESTADOS_RUTA[estado]}, 'declive': estado == 'En declive'})
            if d.get('descripcion'):
                for k, nuevo in (('desc_es', str(t.get('desc_es') or d['descripcion'])), ('desc_en', str(t['desc_en']))):
                    viejo = str(r.get(k) or '').strip()
                    r[k] = nuevo if not viejo or nuevo in viejo else viejo.rstrip(' .') + '. ' + nuevo
            r.setdefault('panel_act', []).append(doc_id); r['actualizada'] = datetime.date.today().isoformat()
        else:
            if modo not in MODOS - {'Sin precisar'}:
                fail(f'{key}: modalidad no válida {modo!r}')
            t = need(key, 'ruta')
            coords = [num(d.get(k)) for k in ('o_lat', 'o_lon', 'd_lat', 'd_lon')]
            if any(c is None for c in coords):
                fail(f'{key}: faltan coordenadas')
            n = max(int(x['id'][1:]) for x in rutas if re.match(r'^R\d+$', x['id'])) + 1
            rutas.append({'id': f'R{n:02d}', 'o_es': str(d.get('origen', '')), 'o_en': str(t['o_en']), 'd_es': str(d.get('destino', '')), 'd_en': str(t['d_en']),
                          'o_lat': coords[0], 'o_lon': coords[1], 'd_lat': coords[2], 'd_lon': coords[3], 'modalidad': modo, 'paises': split(d.get('paises')),
                          'estado': {'es': estado, 'en': ESTADOS_RUTA[estado]}, 'desc_es': str(t.get('desc_es') or d.get('descripcion', '')), 'desc_en': str(t['desc_en']),
                          'declive': estado == 'En declive', 'fuente': str(d.get('fuente', '')), 'url': url, 'anio_fuente': anio(d.get('anio_fuente')),
                          'ambito': 'mundial' if d.get('ambito') == 'mundial' else 'regional', 'alta': datetime.date.today().isoformat(), 'panel_id': doc_id})
            by_rid[rutas[-1]['id']] = rutas[-1]
        added['rutas'] += 1

    co, esp = load_opt('correcciones'), load_opt('informes_especiales')
    have_co, have_es = {c['id'] for c in co}, {r['id'] for r in esp}
    added['correcciones'] = added['especiales'] = 0
    for doc_id, d in read_export(export_dir, 'correcciones'):
        cid = 'C-' + doc_id
        if cid in have_co:
            continue
        reg = str(d.get('registro', '')).strip().upper()
        acc = d.get('accion')
        campo = d.get('campo') or ''
        if not re.match(r'^NW-[A-Z]{2,4}-\d{4}-\d{4}$', reg):
            fail(f'{cid}: identificador no válido {reg!r}')
        if acc not in ('corregir', 'archivar') or (acc == 'corregir' and campo not in CAMPOS):
            fail(f'{cid}: acción o campo no válidos')
        valor = str(d.get('valor') or '').strip()
        if acc == 'corregir':
            if campo != 'otro' and not valor:
                fail(f'{cid}: falta el valor correcto')
            if campo == 'modalidad' and valor not in MODOS - {'Sin precisar'}:
                fail(f'{cid}: modalidad no válida {valor!r}')
            if campo == 'destino' and valor not in DESTINOS:
                fail(f'{cid}: destino no válido {valor!r}')
            if campo == 'cantidad' and num(valor) is None:
                fail(f'{cid}: cantidad no numérica {valor!r}')
            if campo == 'verificacion' and valor not in VERIF:
                fail(f'{cid}: verificación no válida {valor!r}')
            if campo == 'fecha_evento' and not re.match(r'^\d{4}(-\d{2}(-\d{2})?)?$', valor):
                fail(f'{cid}: fecha no válida {valor!r}')
            if campo == 'fuente' and not re.match(r'^https://', valor):
                fail(f'{cid}: la fuente debe ser un enlace https://')
            if campo == 'pais' and valor not in PAIS_EN:
                fail(f'{cid}: país no reconocido {valor!r}')
        t = tr.get(cid)
        if not isinstance(t, dict) or not t.get('motivo_en') or (campo in CAMPOS_TEXTO and acc == 'corregir' and not t.get('valor_en')):
            fail(f'falta la traducción de {cid} (motivo_en' + (', valor_en' if campo in CAMPOS_TEXTO else '') + ')')
        co.append({'id': cid, 'registro': reg, 'accion': acc, 'campo': campo if acc == 'corregir' else '',
                   'valor_es': valor if acc == 'corregir' else '', 'valor_en': str(t.get('valor_en') or (valor if acc == 'corregir' else '')),
                   'motivo_es': str(d.get('motivo', '')).strip(), 'motivo_en': str(t['motivo_en']),
                   'fecha': str(d.get('registrado') or datetime.date.today().isoformat())[:10]})
        added['correcciones'] += 1
    for doc_id, d in read_export(export_dir, 'informes_especiales'):
        if d.get('estado_editorial') != 'publicado':
            continue
        eid = 'X-' + doc_id
        if eid in have_es:
            continue
        t = need(eid, 'especial')
        hechos, analisis = lines(d.get('hechos')), lines(d.get('analisis'))
        h_en, a_en = [str(x).strip() for x in t['hechos_en'] if str(x).strip()], [str(x).strip() for x in (t.get('analisis_en') or []) if str(x).strip()]
        if len(h_en) != len(hechos) or len(a_en) != len(analisis):
            fail(f'{eid}: hechos_en/analisis_en no tienen el mismo número de párrafos')
        fuentes = [u for u in lines(d.get('fuentes')) if re.match(r'^https://', u)]
        if not fuentes:
            fail(f'{eid}: sin fuentes https://')
        esp.append({'id': eid, 'fecha': str(d.get('publicado') or d.get('registrado') or datetime.date.today().isoformat())[:10],
                    'desde': str(d.get('desde') or ''), 'hasta': str(d.get('hasta') or ''), 'pais': str(d.get('pais') or ''),
                    'titulo_es': str(d.get('titulo', '')), 'titulo_en': str(t['titulo_en']),
                    'resumen_es': str(d.get('resumen', '')), 'resumen_en': str(t['resumen_en']),
                    'hechos_es': hechos, 'hechos_en': h_en, 'analisis_es': analisis, 'analisis_en': a_en, 'fuentes': fuentes})
        added['especiales'] += 1

    bol = load_opt('boletines'); have_bo = {b['fecha'] for b in bol}
    added['boletines'] = 0
    for doc_id, d in read_export(export_dir, 'boletines'):
        fecha = str(d.get('fecha') or doc_id)
        if fecha in have_bo:
            continue
        if not re.match(r'^\d{4}-\d{2}-\d{2}$', fecha):
            fail(f'boletín {doc_id}: fecha no válida {fecha!r}')
        t = need('B-' + fecha, 'boletin')
        row = {'fecha': fecha, 'titulo_es': str(d.get('titulo', '')), 'titulo_en': str(t['titulo_en']),
               'resumen_es': str(d.get('resumen', '')), 'resumen_en': str(t['resumen_en'])}
        for k, k_en in BOL_LISTAS:
            es_l = lines(d.get(k)); en_l = [str(x).strip() for x in (t.get(k_en) or []) if str(x).strip()]
            if len(es_l) != len(en_l):
                fail(f'boletín {fecha}: {k_en} tiene {len(en_l)} elementos y {k} {len(es_l)}')
            if k == 'alertas':
                row['alertas'] = [{'nivel': alerta(a)[0], 'texto_es': alerta(a)[1], 'texto_en': b} for a, b in zip(es_l, en_l)]
            else:
                kk = 'globo' if k == 'efecto_globo' else k
                row[kk + '_es'], row[kk + '_en'] = es_l, en_l
        row['fuentes'] = fuentes_txt(d.get('fuentes'))
        if not row['titulo_es'] or not row['analisis_es']:
            fail(f'boletín {fecha}: falta título o análisis')
        bol.append(row); added['boletines'] += 1

    if not any(added.values()):
        print(json.dumps({'agregados': added, 'cambios': False}))
        return
    save('eventos', ev); save('pistas_reportes', pi); save('operaciones', op); save('informes', inf)
    save('correcciones', co); save('informes_especiales', esp); save('rutas', rutas)
    if added['boletines']:
        save('boletines', sorted(bol, key=lambda b: b['fecha']))
    save('meta', {'actualizado': datetime.date.today().isoformat()})
    validate()
    print(json.dumps({'agregados': added, 'cambios': True}))


def validate():
    for name, req in [('eventos', ['id', 'fecha', 'pais', 'modalidad', 'desc_es', 'desc_en', 'url']),
                      ('pistas_reportes', ['id', 'fecha', 'pais', 'zona_es', 'zona_en', 'motivo', 'url']),
                      ('operaciones', ['id', 'fecha', 'nombre_es', 'nombre_en', 'paises', 'agencias_es', 'agencias_en', 'res_es', 'res_en', 'url']),
                      ('informes', ['fecha', 'titulo_es', 'titulo_en', 'puntos_es', 'puntos_en', 'fuentes'])]:
        rows = load(name)
        ids = [r.get('id', r.get('fecha')) for r in rows]
        if len(ids) != len(set(ids)):
            fail(f'{name}: ids repetidos')
        for r in rows:
            for k in req:
                if k not in r:
                    fail(f'{name}: falta {k} en {r.get("id", r.get("fecha"))}')
    print('validación ok', file=sys.stderr)


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == 'pending':
        pending(sys.argv[2])
    elif len(sys.argv) >= 4 and sys.argv[1] == 'merge':
        merge(sys.argv[2], sys.argv[3])
    elif len(sys.argv) >= 2 and sys.argv[1] == 'validate':
        validate()
    else:
        print(__doc__)
        sys.exit(2)
