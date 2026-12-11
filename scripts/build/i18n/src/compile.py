"""Une las traducciones de src/*.py en pt.json, nl.json y fr.json (clave: texto inglés del generador).
Uso: python3 -I scripts/build/i18n/src/compile.py [lista_de_faltantes.json]"""
import glob, json, os, re, sys, runpy
here = os.path.dirname(os.path.abspath(__file__)); out = os.path.dirname(here)
T = {}
for f in sorted(glob.glob(os.path.join(here, '[a-z]_*.py'))):
    for k, v in runpy.run_path(f)['T'].items():
        if k in T and T[k] != v: sys.exit(f'clave repetida con valores distintos: {k!r}')
        T[k] = v
ph = re.compile(r'\{\d+\}')
for k, v in T.items():
    for t in v:
        if sorted(ph.findall(k)) != sorted(ph.findall(t)): sys.exit(f'huecos distintos en {k!r} -> {t!r}')
for i, l in enumerate(['pt', 'nl', 'fr']):
    with open(os.path.join(out, f'{l}.json'), 'w', encoding='utf-8') as fh:
        json.dump({k: v[i] for k, v in sorted(T.items())}, fh, ensure_ascii=False, indent=1); fh.write('\n')
print('traducciones:', len(T))
if len(sys.argv) > 1:
    miss = [k for k in json.load(open(sys.argv[1])) if k not in T]
    print('faltan:', len(miss)); [print(' ', repr(m[:120])) for m in miss]
