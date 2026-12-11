#!/usr/bin/env python3
"""Traducción de los registros (casos, operaciones, rutas, informes, acuerdos, perfiles…) a pt, nl y fr.

La memoria de traducción vive en data/traducciones/{pt,nl,fr}.json: {texto español: traducción}.
El texto de referencia es el español; el inglés se da como apoyo. Si un texto español cambia,
su traducción deja de coincidir y la web muestra el inglés hasta que se retraduzca.

  python3 -I scripts/i18n_records.py pending [--max-chars N] [--out FILE]
      Lista los textos sin traducir: [{"id", "es", "en", "falta": [...]}].
  python3 -I scripts/i18n_records.py merge FILE
      FILE = {"id": {"pt": "...", "nl": "...", "fr": "..."}}. Añade las traducciones a la memoria.
  python3 -I scripts/i18n_records.py stats
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / 'db'
OUT = ROOT / 'data' / 'traducciones'
XL = ['pt', 'nl', 'fr']
SKIP = re.compile(r'^(https?:|S-[0-9a-f]+$)')
WORD = re.compile(r'[A-Za-zÁ-ú]{3}')


def needs(es, en):
    return isinstance(es, str) and es != en and WORD.search(es) and not SKIP.match(es)


def pairs(es, en):
    if isinstance(en, str):
        if needs(es, en):
            yield es, en
    elif isinstance(en, list):
        if isinstance(es, list) and len(es) == len(en):
            for a, b in zip(es, en):
                yield from pairs(a, b)
    elif isinstance(en, dict):
        for k, v in en.items():
            yield from pairs(es.get(k) if isinstance(es, dict) else None, v)


def walk(o, ctx):
    if isinstance(o, list):
        for x in o:
            yield from walk(x, ctx)
    elif isinstance(o, dict):
        rid = o.get('id') or o.get('iso3') or ctx[1]
        for k, v in o.items():
            m = re.match(r'^(.*)_es$', k)
            if m and f'{m.group(1)}_en' in o:
                for es, en in pairs(v, o[f'{m.group(1)}_en']):
                    yield es, en, f'{ctx[0]}:{rid}:{m.group(1)}'
            elif isinstance(v, (dict, list)):
                yield from walk(v, (ctx[0], rid))


def collect():
    seen = {}
    for f in sorted(DB.glob('*.json')):
        for es, en, where in walk(json.loads(f.read_text('utf-8')), (f.stem, '')):
            seen.setdefault(es, (en, where))
    return seen


def hid(s):
    return hashlib.sha1(s.encode('utf-8')).hexdigest()[:10]


def load():
    return {l: (json.loads((OUT / f'{l}.json').read_text('utf-8')) if (OUT / f'{l}.json').exists() else {}) for l in XL}


def save(tm):
    OUT.mkdir(parents=True, exist_ok=True)
    for l in XL:
        (OUT / f'{l}.json').write_text(json.dumps(dict(sorted(tm[l].items())), ensure_ascii=False, indent=1) + '\n', 'utf-8')


def digits(s):
    return sorted(re.findall(r'\d', s))


def main(argv):
    if not argv:
        print(__doc__)
        return 1
    cmd = argv[0]
    tm = load()
    allx = collect()
    if cmd == 'stats':
        for l in XL:
            miss = [es for es in allx if es not in tm[l]]
            print(f'{l}: {len(allx) - len(miss)}/{len(allx)} textos · faltan {sum(len(x) for x in miss)} caracteres')
        return 0
    if cmd == 'pending':
        mx = int(argv[argv.index('--max-chars') + 1]) if '--max-chars' in argv else 0
        items, n = [], 0
        for es, (en, where) in allx.items():
            falta = [l for l in XL if es not in tm[l]]
            if not falta:
                continue
            if mx and items and n + len(es) > mx:
                break
            items.append({'id': hid(es), 'donde': where, 'es': es, 'en': en, 'falta': falta})
            n += len(es)
        txt = json.dumps(items, ensure_ascii=False, indent=1)
        if '--out' in argv:
            Path(argv[argv.index('--out') + 1]).write_text(txt + '\n', 'utf-8')
            print(f'{len(items)} textos, {n} caracteres')
        else:
            print(txt)
        return 0
    if cmd == 'merge':
        src = json.loads(Path(argv[1]).read_text('utf-8'))
        by_id = {hid(es): es for es in list(allx) + [k for l in XL for k in tm[l]]}
        added, warn, unknown = 0, [], []
        for i, tr in src.items():
            es = by_id.get(i)
            if es is None:
                unknown.append(i)
                continue
            for l in XL:
                t = (tr or {}).get(l)
                if not isinstance(t, str) or not t.strip():
                    continue
                if digits(t) != digits(es):
                    warn.append(f'{i} {l}: las cifras no coinciden con el español')
                tm[l][es] = t.strip()
                added += 1
        save(tm)
        print(f'traducciones añadidas: {added}')
        for w in warn:
            print('AVISO', w)
        if unknown:
            print('ids desconocidos:', ', '.join(unknown))
        return 0
    print(__doc__)
    return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
