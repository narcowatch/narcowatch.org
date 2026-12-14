#!/usr/bin/env python3
"""Migra los datos del sitio actual (data/*.json) al modelo normalizado de la plataforma (db/*.json).

Uso, desde la raíz del repositorio:

  python3 -I scripts/migrate_v2.py

- Es idempotente: se puede correr cada vez que cambian los datos.
- Los identificadores permanentes (NW-PAÍS-AÑO-NNNN) se guardan en db/ids.json y nunca se reasignan.
- No borra registros: todo registro de data/ termina en db/ (como caso, operación o estadística).
- Detecta posibles duplicados y los informa en db/duplicados.json.
"""
import json, os, re, unicodedata, hashlib, datetime, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, DB = os.path.join(ROOT, 'data'), os.path.join(ROOT, 'db')
os.makedirs(DB, exist_ok=True)
TODAY = datetime.date.today().isoformat()


def load(path, default=None):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save(name, obj):
    with open(os.path.join(DB, name + '.json'), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
        f.write('\n')


def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


# ---------------- países ----------------
COUNTRIES = [
    # nombre_es, nombre_en, iso3, slug, región, centroide [lon, lat]
    ('Guyana', 'Guyana', 'GUY', 'guyana', 'Guayanas', [-58.9, 5.2]),
    ('Surinam', 'Suriname', 'SUR', 'suriname', 'Guayanas', [-55.9, 4.1]),
    ('Venezuela', 'Venezuela', 'VEN', 'venezuela', 'Sudamérica', [-66.6, 7.1]),
    ('Colombia', 'Colombia', 'COL', 'colombia', 'Sudamérica', [-74.3, 5.5]),
    ('Brasil', 'Brazil', 'BRA', 'brazil', 'Sudamérica', [-60.7, 2.8]),
    ('Ecuador', 'Ecuador', 'ECU', 'ecuador', 'Sudamérica', [-78.5, -1.5]),
    ('Panamá', 'Panama', 'PAN', 'panama', 'Centroamérica', [-80.1, 8.6]),
    ('Costa Rica', 'Costa Rica', 'CRI', 'costa-rica', 'Centroamérica', [-84.1, 9.9]),
    ('Nicaragua', 'Nicaragua', 'NIC', 'nicaragua', 'Centroamérica', [-85.2, 12.9]),
    ('Honduras', 'Honduras', 'HND', 'honduras', 'Centroamérica', [-86.6, 14.8]),
    ('El Salvador', 'El Salvador', 'SLV', 'el-salvador', 'Centroamérica', [-88.9, 13.7]),
    ('Guatemala', 'Guatemala', 'GTM', 'guatemala', 'Centroamérica', [-90.4, 15.6]),
    ('Belice', 'Belize', 'BLZ', 'belize', 'Centroamérica', [-88.6, 17.2]),
    ('Jamaica', 'Jamaica', 'JAM', 'jamaica', 'Caribe', [-77.3, 18.1]),
    ('Haití', 'Haiti', 'HTI', 'haiti', 'Caribe', [-72.6, 19.0]),
    ('República Dominicana', 'Dominican Republic', 'DOM', 'dominican-republic', 'Caribe', [-70.3, 18.8]),
    ('Bahamas', 'The Bahamas', 'BHS', 'bahamas', 'Caribe', [-77.4, 24.6]),
    ('Trinidad y Tobago', 'Trinidad and Tobago', 'TTO', 'trinidad-and-tobago', 'Caribe', [-61.3, 10.5]),
    ('Antigua y Barbuda', 'Antigua and Barbuda', 'ATG', 'antigua-and-barbuda', 'Caribe', [-61.8, 17.08]),
    ('Barbados', 'Barbados', 'BRB', 'barbados', 'Caribe', [-59.55, 13.17]),
    ('Dominica', 'Dominica', 'DMA', 'dominica', 'Caribe', [-61.36, 15.42]),
    ('Granada', 'Grenada', 'GRD', 'grenada', 'Caribe', [-61.68, 12.12]),
    ('San Cristóbal y Nieves', 'Saint Kitts and Nevis', 'KNA', 'saint-kitts-and-nevis', 'Caribe', [-62.75, 17.3]),
    ('Santa Lucía', 'Saint Lucia', 'LCA', 'saint-lucia', 'Caribe', [-60.97, 13.9]),
    ('San Vicente y las Granadinas', 'Saint Vincent and the Grenadines', 'VCT', 'saint-vincent-and-the-grenadines', 'Caribe', [-61.2, 13.25]),
    ('Cuba', 'Cuba', 'CUB', 'cuba', 'Caribe', [-79.0, 21.8]),
    ('Aruba', 'Aruba', 'ABW', 'aruba', 'Caribe', [-69.97, 12.52]),
    ('Curazao', 'Curaçao', 'CUW', 'curacao', 'Caribe', [-68.95, 12.17]),
    ('Bonaire', 'Bonaire', 'BES', 'bonaire', 'Caribe', [-68.27, 12.18]),
    ('San Martín (Sint Maarten)', 'Sint Maarten', 'SXM', 'sint-maarten', 'Caribe', [-63.05, 18.04]),
    ('Guadalupe', 'Guadeloupe', 'GLP', 'guadeloupe', 'Caribe', [-61.55, 16.25]),
    ('Martinica', 'Martinique', 'MTQ', 'martinique', 'Caribe', [-61.02, 14.64]),
    ('Guayana Francesa', 'French Guiana', 'GUF', 'french-guiana', 'Guayanas', [-53.2, 4.0]),
    ('Puerto Rico', 'Puerto Rico', 'PRI', 'puerto-rico', 'Caribe', [-66.5, 18.22]),
    ('Islas Vírgenes de EE.UU.', 'U.S. Virgin Islands', 'VIR', 'us-virgin-islands', 'Caribe', [-64.8, 18.33]),
    ('Islas Caimán', 'Cayman Islands', 'CYM', 'cayman-islands', 'Caribe', [-81.25, 19.32]),
    ('Islas Turcas y Caicos', 'Turks and Caicos Islands', 'TCA', 'turks-and-caicos', 'Caribe', [-71.8, 21.8]),
    ('Islas Vírgenes Británicas', 'British Virgin Islands', 'VGB', 'british-virgin-islands', 'Caribe', [-64.6, 18.45]),
    ('Anguila', 'Anguilla', 'AIA', 'anguilla', 'Caribe', [-63.05, 18.22]),
    ('Montserrat', 'Montserrat', 'MSR', 'montserrat', 'Caribe', [-62.19, 16.74]),
    ('México', 'Mexico', 'MEX', 'mexico', 'Norteamérica', [-92.5, 16.8]),
    ('EE.UU.', 'United States', 'USA', 'united-states', 'Norteamérica', None),
    ('Países Bajos', 'Netherlands', 'NLD', 'netherlands', 'Europa', None),
    ('Francia', 'France', 'FRA', 'france', 'Europa', None),
    ('Reino Unido', 'United Kingdom', 'GBR', 'united-kingdom', 'Europa', None),
    ('Rusia', 'Russia', 'RUS', 'russia', 'Europa', None),
    ('España', 'Spain', 'ESP', 'spain', 'Europa', None),
    ('Perú', 'Peru', 'PER', 'peru', 'Sudamérica', None),
    ('Bolivia', 'Bolivia', 'BOL', 'bolivia', 'Sudamérica', None),
    ('Argentina', 'Argentina', 'ARG', 'argentina', 'Sudamérica', None),
    ('Chile', 'Chile', 'CHL', 'chile', 'Sudamérica', None),
    ('Paraguay', 'Paraguay', 'PRY', 'paraguay', 'Sudamérica', None),
]
REGION_EN = {'Guayanas': 'The Guianas', 'Sudamérica': 'South America', 'Centroamérica': 'Central America', 'Caribe': 'Caribbean', 'Norteamérica': 'North America', 'Europa': 'Europe'}
BY_NAME = {c[0]: c for c in COUNTRIES}
BY_ISO = {c[2]: c for c in COUNTRIES}
# territorios no independientes y el Estado del que dependen
SOBERANO = {'ABW': 'NLD', 'CUW': 'NLD', 'BES': 'NLD', 'SXM': 'NLD', 'GLP': 'FRA', 'MTQ': 'FRA', 'GUF': 'FRA', 'PRI': 'USA', 'VIR': 'USA',
            'CYM': 'GBR', 'TCA': 'GBR', 'VGB': 'GBR', 'AIA': 'GBR', 'MSR': 'GBR'}


def iso(pais):
    return BY_NAME[pais][2] if pais in BY_NAME else 'OTR'


# ---------------- instituciones ----------------
ORGS = [
    # id, nombre_es, nombre_en, iso3 (None = multinacional o extranjera), tipo, patrones de texto
    ('dea', 'DEA (Administración para el Control de Drogas de EE.UU.)', 'DEA (US Drug Enforcement Administration)', 'USA', 'agencia', [r'\bDEA\b']),
    ('jiatf-sur', 'JIATF-Sur (Fuerza de Tarea Conjunta Interagencial Sur)', 'JIATF-South (Joint Interagency Task Force South)', 'USA', 'militar', [r'JIATF']),
    ('southcom', 'Comando Sur de EE.UU.', 'US Southern Command', 'USA', 'militar', [r'SOUTHCOM', r'Comando Sur', r'Southern Command', r'Southern Spear']),
    ('uscg', 'Guardia Costera de EE.UU.', 'US Coast Guard', 'USA', 'militar', [r'USCG']),
    ('ice', 'ICE / HSI (EE.UU.)', 'ICE / HSI (US)', 'USA', 'agencia', [r'\bICE\b']),
    ('canu', 'CANU (Unidad Antinarcóticos de Aduanas de Guyana)', 'CANU (Guyana Customs Anti-Narcotics Unit)', 'GUY', 'aduana', [r'\bCANU\b']),
    ('gdf', 'Fuerza de Defensa de Guyana', 'Guyana Defence Force', 'GUY', 'militar', [r'GDF', r'Fuerza de Defensa de Guyana']),
    ('fanb', 'FANB (Fuerza Armada Nacional Bolivariana)', 'FANB (Venezuelan Armed Forces)', 'VEN', 'militar', [r'\bFANB\b']),
    ('pf-brasil', 'Policía Federal de Brasil', 'Brazilian Federal Police', 'BRA', 'policía', [r'Polic[ií]a Federal']),
    ('fab', 'Fuerza Aérea Brasileña (FAB)', 'Brazilian Air Force (FAB)', 'BRA', 'militar', [r'\bFAB\b', r'Fuerza Aérea intercepta']),
    ('ff-aa-brasil', 'Fuerzas Armadas de Brasil', 'Brazilian Armed Forces', 'BRA', 'militar', [r'Catrimani']),
    ('senan', 'SENAN (Servicio Nacional Aeronaval de Panamá)', 'SENAN (Panama National Aeronaval Service)', 'PAN', 'policía', [r'SENAN']),
    ('oij', 'OIJ (Organismo de Investigación Judicial de Costa Rica)', 'OIJ (Costa Rica Judicial Investigation Agency)', 'CRI', 'policía', [r'\bOIJ\b']),
    ('fuerza-publica-cr', 'Fuerza Pública de Costa Rica', 'Costa Rica Fuerza Pública (police)', 'CRI', 'policía', [r'Fuerza Pública']),
    ('guardacostas-cr', 'Servicio Nacional de Guardacostas de Costa Rica', 'Costa Rica Coast Guard', 'CRI', 'policía', [r'Guardacostas de Costa Rica']),
    ('mp-cr', 'Ministerio Público de Costa Rica', 'Costa Rica Public Prosecutor\'s Office', 'CRI', 'fiscalía', [r'Ministerio Público de Costa Rica']),
    ('policia-hn', 'Policía Nacional de Honduras', 'Honduran National Police', 'HND', 'policía', [r'La Policía y la FESCCO', r'Autoridades de Honduras']),
    ('fescco', 'FESCCO (Fiscalía contra el Crimen Organizado de Honduras)', 'FESCCO (Honduran Organized Crime Prosecutor\'s Office)', 'HND', 'fiscalía', [r'FESCCO']),
    ('ffaa-hn', 'Fuerzas Armadas de Honduras / FUSINA', 'Honduran Armed Forces / FUSINA', 'HND', 'militar', [r'FUSINA', r'Fuerzas Armadas de Honduras']),
    ('ejercito-gt', 'Ejército y Ministerio de la Defensa de Guatemala', 'Guatemalan Army and Ministry of Defense', 'GTM', 'militar', [r'Ejército de Guatemala', r'Ministerio de la Defensa']),
    ('bdf', 'Fuerza de Defensa de Belice', 'Belize Defence Force', 'BLZ', 'militar', [r'Fuerza de Defensa de Belice']),
    ('policia-bz', 'Policía de Belice', 'Belize Police Department', 'BLZ', 'policía', [r'Policía de Belice']),
    ('jioc-bz', 'Centro Conjunto de Inteligencia de Belice (JIOC)', 'Belize Joint Intelligence Operations Centre (JIOC)', 'BLZ', 'inteligencia', [r'JIOC']),
    ('jdf', 'Fuerza de Defensa de Jamaica (Guardia Costera)', 'Jamaica Defence Force (Coast Guard)', 'JAM', 'militar', [r'Fuerza de Defensa de Jamaica', r'Guardia Costera frente a Treasure']),
    ('jca', 'Agencia de Aduanas de Jamaica', 'Jamaica Customs Agency', 'JAM', 'aduana', [r'KFTL']),
    ('pnh', 'Policía Nacional de Haití (BLTS)', 'Haitian National Police (BLTS)', 'HTI', 'policía', [r'Polic[ií]a Nacional de Hait', r'\bBLTS\b', r'Isla Tortuga']),
    ('dncd', 'DNCD (Dirección Nacional de Control de Drogas, Rep. Dominicana)', 'DNCD (Dominican National Drug Control Directorate)', 'DOM', 'policía', [r'DNCD']),
    ('armada-rd', 'Armada de República Dominicana', 'Dominican Navy', 'DOM', 'militar', [r'Armada de República Dominicana']),
    ('policia-col', 'Policía Nacional de Colombia', 'Colombian National Police', 'COL', 'policía', [r'Policía Nacional de Colombia']),
    ('armada-col', 'Armada de Colombia', 'Colombian Navy', 'COL', 'militar', [r'Armada de Colombia']),
    ('armada-ecu', 'Armada del Ecuador', 'Ecuadorian Navy', 'ECU', 'militar', [r'Armada del Ecuador']),
    ('marina-nl', 'Marina Real de los Países Bajos', 'Royal Netherlands Navy', 'NLD', 'militar', [r'Países Bajos']),
    ('usaf', 'Fuerza Aérea de EE.UU.', 'US Air Force', 'USA', 'militar', [r'571st']),
]
ORG_TYPE_EN = {'agencia': 'agency', 'militar': 'military', 'aduana': 'customs', 'policía': 'police', 'fiscalía': 'prosecutor', 'inteligencia': 'intelligence'}


def find_orgs(*texts):
    t = ' '.join(x for x in texts if x)
    return [o[0] for o in ORGS if any(re.search(p, t) for p in o[5])]


# ---------------- fuentes ----------------
OFICIAL = re.compile(r'(gao\.gov|corteconstitucional|senafront|inteligencia\.mil|suin-juriscol|secretariasenado|dsca\.mil|gov\.ky|ondcp|osac\.gov|laws\.gov\.ag|treaties\.un\.org|ttparliament|fgr\.gob\.sv|cla\.org\.jm|jis\.gov\.jm|mirex\.gob|minpre\.gob|\.go\.cr|bco\.wimp\.bz|agm\.gov\.bz|senat\.fr|assemblee-nationale\.fr|cbvs\.sr|sris\.sr|\.gov(\.|/|$)|\.gob(\.|/|$)|\.mil(\.|/|$)|dea\.gov|ice\.gov|treasury\.gov|southcom|agn\.gt|agenciagov|agenciabrasil|canu\.gov)', re.I)
ANALISIS = re.compile(r'(insightcrime|csis\.org|capacity4dev|ocindex|news\.un\.org|occrp|crisisgroup|coha\.org|unav\.edu|researchgate|transformdrugs|wola\.org|cato\.org|csis\.org|oas\.org|fatf-gafi|cfatf|globalinitiative|unodc|africacenter|bisi\.org|acleddata|justsecurity|cimcon\.armada)', re.I)
sources = {}


def source(url, name):
    if not url:
        return None
    sid = 'S-' + hashlib.sha1(url.encode()).hexdigest()[:10]
    if sid not in sources:
        dom = re.sub(r'^https?://(www\.)?', '', url).split('/')[0]
        typ = 'oficial' if OFICIAL.search(url) else 'analisis' if ANALISIS.search(url) else 'prensa'
        sources[sid] = {'id': sid, 'nombre': name, 'url': url, 'dominio': dom, 'tipo': typ, 'consultado': '2026-11'}
    return sid


SUMMARY = re.compile(r'basado solo|solo vi|based (only )?on (press summaries|the headline|summaries)', re.I)

# ---------------- identificadores permanentes ----------------
ids = load(os.path.join(DB, 'ids.json'), {}) or {}


def perm_id(legacy, prefix, year):
    if legacy in ids:
        return ids[legacy]
    year = year if re.match(r'^\d{4}$', str(year)) else '0000'
    base = f'{prefix}-{year}-'
    n = 1 + max([int(v.rsplit('-', 1)[1]) for v in ids.values() if v.startswith(base)] or [0])
    ids[legacy] = f'{base}{n:04d}'
    return ids[legacy]


# Títulos descriptivos para los registros históricos; los nuevos usan una plantilla.
TITLES = {
    'E01': ('Semisumergible con 2.370 kg interceptado frente a la costa de Guyana', 'Semi-submersible with 2,370 kg intercepted off the coast of Guyana'),
    'E02': ('4.400 kg ocultos junto a una pista ilegal en Matthews Ridge, Guyana', '4,400 kg hidden next to an illegal airstrip at Matthews Ridge, Guyana'),
    'E03': ('Buque salido de Guyana con 182 kg interceptado en Trinidad y Tobago', 'Ship from Guyana with 182 kg intercepted in Trinidad and Tobago'),
    'E04': ('1.045 kg frente a Isla Tortuga, la mayor incautación de Haití en tres décadas', '1,045 kg off Tortuga Island, Haiti\'s largest seizure in three decades'),
    'E05': ('Remolcador con 13.500 kg rumbo a EE.UU. incautado por Panamá', 'Tugboat with 13,500 kg bound for the US seized by Panama'),
    'E06': ('312 kg en un vehículo cerca de la frontera de Costa Rica con Panamá', '312 kg in a vehicle near Costa Rica\'s border with Panama'),
    'E07': ('400 paquetes de droga cerca de la frontera de Panamá con Costa Rica', '400 drug packages near Panama\'s border with Costa Rica'),
    'E09': ('Lancha rápida con 2.500 kg interceptada frente a Treasure Beach, Jamaica', 'Go-fast boat with 2,500 kg intercepted off Treasure Beach, Jamaica'),
    'E10': ('2.000 kg en contenedores del puerto de Kingston rumbo a España y Florida', '2,000 kg in Kingston port containers bound for Spain and Florida'),
    'E11': ('Avioneta con 551 kg interceptada en el norte de Belice', 'Light aircraft with 551 kg intercepted in northern Belize'),
    'E12': ('Más de 2.000 kg en una embarcación frente a Baní, República Dominicana', 'Over 2,000 kg on a vessel off Baní, Dominican Republic'),
    'E13': ('Lancha con 1.708 kg interceptada frente a Pedernales, República Dominicana', 'Boat with 1,708 kg intercepted off Pedernales, Dominican Republic'),
    'E14': ('Operação 14 BIS: red de avionetas entre Roraima y Venezuela', 'Operation 14 BIS: small-plane network between Roraima and Venezuela'),
    'E15': ('Aeronave llegada desde Venezuela interceptada en Roraima', 'Aircraft from Venezuela intercepted in Roraima'),
    'R-c-20261126-orotina': ('410 kg en un carro abandonado tras un choque en Orotina, Costa Rica', '410 kg in a car abandoned after a crash in Orotina, Costa Rica'),
    'R-6kqtw19sd46c9coryj3p': ('600 paquetes en un contenedor rumbo a Londres en Colón, Panamá', '600 packages in a London-bound container in Colón, Panama'),
    'R-grm5lhg3l3foh1oarrk7': ('557 kg ocultos en un camión en Tela, Honduras', '557 kg hidden in a truck in Tela, Honduras'),
    'R-wuffb0ohqww2crkugm19': ('100 kg en un control de carretera en La Cruz, Costa Rica', '100 kg at a road checkpoint in La Cruz, Costa Rica'),
    'R-xnw25u3zjluxfdy4zrg8': ('550 kg en dos operativos marítimos en Costa Rica', '550 kg in two maritime operations in Costa Rica'),
}
MODE_ES = {'Aéreo': 'vía aérea', 'Marítimo': 'vía marítima', 'Fluvial': 'vía fluvial', 'Terrestre': 'vía terrestre'}
MODE_EN = {'Aéreo': 'air route', 'Marítimo': 'maritime route', 'Fluvial': 'river route', 'Terrestre': 'land route'}


def auto_title(e):
    n_es = BY_NAME.get(e['pais'], (e['pais'],))[0]
    n_en = BY_NAME.get(e['pais'], (0, e.get('pais_en') or e['pais']))[1]
    if e.get('kg') is not None:
        kg_es = f"{e['kg']:,.0f}".replace(',', '.')
        kg_en = f"{e['kg']:,.0f}"
        return (f"{kg_es} kg de cocaína por {MODE_ES.get(e['modalidad'], 'vía no precisada')} en {n_es}", f"{kg_en} kg of cocaine via {MODE_EN.get(e['modalidad'], 'unspecified route')} in {n_en}")
    return (f"Incautación por {MODE_ES.get(e['modalidad'], 'vía no precisada')} en {n_es} (peso no publicado)", f"Seizure via {MODE_EN.get(e['modalidad'], 'unspecified route')} in {n_en} (weight not published)")


# Fecha en que cada registro entró al observatorio (los históricos se cargaron al crear el observatorio).
ADDED = {'R-c-20261126-orotina': '2026-11-26', 'R-6kqtw19sd46c9coryj3p': '2026-11-27', 'R-grm5lhg3l3foh1oarrk7': '2026-11-27', 'R-wuffb0ohqww2crkugm19': '2026-11-27', 'R-xnw25u3zjluxfdy4zrg8': '2026-11-27'}
INITIAL_LOAD = '2026-11-25'  # carga inicial del observatorio (no genera boletín diario)
AGGREGATE_CASES = {'E08'}  # totales anuales que estaban mezclados con casos

# Operaciones que describen el mismo hecho que un caso: se enlazan y no se suman dos veces.
SAME_EVENT = {'O08': 'E13', 'O12': 'E09', 'O09': 'E11', 'O13': 'E14', 'O02': 'R-grm5lhg3l3foh1oarrk7'}


# ---------------- correcciones y archivo ----------------
FIELD_LABEL = {'titulo': ('Título', 'Title'), 'fecha_evento': ('Fecha del hecho', 'Event date'), 'pais': ('País', 'Country'), 'modalidad': ('Vía', 'Mode'),
               'cantidad': ('Cantidad', 'Quantity'), 'destino': ('Destino', 'Destination'), 'resumen': ('Resumen', 'Summary'),
               'verificacion': ('Verificación', 'Verification'), 'fuente': ('Fuente agregada', 'Source added'), 'otro': ('Otro', 'Other')}


def apply_corrections(incidents, operations, revisions, verification, statistics=()):
    """Aplica data/correcciones.json en orden de fecha. Devuelve el registro público de correcciones."""
    corr = load(os.path.join(DATA, 'correcciones.json'), []) or []
    by_id = {r['id']: ('inc', r) for r in incidents}
    by_id.update({o['id']: ('op', o) for o in operations})
    by_id.update({s['id']: ('st', s) for s in statistics})
    log = []
    for c in sorted(corr, key=lambda x: (x['fecha'], x['id'])):
        if c['registro'] not in by_id:
            sys.exit(f"ERROR: la corrección {c['id']} apunta a un registro que no existe: {c['registro']}")
        kind, r = by_id[c['registro']]
        antes = None
        if c['accion'] == 'archivar':
            r['estado_editorial'] = 'archivado'
            r['cuenta_en_estadisticas'] = False
            r['archivo_es'], r['archivo_en'] = c['motivo_es'], c['motivo_en']
        else:
            f, v_es, v_en = c['campo'], c['valor_es'], c['valor_en'] or c['valor_es']
            if f == 'titulo':
                key = 'titulo' if kind == 'inc' else 'nombre'
                antes = r[key + '_es']; r[key + '_es'], r[key + '_en'] = v_es, v_en
            elif f == 'resumen':
                key = 'resumen' if kind == 'inc' else 'resultados'
                antes = r[key + '_es']; r[key + '_es'], r[key + '_en'] = v_es, v_en
            elif f == 'fecha_evento':
                key = 'fecha_evento' if kind == 'inc' else 'fecha'  # operaciones y estadísticas usan 'fecha'
                antes = r[key]; r[key] = v_es
            elif f == 'pais' and kind == 'inc':
                antes = r['pais']; r['pais'], r['iso3'] = v_es, iso(v_es); r['region'] = BY_NAME.get(v_es, (0, 0, 0, 0, 'Otra'))[4]
            elif f in ('modalidad', 'destino', 'verificacion'):
                antes = r.get(f); r[f] = v_es
            elif f == 'cantidad':
                antes = r.get('cantidad'); n = float(v_es); r['cantidad'] = int(n) if n.is_integer() else n; r['unidad'] = 'kg'
                r['limitaciones_es'] = [x for x in r.get('limitaciones_es', []) if 'peso' not in x]
                r['limitaciones_en'] = [x for x in r.get('limitaciones_en', []) if 'weight' not in x]
            elif f == 'fuente':
                sid = source(v_es, re.sub(r'^https?://(www\.)?', '', v_es).split('/')[0])
                if sid not in r['fuentes']:
                    r['fuentes'].append(sid)
                if kind == 'inc' and r['verificacion'] == 'fuente_unica':
                    r['verificacion'] = 'varias_fuentes'
            if r.get('estado_editorial') != 'archivado':
                r['estado_editorial'] = 'corregido'
            if f == 'verificacion' or f == 'fuente':
                verification.append({'registro': r['id'], 'estado': r.get('verificacion'), 'fuentes': r['fuentes'], 'fecha': c['fecha'], 'metodo': 'corrección editorial'})
        r['fecha_actualizacion'] = c['fecha']
        lab_es, lab_en = FIELD_LABEL.get(c['campo'], ('', ''))
        if c['accion'] == 'archivar':
            n_es, n_en = f"Registro archivado. Motivo: {c['motivo_es']}", f"Record archived. Reason: {c['motivo_en']}"
        else:
            short = c['campo'] not in ('resumen', 'titulo', 'fuente', 'otro') and antes is not None
            ch_es = f" de «{antes}» a «{c['valor_es']}»" if short else ''
            ch_en = f" from “{antes}” to “{c['valor_en'] or c['valor_es']}”" if short else ''
            n_es = f"Se corrigió el dato «{lab_es.lower()}»{ch_es}. Motivo: {c['motivo_es']}"
            n_en = f"Corrected “{lab_en.lower()}”{ch_en}. Reason: {c['motivo_en']}"
        revisions.append({'registro': r['id'], 'fecha': c['fecha'], 'tipo': 'archivo' if c['accion'] == 'archivar' else 'correccion', 'nota_es': n_es, 'nota_en': n_en, 'correccion': c['id']})
        log.append({'id': c['id'], 'registro': r['id'], 'fecha': c['fecha'], 'accion': c['accion'], 'campo': c['campo'],
                    'campo_es': lab_es, 'campo_en': lab_en, 'antes': antes, 'despues_es': c['valor_es'], 'despues_en': c['valor_en'],
                    'motivo_es': c['motivo_es'], 'motivo_en': c['motivo_en']})
    return log


# ---------------- informes automáticos ----------------
MESES_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
MESES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']


def _kpis(inc, ops):
    c = [r for r in inc if r['cuenta_en_estadisticas']]
    return {'casos': len(c), 'kg': sum(r['cantidad'] or 0 for r in c), 'casos_sin_peso': len([r for r in c if r['cantidad'] is None]),
            'operaciones': len(ops), 'paises': sorted({r['iso3'] for r in c} | {i for o in ops for i in o['iso3']}),
            'por_via': {m: len([r for r in c if r['modalidad'] == m]) for m in ('Aéreo', 'Marítimo', 'Fluvial', 'Terrestre')}}


def _fmt(n, L):
    s = f"{n:,.0f}"
    return s.replace(',', '.') if L == 'es' else s


def auto_reports(incidents, operations):
    live = [r for r in incidents if r['estado_editorial'] != 'archivado']
    lops = [o for o in operations if o['estado_editorial'] != 'archivado']
    meta = load(os.path.join(DATA, 'meta.json'), {}) or {}
    ref = str(meta.get('actualizado') or TODAY)
    out = []
    # boletín diario: días con registros nuevos (excepto la carga inicial)
    days = sorted({r['fecha_publicacion'] for r in live} | {o['fecha_publicacion'] for o in lops})
    for d in days:
        if d == INITIAL_LOAD:
            continue
        inc = [r for r in live if r['fecha_publicacion'] == d]
        ops = [o for o in lops if o['fecha_publicacion'] == d]
        k = _kpis(inc, ops)
        dd = datetime.date.fromisoformat(d)
        f_es, f_en = f"{dd.day} de {MESES_ES[dd.month - 1]} de {dd.year}", f"{MESES_EN[dd.month - 1]} {dd.day}, {dd.year}"
        parts_es, parts_en = [], []
        if inc:
            parts_es.append(f"{len(inc)} caso{'s' if len(inc) != 1 else ''}" + (f" ({_fmt(k['kg'], 'es')} kg de cocaína)" if k['kg'] else ''))
            parts_en.append(f"{len(inc)} case{'s' if len(inc) != 1 else ''}" + (f" ({_fmt(k['kg'], 'en')} kg of cocaine)" if k['kg'] else ''))
        if ops:
            parts_es.append(f"{len(ops)} operaci{'ones' if len(ops) != 1 else 'ón'}"); parts_en.append(f"{len(ops)} operation{'s' if len(ops) != 1 else ''}")
        out.append({'id': f"NW-REP-DIA-{d}", 'tipo': 'diario', 'tema': 'region', 'fecha': d, 'desde': d, 'hasta': d,
                    'titulo_es': f"Boletín diario del {f_es}", 'titulo_en': f"Daily bulletin, {f_en}",
                    'resumen_es': 'Registros incorporados al observatorio este día: ' + ' y '.join(parts_es) + '.',
                    'resumen_en': 'Records added to the observatory on this day: ' + ' and '.join(parts_en) + '.',
                    'kpis': k, 'incidentes': [r['id'] for r in inc], 'operaciones': [o['id'] for o in ops], 'fuentes': [], 'estado_editorial': 'publicado', 'automatico': True})
    # informe mensual: meses del año de referencia con hechos fechados al mes
    yr = ref[:4]
    months = sorted({r['fecha_evento'][:7] for r in live if len(r['fecha_evento']) >= 7 and r['fecha_evento'][:4] == yr} |
                    {o['fecha'][:7] for o in lops if len(o['fecha']) >= 7 and o['fecha'][:4] == yr})
    for m in months:
        y, mo = int(m[:4]), int(m[5:7])
        pm = f"{y - 1}-12" if mo == 1 else f"{y}-{mo - 1:02d}"
        inc = [r for r in live if r['fecha_evento'][:7] == m]
        ops = [o for o in lops if o['fecha'][:7] == m]
        prev = _kpis([r for r in live if r['fecha_evento'][:7] == pm], [o for o in lops if o['fecha'][:7] == pm])
        k = _kpis(inc, ops)
        partial = m == ref[:7]
        last = (datetime.date(y + (mo == 12), mo % 12 + 1, 1) - datetime.timedelta(days=1)).isoformat()
        hasta = ref if partial else last
        n_es, n_en = f"{MESES_ES[mo - 1]} de {y}", f"{MESES_EN[mo - 1]} {y}"
        dif = k['casos'] - prev['casos']
        pn_es, pn_en = MESES_ES[int(pm[5:]) - 1], MESES_EN[int(pm[5:]) - 1]
        cs = lambda n, L: f"{n} caso{'s' if n != 1 else ''}" if L == 'es' else f"{n} case{'s' if n != 1 else ''}"
        cmp_es = f"la misma cantidad de casos que en {pn_es}" if dif == 0 else f"{cs(abs(dif), 'es')} {'más' if dif > 0 else 'menos'} que en {pn_es}"
        cmp_en = f"the same number of cases as in {pn_en}" if dif == 0 else f"{cs(abs(dif), 'en')} {'more' if dif > 0 else 'fewer'} than in {pn_en}"
        kg_es = f" ({_fmt(k['kg'], 'es')} kg de cocaína con peso publicado)" if k['kg'] else (' (sin peso publicado)' if k['casos'] else '')
        kg_en = f" ({_fmt(k['kg'], 'en')} kg of cocaine with published weight)" if k['kg'] else (' (no published weight)' if k['casos'] else '')
        op_es = f"{k['operaciones']} operaci{'ones' if k['operaciones'] != 1 else 'ón'}"
        op_en = f"{k['operaciones']} operation{'s' if k['operaciones'] != 1 else ''}"
        res_es = f"El observatorio documenta {cs(k['casos'], 'es')} con fecha en {n_es}{kg_es} y {op_es}: {cmp_es}." + (' El mes aún no termina.' if partial else '') + ' Son hechos documentados en fuentes abiertas, no el total real del tráfico.'
        res_en = f"The observatory documents {cs(k['casos'], 'en')} dated {n_en}{kg_en} and {op_en}: {cmp_en}." + (' The month is not over yet.' if partial else '') + ' These are events documented in open sources, not the real total of trafficking.'
        out.append({'id': f"NW-REP-MES-{m}", 'tipo': 'mensual', 'tema': 'region', 'fecha': hasta, 'desde': m + '-01', 'hasta': hasta, 'parcial': partial,
                    'titulo_es': f"Informe mensual: {n_es}" + (' (parcial)' if partial else ''), 'titulo_en': f"Monthly report: {n_en}" + (' (partial)' if partial else ''),
                    'resumen_es': res_es, 'resumen_en': res_en,
                    'kpis': k, 'kpis_mes_anterior': prev, 'mes_anterior': pm,
                    'incidentes': [r['id'] for r in inc], 'operaciones': [o['id'] for o in ops], 'fuentes': [], 'estado_editorial': 'publicado', 'automatico': True})
    return out


def weekly_bulletins(incidents, operations):
    """Boletín semanal regional (sale los lunes): cifras de los registros incorporados de lunes a domingo
    de la semana anterior, más el análisis aprobado en el panel (data/boletines.json)."""
    live = [r for r in incidents if r['estado_editorial'] != 'archivado']
    lops = [o for o in operations if o['estado_editorial'] != 'archivado']
    rutas = load(os.path.join(DATA, 'rutas.json'), []) or []
    out = []
    for b in load(os.path.join(DATA, 'boletines.json'), []) or []:
        d = datetime.date.fromisoformat(b['fecha'])
        desde, hasta = (d - datetime.timedelta(days=7)).isoformat(), (d - datetime.timedelta(days=1)).isoformat()
        p_desde, p_hasta = (d - datetime.timedelta(days=14)).isoformat(), (d - datetime.timedelta(days=8)).isoformat()
        week = lambda x, a, z: a <= x <= z and x != INITIAL_LOAD
        inc = [r for r in live if week(r['fecha_publicacion'], desde, hasta)]
        ops = [o for o in lops if week(o['fecha_publicacion'], desde, hasta)]
        prev = _kpis([r for r in live if week(r['fecha_publicacion'], p_desde, p_hasta)], [o for o in lops if week(o['fecha_publicacion'], p_desde, p_hasta)])
        k = _kpis(inc, ops)
        kg_pais = {}
        for r in inc:
            if r['cuenta_en_estadisticas'] and r['cantidad'] is not None:
                kg_pais[r['iso3']] = kg_pais.get(r['iso3'], 0) + r['cantidad']
        for kk in (k, prev):
            kk['paises'] = [i for i in kk['paises'] if i != 'OTR']
        k['kg_por_pais'] = {i: round(v, 2) for i, v in sorted(kg_pais.items(), key=lambda x: -x[1])}
        k['kg_por_via'] = {m: sum(r['cantidad'] or 0 for r in inc if r['cuenta_en_estadisticas'] and r['modalidad'] == m) for m in ('Aéreo', 'Marítimo', 'Fluvial', 'Terrestre')}
        k['kg_por_via'] = {m: round(v, 2) for m, v in k['kg_por_via'].items()}
        rts = [x['id'] for x in rutas if week(str(x.get('alta') or ''), desde, hasta) or week(str(x.get('actualizada') or ''), desde, hasta)]
        iy, iw, _ = datetime.date.fromisoformat(desde).isocalendar()  # semana cubierta (lunes a domingo)
        rep = {'id': f"NW-REP-SEM-{iy}-W{iw:02d}", 'tipo': 'boletin', 'tema': 'region', 'fecha': b['fecha'], 'desde': desde, 'hasta': hasta,
               'titulo_es': b['titulo_es'], 'titulo_en': b['titulo_en'], 'resumen_es': b['resumen_es'], 'resumen_en': b['resumen_en'],
               'kpis': k, 'kpis_semana_anterior': prev, 'incidentes': [r['id'] for r in inc], 'operaciones': [o['id'] for o in ops], 'rutas': rts,
               'alertas': b.get('alertas', []), 'fuentes': [source(f['u'], f['n']) for f in b.get('fuentes', [])], 'estado_editorial': 'publicado'}
        for kk in ('analisis', 'guyana', 'globo', 'conclusiones', 'vigilar'):
            rep[kk + '_es'], rep[kk + '_en'] = b.get(kk + '_es', []), b.get(kk + '_en', [])
        out.append(rep)
    return out


def special_reports():
    out = []
    for r in load(os.path.join(DATA, 'informes_especiales.json'), []) or []:
        nid = perm_id(r['id'], 'NW-REP-ESP', r['fecha'][:4])
        out.append({'id': nid, 'legacy_id': r['id'], 'tipo': 'especial', 'tema': slug(r['pais']) if r.get('pais') else 'region', 'pais': r.get('pais') or None,
                    'fecha': r['fecha'], 'desde': r.get('desde') or None, 'hasta': r.get('hasta') or None,
                    'titulo_es': r['titulo_es'], 'titulo_en': r['titulo_en'], 'resumen_es': r['resumen_es'], 'resumen_en': r['resumen_en'],
                    'hechos_es': r['hechos_es'], 'hechos_en': r['hechos_en'], 'analisis_es': r['analisis_es'], 'analisis_en': r['analisis_en'],
                    'fuentes': [s for s in (source(u, re.sub(r'^https?://(www\.)?', '', u).split('/')[0]) for u in r['fuentes']) if s], 'estado_editorial': 'publicado'})
    return out


# ---------------- perfiles de país (texto con fuentes, data/perfiles.json) ----------------
PERFILES = load(os.path.join(DATA, 'perfiles.json'), {}) or {}


def profile(i3, L):
    p = PERFILES.get(i3)
    if not p:
        return None
    srcs = [s for s in (source(f['u'], f['n']) for f in p.get('fuentes', [])) if s]
    return {**p[L], 'fuentes': srcs, 'revisado': p.get('revisado')}


# ---------------- acuerdos contra el narcotráfico (data/acuerdos.json) ----------------
ACUERDOS = load(os.path.join(DATA, 'acuerdos.json'), []) or []
AG_PARTIES = {i for a in ACUERDOS for i in a.get('partes', [])} | {i for a in ACUERDOS for i in (a.get('ratificaciones') or {})}
AG_STATES = {'vigente', 'vigente_sin_confirmar', 'en_tramite', 'anunciado', 'suspendido', 'terminado'}
AG_TYPES = {'bilateral', 'multilateral', 'programa'}
AG_SUBJECTS = {'interdiccion_maritima', 'extradicion', 'asistencia_judicial', 'informacion', 'cooperacion_policial', 'capacitacion', 'fiscalizacion', 'crimen_organizado'}


def agreements():
    out = []
    for a in ACUERDOS:
        if a['estado'] not in AG_STATES or a['tipo'] not in AG_TYPES or not set(a['materias']) <= AG_SUBJECTS:
            sys.exit(f"ERROR: acuerdo {a['clave']} con estado, tipo o materia no válidos")
        for i in a['partes'] + list((a.get('ratificaciones') or {})):
            if i not in BY_ISO:
                sys.exit(f"ERROR: acuerdo {a['clave']}: país desconocido {i}")
        year = str(a.get('firma') or '0000')[:4]
        nid = perm_id('AC-' + a['clave'], 'NW-AC', year)
        out.append({'id': nid, 'clave': a['clave'], 'tipo': a['tipo'], 'partes': a['partes'], 'materias': a['materias'],
                    'titulo_es': a['titulo_es'], 'titulo_en': a['titulo_en'], 'firma': a.get('firma'), 'vigor': a.get('vigor'),
                    'estado': a['estado'], 'ultimo_registro': a.get('ultimo_registro'), 'ratificaciones': a.get('ratificaciones') or {},
                    'resumen_es': a['resumen_es'], 'resumen_en': a['resumen_en'],
                    'fuentes': [s for s in (source(f['u'], f['n']) for f in a['fuentes']) if s]})
    return sorted(out, key=lambda x: (x['tipo'] != 'multilateral', str(x['firma'] or '9999')))


def main():
    ev = load(os.path.join(DATA, 'eventos.json'), [])
    ops = load(os.path.join(DATA, 'operaciones.json'), [])
    pr = load(os.path.join(DATA, 'pistas_reportes.json'), [])
    inc_stats = load(os.path.join(DATA, 'incautaciones.json'), [])
    pserie = load(os.path.join(DATA, 'pistas_serie.json'), [])
    canu = load(os.path.join(DATA, 'guyana_canu.json'), [])
    informes = load(os.path.join(DATA, 'informes.json'), [])
    prev_inc = {r['legacy_id']: r for r in (load(os.path.join(DB, 'incidents.json'), []) or [])}

    incidents, statistics, verification, revisions = [], [], [], []
    for e in sorted(ev, key=lambda x: (str(x['fecha']), x['id'])):
        if e['id'] in AGGREGATE_CASES:
            statistics.append({'id': 'ST-' + e['id'], 'tipo': 'incautacion_anual_via', 'pais': e['pais'], 'iso3': iso(e['pais']), 'anio': int(str(e['fecha'])[:4]),
                               'modalidad': e['modalidad'], 'sustancia': 'cocaína', 'valor': e['kg'], 'unidad': 'kg',
                               'descripcion_es': e['desc_es'], 'descripcion_en': e['desc_en'], 'fuentes': [source(e['url'], e['fuente'])], 'legacy_id': e['id'],
                               'nota_es': 'Total anual reportado, no un caso individual.', 'nota_en': 'Reported annual total, not an individual case.'})
            continue
        yr = str(e['fecha'])[:4]
        nid = perm_id(e['id'], f"NW-{iso(e['pais'])}", yr)
        srcs = [source(e['url'], e['fuente'])]
        if e.get('destino_url') and e['destino_url'] != e['url']:
            srcs.append(source(e['destino_url'], e.get('destino_fuente') or ''))
        linked_ops = [o for o, c in SAME_EVENT.items() if c == e['id']]
        for o in ops:
            if o['id'] in linked_ops:
                s = source(o['url'], o['fuente'])
                if s not in srcs:
                    srcs.append(s)
        t_es, t_en = TITLES.get(e['id'], auto_title(e))
        summ = bool(SUMMARY.search(e['desc_es'] + ' ' + e['desc_en']))
        nsrc = len([s for s in srcs if s])
        ver = 'basado_en_resumen' if summ else ('varias_fuentes' if nsrc > 1 else 'fuente_unica')
        lim_es, lim_en = [], []
        if e.get('kg') is None:
            lim_es.append('La fuente no publica el peso.'); lim_en.append('The source does not publish the weight.')
        if summ:
            lim_es.append('Basado solo en resúmenes de prensa; no se pudo consultar la nota completa.'); lim_en.append('Based only on press summaries; the full article could not be consulted.')
        if re.search(r'cifra menor|lower figure|otra fuente reporta|another source reports', e['desc_es'] + e['desc_en']):
            lim_es.append('Las fuentes difieren en la cifra; se usa la menor u oficial.'); lim_en.append('Sources differ on the figure; the lower or official one is used.')
        if e.get('destino', 'Sin informar') == 'Sin informar':
            lim_es.append('La fuente no informa el destino de la droga.'); lim_en.append('The source does not report the drug\'s destination.')
        added = e.get('agregado') or ADDED.get(e['id'], INITIAL_LOAD)
        prev = prev_inc.get(e['id'])
        rec = {
            'id': nid, 'legacy_id': e['id'], 'titulo_es': t_es, 'titulo_en': t_en,
            'fecha_evento': str(e['fecha']), 'fecha_publicacion': added, 'fecha_actualizacion': prev['fecha_actualizacion'] if prev else added,
            'pais': e['pais'], 'iso3': iso(e['pais']), 'region': BY_NAME.get(e['pais'], (0, 0, 0, 0, 'Otra'))[4],
            'modalidad': e['modalidad'], 'categoria': 'incautacion', 'sustancia': 'cocaína',
            'cantidad': e.get('kg'), 'unidad': 'kg' if e.get('kg') is not None else None,
            'destino': e.get('destino', 'Sin informar'),
            'resumen_es': e['desc_es'], 'resumen_en': e['desc_en'],
            'instituciones': find_orgs(e['desc_es'], e['fuente']),
            'fuentes': [s for s in srcs if s], 'verificacion': ver, 'estado_editorial': 'publicado',
            'limitaciones_es': lim_es, 'limitaciones_en': lim_en,
            'operaciones_relacionadas': [], 'cuenta_en_estadisticas': True,
        }
        incidents.append(rec)
        verification.append({'registro': nid, 'estado': ver, 'fuentes': rec['fuentes'], 'fecha': added, 'metodo': 'revisión editorial de la fuente enlazada'})
        revisions.append({'registro': nid, 'fecha': added, 'tipo': 'creacion', 'nota_es': 'Registro incorporado al observatorio.', 'nota_en': 'Record added to the observatory.'})
        if e['id'] in ('R-c-20261126-orotina', 'R-grm5lhg3l3foh1oarrk7', 'R-wuffb0ohqww2crkugm19', 'R-xnw25u3zjluxfdy4zrg8', 'R-6kqtw19sd46c9coryj3p'):
            revisions.append({'registro': nid, 'fecha': added, 'tipo': 'correccion', 'nota_es': 'Redacción en tono neutro antes de publicar ("basado solo en resúmenes de prensa").', 'nota_en': 'Wording made neutral before publication ("based only on press summaries").'})
    revisions.append({'registro': '*', 'fecha': '2026-11-29', 'tipo': 'migracion', 'nota_es': 'Migración al modelo normalizado; identificadores permanentes asignados.', 'nota_en': 'Migration to the normalized model; permanent identifiers assigned.'})

    by_legacy = {r['legacy_id']: r for r in incidents}
    operations = []
    for o in sorted(ops, key=lambda x: (str(x['fecha']), x['id'])):
        first = next((p for p in o['paises'] if p not in ('EE.UU.', 'Países Bajos')), o['paises'][0])
        nid = perm_id(o['id'], f"NW-OP-{iso(first)}", str(o['fecha'])[:4])
        linked = by_legacy.get(SAME_EVENT.get(o['id'], ''))
        if linked:
            linked['operaciones_relacionadas'].append(nid)
        operations.append({
            'id': nid, 'legacy_id': o['id'], 'nombre_es': o['nombre_es'], 'nombre_en': o['nombre_en'], 'fecha': str(o['fecha']),
            'fecha_publicacion': o.get('agregado') or ADDED.get(o['id'], INITIAL_LOAD), 'paises': o['paises'], 'iso3': [iso(p) for p in o['paises']],
            'instituciones': sorted(set(find_orgs(' ; '.join(o['agencias_es'])))), 'agencias_es': o['agencias_es'], 'agencias_en': o['agencias_en'],
            'zona_es': o['zona_es'], 'zona_en': o['zona_en'], 'modalidad': o['modalidad'], 'resultados_es': o['res_es'], 'resultados_en': o['res_en'],
            'cantidad': o.get('kg'), 'unidad': 'kg' if o.get('kg') is not None else None, 'sustancia': 'cocaína',
            'fuentes': [source(o['url'], o['fuente'])], 'incidente_relacionado': linked['id'] if linked else None,
            'cuenta_en_estadisticas': not bool(linked), 'estado_editorial': 'publicado',
            'verificacion': 'basado_en_resumen' if SUMMARY.search(o['res_es'] + o['res_en']) else 'fuente_unica',
        })
        revisions.append({'registro': nid, 'fecha': o.get('agregado') or ADDED.get(o['id'], INITIAL_LOAD), 'tipo': 'creacion', 'nota_es': 'Registro incorporado al observatorio.', 'nota_en': 'Record added to the observatory.'})

    for r in pr:
        statistics.append({'id': 'ST-' + r['id'], 'tipo': 'pistas_reporte', 'pais': r['pais'], 'iso3': iso(r['pais']), 'fecha': r['fecha'],
                           'lat': r.get('lat'), 'lon': r.get('lon'), 'valor': r.get('pistas'), 'unidad': 'pistas',
                           'zona_es': r['zona_es'], 'zona_en': r['zona_en'], 'accion_es': r['accion_es'], 'accion_en': r['accion_en'],
                           'periodo_es': r['periodo_es'], 'periodo_en': r['periodo_en'], 'motivo': r['motivo'], 'motivo_en': r['motivo_en'], 'narco': r['narco'],
                           'instituciones': find_orgs(r['agencias_es']), 'agencias_es': r['agencias_es'], 'agencias_en': r['agencias_en'], 'operacion': r.get('operacion', ''),
                           'nota_es': r.get('nota_es', ''), 'nota_en': r.get('nota_en', ''), 'fuentes': [source(r['url'], r['fuente'])], 'legacy_id': r['id']})
    for r in inc_stats:
        statistics.append({'id': f"ST-INC-{iso(r['pais'])}-{r['anio']}", 'tipo': 'incautacion_anual', 'pais': r['pais'], 'iso3': iso(r['pais']), 'anio': r['anio'],
                           'sustancia': 'cocaína', 'valor': r['t'], 'unidad': 't', 'nota_es': r.get('nota', ''), 'fuentes': [source(r['url'], r['fuente'])]})
    for r in pserie:
        statistics.append({'id': f"ST-PIS-{iso(r['pais'])}-{r['anio']}", 'tipo': 'pistas_serie', 'pais': r['pais'], 'iso3': iso(r['pais']), 'anio': r['anio'],
                           'valor': r['pistas'], 'unidad': 'pistas', 'parcial': r['parcial'], 'fuentes': [source('https://insightcrime.org/news/central-ameria-drug-flights-fall/', 'InSight Crime')]})
    for r in canu:
        statistics.append({'id': f"ST-CANU-2026-{r['orden']}", 'tipo': 'balance_institucional', 'pais': 'Guyana', 'iso3': 'GUY', 'periodo_es': r['periodo_es'], 'periodo_en': r['periodo_en'],
                           'valor': r['narcoticos_kg'], 'unidad': 'kg (todas las drogas)', 'cocaina_kg': r.get('cocaina_kg'), 'instituciones': ['canu'], 'fuentes': [source(r['url'], r['fuente'])]})
    # balances oficiales de otras instituciones (data/balances.json): cifras acumuladas, no casos
    for r in load(os.path.join(DATA, 'balances.json'), []) or []:
        statistics.append({'id': 'ST-BAL-' + r['id'], 'tipo': 'balance_institucional', 'pais': r['pais'], 'iso3': iso(r['pais']), 'fecha': r['fecha'],
                           'periodo_es': r['periodo_es'], 'periodo_en': r['periodo_en'], 'valor': r['cocaina_kg'], 'unidad': 'kg (cocaína)', 'cocaina_kg': r['cocaina_kg'],
                           'institucion_es': r['institucion_es'], 'institucion_en': r['institucion_en'], 'detalle_es': r.get('detalle_es', ''), 'detalle_en': r.get('detalle_en', ''),
                           'nota_es': r.get('nota_es', ''), 'nota_en': r.get('nota_en', ''), 'instituciones': find_orgs(r['institucion_es']), 'fuentes': [source(r['url'], r['fuente'])]})

    corrections = apply_corrections(incidents, operations, revisions, verification, statistics)

    reports = []
    for r in informes:
        d = datetime.date.fromisoformat(r['fecha'])
        rid = f"NW-REP-GUY-{d.isocalendar()[0]}-W{d.isocalendar()[1]:02d}"
        reports.append({'id': rid, 'tipo': 'semanal', 'tema': 'guyana', 'fecha': r['fecha'], 'titulo_es': r['titulo_es'], 'titulo_en': r['titulo_en'],
                        'resumen_es': r['resumen_es'], 'resumen_en': r['resumen_en'], 'puntos_es': r['puntos_es'], 'puntos_en': r['puntos_en'],
                        'fuentes': [source(f['u'], f['n']) for f in r['fuentes']], 'estado_editorial': 'publicado'})

    reports += auto_reports(incidents, operations) + special_reports() + weekly_bulletins(incidents, operations)

    # países con estadísticas calculadas
    countries = []
    for (n_es, n_en, i3, sl, reg, cen) in COUNTRIES:
        inc = [r for r in incidents if r['iso3'] == i3]
        opn = [o for o in operations if i3 in o['iso3']]
        st = [s for s in statistics if s['iso3'] == i3]
        if not (inc or opn or st) and i3 not in ('GUY', 'SUR') and i3 not in PERFILES and i3 not in AG_PARTIES:
            continue
        countries.append({'iso3': i3, 'slug': sl, 'nombre_es': n_es, 'nombre_en': n_en, 'region': reg, 'region_en': REGION_EN.get(reg, reg), 'centroide': cen,
                          'perfil_es': profile(i3, 'es'), 'perfil_en': profile(i3, 'en'), 'soberano': SOBERANO.get(i3)})

    # detección de duplicados: mismo país, mismo mes y pesos parecidos (±15 %)
    dups = []
    for i, a in enumerate(incidents):
        for b in incidents[i + 1:]:
            if a['iso3'] == b['iso3'] and a['fecha_evento'][:7] == b['fecha_evento'][:7] and a['cantidad'] and b['cantidad'] and abs(a['cantidad'] - b['cantidad']) <= 0.15 * max(a['cantidad'], b['cantidad']):
                dups.append({'a': a['id'], 'b': b['id'], 'motivo': 'mismo país, mes y peso parecido'})
    for o in operations:
        if o['incidente_relacionado'] is None and o['cantidad']:
            for a in incidents:
                if a['iso3'] in o['iso3'] and a['fecha_evento'][:7] == o['fecha'][:7] and a['cantidad'] and abs(a['cantidad'] - o['cantidad']) <= 0.15 * max(a['cantidad'], o['cantidad']):
                    dups.append({'a': a['id'], 'b': o['id'], 'motivo': 'operación sin enlazar parecida a un caso'})

    orgs = [{'id': o[0], 'nombre_es': o[1], 'nombre_en': o[2], 'iso3': o[3], 'tipo': o[4], 'tipo_en': ORG_TYPE_EN.get(o[4], o[4])} for o in ORGS]
    for name, obj in [('incidents', incidents), ('operations', operations), ('statistics', statistics), ('reports', reports), ('countries', countries),
                      ('organizations', orgs), ('sources', sorted(sources.values(), key=lambda s: s['id'])), ('verification', verification), ('revisions', revisions), ('corrections', corrections), ('agreements', agreements()),
                      ('duplicados', dups), ('ids', ids)]:
        save(name, obj)
    # conjuntos sin cambios de modelo
    for name in ['rutas', 'decisiones', 'precios', 'meta']:
        save(name, load(os.path.join(DATA, name + '.json')))

    # integridad: todo registro de data/ debe estar en db/
    legacy_all = {e['id'] for e in ev} | {o['id'] for o in ops} | {p['id'] for p in pr}
    legacy_db = {r['legacy_id'] for r in incidents} | {o['legacy_id'] for o in operations} | {s.get('legacy_id') for s in statistics}
    missing = legacy_all - legacy_db
    if missing:
        sys.exit('ERROR: registros sin migrar: ' + ', '.join(sorted(missing)))
    print(json.dumps({'correcciones': len(corrections), 'incidentes': len(incidents), 'operaciones': len(operations), 'estadisticas': len(statistics), 'informes': len(reports),
                      'paises': len(countries), 'instituciones': len(orgs), 'fuentes': len(sources), 'posibles_duplicados': len(dups)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
