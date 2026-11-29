# Prueba de usabilidad — NarcoWatch

Objetivo del rediseño: que una persona responda en menos de 30 segundos **qué está pasando, dónde, qué cambió, con qué evidencia** y pueda **consultar, comparar o descargar** los datos.

## Cómo hacerla (45 minutos en total, 5 personas)

- **Participantes:** 5 personas, idealmente 2 periodistas o investigadores, 1 persona de un organismo público o de cooperación, 1 estudiante y 1 persona sin relación con el tema. Con 5 personas aparecen la mayoría de los problemas.
- **Formato:** una videollamada con pantalla compartida, o en persona. Al menos 2 personas desde el celular.
- **Qué decir al empezar:** "Estamos probando el sitio, no a ti. Piensa en voz alta. Si algo no se entiende, es un problema del sitio."
- **No ayudes** durante las tareas. Anota dónde dudan, qué buscan y qué dicen.
- **Mide** si terminan la tarea, cuánto tardan y cuántas pantallas abren.

## Tareas

Empieza siempre en https://narcowatch.org/es/ (o /en/).

| # | Tarea (léela tal cual) | Éxito | Camino esperado | Meta |
|---|---|---|---|---|
| 1 | "En una frase, ¿qué está pasando con el tráfico de cocaína en la región según este sitio?" | Menciona cifras o la vía principal | Inicio: indicadores y "Lo último" | ≤ 30 s, 0 clics |
| 2 | "¿En qué país se incautó más cocaína en los últimos 12 meses?" | País correcto | Inicio → periodo "12 meses" → mapa o tabla | ≤ 30 s, 1–2 clics |
| 3 | "¿Cambió algo respecto del año pasado?" | Usa la comparación de periodos | Análisis → "Periodos equivalentes" | ≤ 60 s |
| 4 | "Abre un caso de Guyana y dime de dónde sale el dato y qué tan confiable es." | Nombra la fuente y el estado de verificación | Casos → filtro Guyana → ficha | ≤ 60 s |
| 5 | "Descarga los casos marítimos de 2026 en una hoja de cálculo." | Obtiene el CSV filtrado | Casos → filtros → "Descargar CSV" | ≤ 90 s |
| 6 | "Busca la operación en la que participó la DEA en Honduras." | Llega a la operación | Buscador: "DEA Honduras" | ≤ 30 s |
| 7 | "¿Qué es el efecto globo y qué parte es hecho y qué parte es análisis?" | Distingue las etiquetas | Análisis → efecto globo | ≤ 90 s |
| 8 | "Encuentra el informe mensual de noviembre y descárgalo en PDF." | Descarga el PDF | Informes → mensuales | ≤ 60 s |

## Preguntas al final

1. Del 1 al 5, ¿qué tan fácil fue encontrar lo que buscabas?
2. ¿Confiarías en estos datos para citarlos? ¿Por qué?
3. ¿Qué te faltó o te sobró?
4. ¿Volverías a usarlo? ¿Para qué?

## Registro de resultados

| Participante | Perfil | Dispositivo | T1 | T2 | T3 | T4 | T5 | T6 | T7 | T8 | Facilidad (1–5) | Comentarios |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| P1 | | | | | | | | | | | | |
| P2 | | | | | | | | | | | | |
| P3 | | | | | | | | | | | | |
| P4 | | | | | | | | | | | | |
| P5 | | | | | | | | | | | | |

En cada tarea anota ✓ (sin ayuda), ~ (con dificultad) o ✗ (no lo logró), y los segundos.

**Criterio:** si 2 o más personas fallan o tardan más del doble de la meta en una tarea, se corrige ese recorrido antes de seguir.

## Comprobaciones automáticas ya hechas (antes del lanzamiento)

- Accesibilidad WCAG 2.2 AA: `node scripts/build/a11y.js`. Sin problemas en 17 páginas por idioma, a 1280 y 320 px. Además se revisaron a mano el teclado (buscador, menú, filtros), el foco tapado por la cabecera fija y el espaciado de texto.
- Rendimiento en un celular de gama media con red 3G simulada: LCP entre 0,6 y 0,9 s y CLS 0 (metas: 2,5 s y 0,1).
- Enlaces: 4.604 enlaces internos y anclas sin errores.
