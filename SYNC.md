# Sincronización diaria panel → sitio

Instrucciones para la tarea programada que publica en narcowatch.org lo aprobado en el panel privado de claude.ai.

## Estados editoriales

- **Borrador**: propuestas de la búsqueda diaria (`data/registro/propuestas`). No se sincronizan.
- **En revisión**: registros guardados con `estado_editorial: "en_revision"`. No se sincronizan ni cuentan.
- **Publicado**: registros con `estado_editorial: "publicado"` (o sin ese campo, los antiguos). Se sincronizan.
- **Corregido / Archivado**: los produce una corrección guardada en `data/registro/correcciones`. La aplica `scripts/migrate_v2.py`, que deja la huella en el historial del registro y en el registro público de correcciones.

## Pasos

1. Exporta con la herramienta ArtifactData (url del panel en el prompt de la tarea), acción `list` con `out_dir` en una carpeta temporal `EXPORT`, cada colección:
   `data/registro/casos`, `data/registro/pistas`, `data/registro/operaciones`, `data/registro/rutas`, `data/registro/informes_guyana`, `data/registro/correcciones`, `data/registro/informes_especiales`, `data/registro/boletines`.
2. Desde la raíz del repositorio: `python3 -I scripts/sync.py pending EXPORT`.
   Si imprime `[]`, no hay nada nuevo: termina sin commit.
3. Escribe `TRAD.json` (fuera del repositorio) con un objeto por `id`, con los campos de `necesita` traducidos al inglés:
   - Traducción fiel, sin agregar ni quitar hechos, cifras, fechas ni nombres de instituciones.
   - `agencias_en`, `puntos_en`, `hechos_en` y `analisis_en` son listas del mismo largo que su original.
   - Correcciones (`C-…`): `motivo_en`, y `valor_en` cuando se corrige un título o un resumen.
   - Rutas (`RT-…`): una ruta nueva necesita `o_en`, `d_en` y `desc_en`; una actualización de una ruta existente (`ruta_existente`) solo `desc_en`. `merge` crea la ruta `Rnn` siguiente o complementa la existente: agrega la descripción nueva a la anterior (traduce solo la parte nueva en `desc_en`), conserva la fuente anterior en `fuentes_previas` y actualiza fuente, año y estado; modalidades válidas: Aéreo, Marítimo, Fluvial, Terrestre.
   - Boletines semanales (`B-AAAA-MM-DD`, salen los lunes): `titulo_en`, `resumen_en` y las listas `analisis_en`, `guyana_en`, `globo_en` (de `efecto_globo`), `alertas_en` (solo el texto de cada alerta, sin el nivel), `conclusiones_en` y `vigilar_en`, cada una con el mismo número de elementos que su original. `migrate_v2.py` calcula la infografía (cifras de los registros con `fecha_publicacion` de lunes a domingo de la semana anterior) y `pdf.js` genera PDF y PNG en los cinco idiomas, así que un boletín nuevo se traduce completo también al portugués, neerlandés y francés en el paso 5.
   - Si el texto en español está en primera persona o tiene notas internas ("solo vi resúmenes", "usé la cifra menor"), agrega también `desc_es`, `res_es` o `nota_es` con el mismo contenido en tono neutro ("Basado solo en resúmenes de prensa", "se usa la cifra menor").
4. `python3 -I scripts/sync.py merge EXPORT TRAD.json`. Si termina con `ERROR`, corrige `TRAD.json` y repite. Nunca edites a mano los archivos de `data/`.
   Si el error es de una corrección mal escrita en el panel (identificador inexistente, valor no válido), no la inventes: déjala fuera borrando su archivo de `EXPORT`, sigue con el resto y avísalo en el resumen.
5. Regenera la plataforma. Primero `python3 -I scripts/migrate_v2.py`; luego traduce los textos nuevos de los registros al portugués, neerlandés y francés:
   - `python3 -I scripts/i18n_records.py pending --out PEND.json` (fuera del repositorio). Si imprime 0 textos, sigue.
   - Escribe `TR.json` (fuera del repositorio) con `{"<id>": {"pt": "...", "nl": "...", "fr": "..."}}` para cada `id` de `PEND.json`, traduciendo desde el campo `es` (el `en` sirve de apoyo). Las mismas reglas que en el paso 3: fiel, sin agregar ni quitar hechos, y con todas las cifras idénticas (pt y nl escriben 1.300, fr escribe 1 300). Guyana Francesa es Frans-Guyana (nl) y Guyane (fr); Esequibo es Essequibo.
   - `python3 -I scripts/i18n_records.py merge TR.json`. Si avisa de cifras distintas, revisa esa traducción y repite.
   - Lo que quede sin traducir se muestra en inglés; nunca dejes de publicar por eso. Las traducciones viven en `data/traducciones/` y no se editan a mano.
   Después:
   ```
   node scripts/build/build.js
   node scripts/build/pdf.js
   node scripts/build/build.js
   ```
   `pdf.js` necesita Playwright (preinstalado en las sesiones en la nube); solo rehace los PDF de informes que cambiaron. Si `migrate_v2.py` termina con `ERROR`, no hagas commit y avísalo.
6. Marca como aplicadas en el panel las correcciones sincronizadas: ArtifactData `update` de `data/registro/correcciones/<id>` con `{"aplicada": true}` (el `<id>` es el del archivo, sin el prefijo `C-`).
7. Commit de `data/` (incluye `data/traducciones/`), `db/` y la carpeta de salida que indica `scripts/build/config.json` (`beta/` antes del lanzamiento, `site/` después) con un mensaje como `Datos: 2 casos, 1 operación, 1 corrección (AAAA-MM-DD)` y push a `main`. Cloudflare publica solo.
