# Auditoría previa al rediseño (noviembre de 2026)

Punto de partida del rediseño de plataforma. Respaldo del sitio en la rama `respaldo-v1-estable` (commit 896dd72).

## Arquitectura actual

- **Alojamiento:** Cloudflare Workers con archivos estáticos (`wrangler.jsonc`), dominio narcowatch.org y www, HTTPS automático. Publica cada push a `main` de GitHub (narcowatch/narcowatch.org).
- **Sitio:** HTML, CSS y JavaScript sin framework. Una página por idioma: `/` (español) y `/en/` (generada por `scripts/build_en.py`). Política de privacidad en `/privacidad`. Versión de prueba en `/prueba/` (no indexada).
- **Visualización:** D3 v7.9.0 alojado en el sitio. Mapa base Natural Earth 1:50m en `data/region.geo.json`.
- **Tipografías:** IBM Plex Sans, IBM Plex Mono y Fraunces alojadas en el sitio (sin servicios de terceros).
- **Datos:** archivos JSON en `data/`: eventos (casos), operaciones, pistas_reportes, pistas_serie, rutas, incautaciones, guyana_canu, decisiones, informes, precios, meta.
- **Gestión editorial:** panel privado en claude.ai (artefacto) con propuestas, aprobación y registro. Búsqueda diaria automática (tarea programada) que propone registros, escribe el informe semanal de Guyana los lunes y publica lo aprobado con `scripts/sync.py`.
- **Estadísticas de visitas:** Cloudflare Web Analytics, sin cookies.
- **Buscadores:** Google Search Console verificado, sitemap.xml, robots.txt, hreflang, datos estructurados (WebSite, Organization, Dataset), imagen para redes.

## Dependencias y fuentes de datos

- Registros curados manualmente (noviembre de 2026) y registros aprobados desde el panel (prefijo `R-` en el id).
- Cada registro tiene un enlace a su fuente. Un solo enlace por registro; no hay registro de varias fuentes por caso.
- Precios de referencia por destino en `data/precios.json`.

## Inventario de datos (29/11/2026)

| Conjunto | Registros |
|---|---|
| Casos (eventos) | 20 |
| Operaciones | 14 |
| Reportes de pistas | 10 |
| Rutas | 19 |
| Decisiones (efecto globo) | 7 |
| Informes de Guyana | 1 |

Duplicados conocidos: el decomiso de Tela (Honduras, 20/11/2026) figura como caso (557 kg) y como operación (500 kg). Varias operaciones describen los mismos hechos que casos (Pedernales, Treasure Beach, Belice, Operação 14 BIS); por eso el valor estimado solo suma casos.

## Rendimiento medido antes del rediseño

Página principal, mediana de 3 cargas con Playwright/Chromium.

| Métrica | Escritorio | Móvil (4G lento, CPU ×4) | Objetivo |
|---|---|---|---|
| LCP | 0,35 s | 2,16 s | ≤ 2,5 s |
| CLS | 0,137 | 0,521 | ≤ 0,1 |
| Respuesta al cambiar un filtro (aprox. INP) | 78 ms | 283 ms | ≤ 200 ms |
| Peso transferido | 315 KB | 315 KB | — |

Hallazgos: el CLS no cumple porque el contenido se dibuja con JavaScript después de cargar y empuja el resto de la página. En móvil, redibujar toda la página al cambiar un filtro supera los 200 ms.

## Rendimiento de la beta (fases 1 y 2, 29/11/2026)

Mismo método. Páginas de inicio y de casos de /beta/.

| Métrica | Sitio actual (móvil) | Beta inicio (móvil) | Beta casos (móvil) | Objetivo |
|---|---|---|---|---|
| LCP | 2,16 s | 0,66 s | 0,70 s | ≤ 2,5 s |
| CLS al cargar | 0,521 | 0 | 0,001 | ≤ 0,1 |
| Respuesta a filtro o periodo | 283 ms | 169 ms | 165 ms | ≤ 200 ms |
| Peso transferido | 315 KB | 118 KB | 108 KB | — |

El buscador (MiniSearch, 88 KB) y su índice se cargan solo al enfocar el campo de búsqueda.
