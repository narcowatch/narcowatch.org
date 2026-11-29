#!/usr/bin/env python3
"""Genera en/index.html (versión en inglés) a partir de index.html.

Uso, desde la raíz del repositorio, cada vez que cambie index.html o assets/i18n.js:

  python3 -I scripts/build_en.py

Toma los textos en inglés de assets/i18n.js (leídos con node), los coloca en
los elementos con data-i18n, cambia el bloque SEO del <head> y marca la página
con lang="en". También actualiza la fecha de sitemap.xml.
"""
import html, json, os, re, subprocess, sys, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SEO_EN = '''<!-- SEO:start -->
<title>NarcoWatch · Drug trafficking observatory for Central America, the Caribbean and Guyana</title>
<meta name="description" content="Independent drug trafficking observatory for Central America, the Caribbean and Guyana: air, sea and land routes, clandestine airstrips, counter-narcotics operations and the balloon effect towards Brazil, with cited open sources.">
<link rel="canonical" href="https://narcowatch.org/en/">
<link rel="alternate" hreflang="es" href="https://narcowatch.org/">
<link rel="alternate" hreflang="en" href="https://narcowatch.org/en/">
<link rel="alternate" hreflang="x-default" href="https://narcowatch.org/">
<meta property="og:site_name" content="NarcoWatch">
<meta property="og:title" content="NarcoWatch · Drug trafficking observatory for Central America, the Caribbean and Guyana">
<meta property="og:description" content="Air, sea and land routes, clandestine airstrips and counter-narcotics operations, with cited open sources.">
<meta property="og:url" content="https://narcowatch.org/en/">
<meta property="og:type" content="website">
<meta property="og:locale" content="en_US">
<meta property="og:locale:alternate" content="es_ES">
<meta property="og:image" content="https://narcowatch.org/assets/og-en.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/png">
<meta property="og:image:alt" content="NarcoWatch: map of air, sea and land drug trafficking routes in Central America, the Caribbean and Guyana">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://narcowatch.org/assets/og-en.png">
<meta name="twitter:image:alt" content="NarcoWatch: map of air, sea and land drug trafficking routes in Central America, the Caribbean and Guyana">
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
 {"@type":"WebSite","@id":"https://narcowatch.org/#website","url":"https://narcowatch.org/","name":"NarcoWatch","inLanguage":["es","en"],"description":"Independent open-source observatory of drug trafficking in Central America, the Caribbean and Guyana."},
 {"@type":"Organization","@id":"https://narcowatch.org/#org","name":"NarcoWatch","url":"https://narcowatch.org/","email":"contacto@narcowatch.org","logo":"https://narcowatch.org/assets/favicon.svg"},
 {"@type":"Dataset","name":"NarcoWatch: seizures, routes, clandestine airstrips and counter-narcotics operations in Central America, the Caribbean and Guyana","description":"Log of cocaine seizures classified by route (air, sea and land), routes described by sources, clandestine airstrips destroyed or disabled, counter-narcotics operations with the countries and agencies involved, and weekly reports on Guyana. Every record links to its open source.","url":"https://narcowatch.org/en/","inLanguage":["es","en"],"isAccessibleForFree":true,"keywords":["drug trafficking","cocaine","Guyana","Central America","Caribbean","clandestine airstrips","seizures","narcotráfico"],"creator":{"@id":"https://narcowatch.org/#org"},"spatialCoverage":{"@type":"Place","name":"Central America, the Caribbean, Guyana, Venezuela, Colombia and northern Brazil"},"temporalCoverage":"2021/..","distribution":[{"@type":"DataDownload","encodingFormat":"application/json","contentUrl":"https://narcowatch.org/data/eventos.json"},{"@type":"DataDownload","encodingFormat":"application/json","contentUrl":"https://narcowatch.org/data/operaciones.json"},{"@type":"DataDownload","encodingFormat":"application/json","contentUrl":"https://narcowatch.org/data/pistas_reportes.json"}]}
]}
</script>
<!-- SEO:end -->'''


def strings():
    js = "global.window={};require(process.argv[1]);process.stdout.write(JSON.stringify(window.NW_I18N.en));"
    out = subprocess.run(['node', '-e', js, os.path.join(ROOT, 'assets', 'i18n.js')], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def main():
    en = strings()
    src = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    out, n = re.subn(r'<!-- SEO:start -->.*?<!-- SEO:end -->', lambda m: SEO_EN, src, flags=re.S)
    if n != 1:
        sys.exit('ERROR: no se encontró el bloque SEO en index.html')
    out = out.replace('<html lang="es">', '<html lang="en">', 1)
    out = out.replace('<a href="/" hreflang="es" lang="es" data-lang="es" aria-current="true">ES</a>', '<a href="/" hreflang="es" lang="es" data-lang="es">ES</a>')
    out = out.replace('<a href="/en/" hreflang="en" lang="en" data-lang="en">EN</a>', '<a href="/en/" hreflang="en" lang="en" data-lang="en" aria-current="true">EN</a>')
    out = out.replace('href="/privacidad" id="link-privacy"', 'href="/privacidad#en" id="link-privacy"')
    out = out.replace('aria-label="Secciones"', 'aria-label="Sections"').replace('aria-label="Filtros"', 'aria-label="Filters"')

    missing = []

    def repl(m):
        key = m.group(2)
        val = en.get(key)
        if not isinstance(val, str):
            missing.append(key)
            return m.group(0)
        return m.group(1) + html.escape(val, quote=False)

    # Reemplaza el texto de cada elemento con data-i18n="clave" (texto simple, sin etiquetas dentro).
    out = re.sub(r'(<[a-z0-9]+\b[^>]*\bdata-i18n="([a-z0-9_]+)"[^>]*>)([^<]*)(?=</)', repl, out)
    if missing:
        sys.exit('ERROR: faltan textos en inglés para: ' + ', '.join(sorted(set(missing))))
    os.makedirs(os.path.join(ROOT, 'en'), exist_ok=True)
    with open(os.path.join(ROOT, 'en', 'index.html'), 'w', encoding='utf-8') as f:
        f.write(out)

    today = datetime.date.today().isoformat()
    sm = os.path.join(ROOT, 'sitemap.xml')
    s = open(sm, encoding='utf-8').read()
    s = re.sub(r'<lastmod>[0-9-]+</lastmod>(\s*<xhtml:link[^\n]*\n\s*<xhtml:link[^\n]*\n\s*<xhtml:link[^\n]*\n\s*</url>)', lambda m: f'<lastmod>{today}</lastmod>' + m.group(1), s)
    open(sm, 'w', encoding='utf-8').write(s)
    print('en/index.html generado')


if __name__ == '__main__':
    main()
