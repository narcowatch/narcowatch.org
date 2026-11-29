# Lanzamiento de la plataforma

La plataforma está terminada en `/beta/`. Para lanzarla en narcowatch.org hace falta tu aprobación. Estos son los pasos que se harán, en un solo commit.

## Pasos

1. `scripts/build/config.json` → `{ "base": "", "out": "site" }`.
2. `wrangler.jsonc` → `"assets": { "directory": "./site", "not_found_handling": "404-page" }`.
3. Construir: `python3 -I scripts/migrate_v2.py && node scripts/build/build.js && node scripts/build/pdf.js && node scripts/build/build.js`.
4. Comprobar: `node scripts/build/a11y.js` y el revisor de enlaces.
5. Commit y push. Cloudflare publica en uno o dos minutos.
6. Verificar en vivo: inicio, redirecciones, cabeceras de seguridad, la descarga de datos y los PDF.
7. En Google Search Console, volver a enviar `sitemap.xml` (la dirección es la misma; ahora tiene 114 páginas).

## Qué cambia para los visitantes

| Antes | Después |
|---|---|
| `narcowatch.org/` (una sola página) | Elige idioma y abre `/es/` o `/en/` |
| `narcowatch.org/#operaciones` y otras anclas | Redirige a la página nueva equivalente (`/es/operations/`…) |
| `narcowatch.org/en/` | Inicio de la plataforma en inglés; las anclas antiguas también se redirigen |
| `narcowatch.org/privacidad` | Redirige a `/es/privacy/` (mismo texto, nuevo diseño) |
| `narcowatch.org/data/eventos.json` y demás archivos | Redirigen a los conjuntos de datos abiertos nuevos (`/data/v1/…`) |
| `narcowatch.org/beta/…` | Redirige a la misma página sin `/beta` |

## Qué se agrega

- Cabeceras de seguridad: CSP, HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy` y `Permissions-Policy`.
- Indexación: se quita el `noindex` del beta y se publican un `sitemap.xml` con `hreflang` y un `robots.txt`.
- Una página 404 bilingüe.

## Qué no se borra

Los archivos del sitio anterior (`index.html`, `en/`, `privacidad.html`, `prueba/`, `beta/`) quedan en el repositorio, sin publicarse. Borrarlos más adelante es opcional y solo con tu autorización.

## Cómo volver atrás

Basta con revertir el commit del lanzamiento: el sitio anterior vuelve a publicarse tal como estaba, porque sus archivos siguen en el repositorio.
