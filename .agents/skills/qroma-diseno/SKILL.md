---
name: qroma-diseno
description: Crea, adapta, anima y exporta anuncios, memes, cómics, carteles, invitaciones, carruseles, presentaciones, reels y arte editable con los recursos nativos de Qroma. Úsala cuando pidan componer o animar un diseño, adaptar una plantilla, retocar o quitar el fondo de una foto o entregar un archivo .qroma junto a PNG/WebP/PDF/PPTX/MP4/WebM/GIF.
---

# Crear arte en Qroma

Trabaja desde la raíz de Qroma (`package.json` y `src/editor/`). Usa el catálogo instalado como fuente de fotos, recortes transparentes (memes, reacciones, garabatos y collage), logos, fuentes y formas. Redacta el texto y decide la composición según el encargo (anuncio, meme, cómic, cartel, invitación, historia, carrusel o presentación). Renderiza y retoca siempre con Qroma. Si falta una foto específica, indica cuál falta y propone una alternativa con el catálogo o carga una imagen local por MCP.

## Clientes y consola

- **MCP estándar (Codex, Antigravity, etc.)**: `qroma_catalogo`, `qroma_abrir`, `qroma_medir`, `qroma_componer`, `qroma_presentar` y `qroma_comparar`.
- **OpenCode**: mismos argumentos bajo `tools.qroma.<herramienta>` (ej. `tools.qroma.qroma_catalogo`).
- **Consola (CLI)**: `node scripts/qroma-arte.mjs <catalogo|abrir|medir|componer|presentar> ...` (requiere dependencias y Chromium; si falta Chromium, usa `pnpm exec playwright install chromium` o define `QROMA_CHROMIUM`).

---

## Flujo paso a paso

### 1. Consultar el catálogo sin desperdiciar contexto
- Agrupa secciones independientes en una sola llamada con `partes` (2 a 5 de `plantillas`, `fotos`, `formas`, `fuentes`, `esquema`), p. ej. `partes: ["fotos", "formas", "fuentes"]` con **`compacto: true`**.
  - Si ya consultaste esta skill y sus referencias, omite `esquema` o fíltralo con `operaciones: ["fit-container", "connect"]`.
  - Filtra `fotos` con `categoria` (`tecnologia`, `reparacion`, `memes`, `garabatos`, `collage`, `estilo-de-vida`), `buscar` (sin acentos/mayúsculas; acepta varias búsquedas con `,` o `|`, p. ej. `"orgullo, calma frente"` o `"sospecha derecha | decepcion izquierda"`) y `limite` (`1..100`).
  - Filtra `formas` con `grupos` (1 a 12 grupos de gráficos sin distinción de acentos/mayúsculas, p. ej. `["Gráficos", "Pinceladas", "Infografía"]`) para reducir el tamaño del catálogo cuando ya sabes qué familias necesitas.
  - No combines `parte`, `partes`, `compacto`, `limite`, `operaciones` ni `grupos` con `id`, `recurso` ni `recursos`.
- Inspecciona visualmente solo los **2 a 8 candidatos elegidos** con `recursos: [...]` + `vistaPrevia: true` (devuelve una sola hoja de contacto PNG etiquetada con sus `id`), o `recurso` para uno solo.
  - `id` es **solo para plantillas** (no para recursos).
  - La ficha trae `width`/`height` naturales del archivo (no de la miniatura), `aspectRatio`, `orientation`, `background`, `note`, `crop`, `dominantColors` (hasta 4 hex para armonizar la paleta) y, en recortes transparentes, `opaqueBounds` (`0..1`), `opaqueAspectRatio` (proporción real de la silueta visible sin aire transparente), `darkOutline` (si lleva trazo oscuro exterior) más `contentBox`/`contentZones` en recortes escribibles.
  - En formas, `paint` indica si se pinta con `color` o con `ink`. La `plate` de un logo es solo para previsualizarlo: nunca la copies al diseño.

### 2. Elegir base (plantilla, en blanco o `.qroma`)
- **Plantilla**: consulta sus capas y márgenes con `qroma_catalogo` y su `id` (ej. `frecuencia-studio`, memes `meme-*`, cartas `carta-*`).
- **En blanco**: elige `width × height` y `color` opcional de fondo; respeta `safeArea` y `layoutGrid` (12 columnas) que devuelve `qroma_medir`.
- **Archivo `.qroma` existente**: ábrelo con `qroma_abrir` (`ruta`, `vistaPrevia: true` opcional), reutiliza su objeto `base` y conserva las imágenes o máscaras que sigan en uso. Para verificar diferencias contra un `.qroma` anterior usa `qroma_comparar`.

### 3. Medir títulos e imágenes locales antes de maquetar
- **Frase clave**: si el tamaño del título importa, mídelo primero con `qroma_medir` y `frase` (`text`, `font`, `fontSize`, `bold`, opcionales `italic`, `width`, `tracking`, `leading`; no usa `vistaPrevia`).
- **Fotos locales por MCP**: antes de elegir marcos o paleta, llama `qroma_medir` enviando **solo `imagenes: [{ id, ruta }]`** (y `vistaPrevia: true` opcional) para obtener `width`, `height`, `aspectRatio`, `orientation`, `background`, `crop`, `opaqueBounds`, `dominantColors` y hoja de contacto etiquetada. Usa esos `id` como `assetId` y vuelve a enviar la misma lista `imagenes` al medir y componer.

### 4. Armar y medir la receta o serie
- Para recetas largas o series, guarda el `.json` de trabajo fuera del repositorio (en la carpeta temporal del sistema, p. ej. `/tmp` o `%TEMP%`) y pasa **`archivo: "<ruta-absoluta.json>"`** a `qroma_medir` y `qroma_componer` para iterar sin reenviar todo el JSON.
- Pide siempre **`vistaPrevia: true`** al medir (no escribe archivos), y usa **`vistaAnimacion: true`** en piezas o series animadas para recibir un storyboard PNG de 4 cuadros clave (inicio, desarrollo, asentado y final/salida) en segundos antes de exportar video:
  - **En series (2 a 12 láminas)**: usa **`soloAvisos: true`** por defecto junto a `vistaPrevia: true` para recibir la hoja de contacto (avisos críticos en rojo, informativos en ámbar) y un JSON compacto. Luego inspecciona láminas puntuales con `laminas: [n]` + `compacto: true` (omite `text.words`).
  - Añade `sinPaleta: true` si quieres ocultar temporalmente `PALETTE_COLOR` / `PALETTE_FONT` mientras ajustas maquetación.
- Corrige primero todos los avisos accionables (vienen al inicio de `warnings`).

### 5. Componer y exportar
- Llama `qroma_componer` con la receta/serie ya corregida (y la misma lista `imagenes` si usaste archivos locales; quedan incrustados en el `.qroma`). Por defecto entrega `.png`, pero puedes pedir `formatoImagen: "webp" | "jpeg"` (con `calidad: 60..100`) para salidas ligeras de web o redes.
- **Omite `directorio` por defecto** para que Qroma guarde en una subcarpeta dentro de **Descargas del sistema** (con respaldo automático en la carpeta temporal del sistema si Descargas no existe o no permite escritura), sin ensuciar la carpeta del proyecto. Pasa `directorio` **solo** si la persona pidió explícitamente otra carpeta, o junto con `actualizar: true` (y `laminas: [...]` en series) para sobrescribir en sitio sobre la carpeta que Qroma ya creó; si además pasas `formato: "pdf" | "pptx" | "ambos"`, re-empaqueta automáticamente la presentación completa con todos los `.qroma` de esa carpeta.
- Para presentaciones, usa `formato: "pdf" | "pptx" | "ambos"` en `qroma_componer`, o llama **`qroma_presentar`** sobre `directorio` o `archivos` (hasta 100 `.qroma`) para re-empaquetar sin volver a renderizar o unir varias tandas (omite `salida` salvo que la persona indique otra carpeta).

### 6. Revisión visual obligatoria y entrega
- Revisa siempre la miniatura del MCP o el PNG final **incluso si hubo cero avisos**: comprueba legibilidad, contraste, ortografía, logos completos (en especial junto a diagonales y adornos), globos y cruces entre capas.
- Entrega los archivos generados (`.png`/`.webp`/`.jpeg`, `.qroma` y `.pdf`/`.pptx`/`.mp4`/`.webm`/`.gif` si aplica) indicando sus dimensiones en píxeles.

---

## Reglas de oro y trampas comunes

- **Bloqueos**: `align`, `distribute` y `transform-layers` fallan si alguna capa está bloqueada. Acomoda primero y bloquea después.
- **Retoque `clear-light` vs `remove-bg`**: nunca uses `clear-light` si `background` es `dark` (dispara `CLEAR_LIGHT_ON_DARK` y borra luces) ni si es `transparent` (ya viene recortado). Para fondos oscuros o complejos usa `retouch` con `{ "op": "remove-bg", "quality"?: "auto" | "fast" | "high" }` (IA local ONNX; descarga su modelo una sola vez a la caché local).
- **Recortes transparentes**: usa `fit: "contain"` (evita `cover` salvo que quieras recortar la figura). `photoZoom: 1` conserva la proporción 1:1 de `opaqueBounds`; el `crop.photoZoom` de la ficha llena la caja sin aire vacío. Si la ficha marca `darkOutline: true` (como garabatos con trazo negro) y la lámina tiene fondo oscuro, añade `design.photoStickerWidth` (`8–12 px`) con `photoStickerColor` claro (p. ej. `#f8f4ec`) o coloca una tarjeta clara detrás.
- **Pastillas y `cornerRadius`**: usa `design.cornerRadius: 400`, **nunca `999`** (el máximo del esquema es `400` y se acota a la mitad del lado corto). Solo aplica a rectángulos/distintivos `plain` sin imagen, tablas `table` y fotos `photoRounded` (**no en `badgeSquare`** ni en globos).
- **Conectores**: `connector` va directo en `set.connector` (junto a `style: "connector"`), **no** en `set.design`, y el grosor es `thickness` (px), **no** `strokeWidth`.
- **Grosor de `ruleLine`**: `design.stroke` es porcentaje (`1..300 %`), **no** píxeles (`100 % = 25 %` del lado corto, mín. `2 px`).
- **Fondos dentro de `slides[].changes` en series**: cuando una lámina agregue fondos, degradados, `techGrid` o marcas de agua, usa **`after: "Fondo"`** para no tapar encabezados, contadores ni `progressBar` de `shared`.
- **Globos `shoutBubble`**: por los picos y la cola su área útil interior es ~57 % de ancho × 41–52 % de alto; dimensiona la caja holgada desde el inicio.
- **Animación y exportación de video (`motion`, `choreograph`, MP4/WebM/GIF con audio y micro-SFX)**: nunca calcules milisegundos a mano; usa `set.motion` (`entrance`, `exit`, `step`, `dataReveal`, `countUp`, `textReveal`, `camera`, `idle`, `emphasis`, `progressSync`), `group-motion` o `{ "op": "choreograph", "preset": "editorial" | "dinamico" | "datos" | "limpiar" }` más `motion` en la raíz (`speed`, `holdSeconds`/`autoHold`, `ambientBackground`, `feel`, `loop`). Revisa la coreografía con `qroma_medir` + `vistaAnimacion: true` antes de exportar con `animacion` / `formato` (`mp4`, `webm`, `gif`), `calidadVideo`, `porLamina` (`true` para solo clips o `"ambos"` para video completo + clips en una sola pasada), `audio` / `audioPreset` y `audioSfx`. Consulta todos los valores y opciones en **[references/animacion-y-video.md](references/animacion-y-video.md)**.

---

## Referencias detalladas (lee solo lo que el encargo necesite)

Para mantener el contexto ligero, consulta únicamente los archivos relevantes de `references/` (o pide `qroma_catalogo` con `operaciones` puntuales):

- **[references/operaciones-y-series.md](references/operaciones-y-series.md)**: `base`, `palette`, unidades, todas las operaciones de `changes` (`style-word` con `underline`/`strike`, `anchor` con `textTarget`/`zone`/`edge`/`matchRotation`, `fit-container`, `connect`, grupos, `retouch`), `serie` (`shared`, `tokens`, `themePalettes`, `panoramic`, `notes`, `transition`, `autoAdvanceSeconds`) y `qroma_presentar`.
- **[references/graficas-tablas-qr.md](references/graficas-tablas-qr.md)**: gráficas paramétricas (`barChart`, `groupedBar`, `sparkline`, `multiLine`, `donutChart`, `stackedBar`, `pictogramChart`, `funnelChart`, `dumbbellChart`, `progressRing`, `waffleChart`), `timeline`, `progressBar`, `ratingStars`, `table` y `qrCode`.
- **[references/acabados-texto-fotos.md](references/acabados-texto-fotos.md)**: efectos tipográficos (`textCurve`, `textRing`, `textMarquee`, `textHollow`, `textExtrude`, degradados), tarjetas (`handDrawn`, `accentBar*`, `backdropBlur`, `shadowStyle: "halftone"`), filtros/marcos de foto (`photoPolaroid`, `photoFilm` con `filmLabel`, `duotone`, `risograph`, `photoFadeSide`), globos, conectores, papelería táctil (`waxSeal`, `washiTape` con `tapePattern`) y biblioteca de íconos.
- **[references/animacion-y-video.md](references/animacion-y-video.md)**: `set.motion` (`entrance`, `exit`, `step`, `dataReveal`, `countUp`, `textReveal`, `camera`/`cameraIntensity`, `idle`, `emphasis`, `progressSync`), `group-motion`, `choreograph`, `motion` global (`holdSeconds`/`autoHold`, `ambientBackground`, `feel`, `loop`), `vistaAnimacion` y exportación de video MP4/WebM/GIF con `calidadVideo`, `porLamina`, `audio`, `audioPreset` y `audioSfx`.
- **[references/avisos-medicion.md](references/avisos-medicion.md)**: tabla completa de los **49 códigos de aviso** de `qroma_medir` (19 accionables + 30 `[info]`) y métricas que devuelve.

### Ejemplos de receta listos para consultar
- **Pieza moderna en blanco**: `scripts/ejemplos/pieza-moderna.json` (`palette`, `style-word` con `underline: "wavy"`, `barChart` con `patternFill` y `chartCallouts`, `progressRing`, `qrCode`, `anchor` con `textTarget: "lastLine"` + `fitWidth`, `fit-container` individual y gemelas).
- **Serie / presentación de 3 láminas**: `scripts/ejemplos/serie-presentacion.json` (`themePalettes`, `tokens` + `$numPad`/`$total`/`$progreso`, `shared` + `after: "Fondo"`, `backgroundAurora`, `dumbbellChart`, tarjeta `handDrawn`, `timeline` alternada numerada, `notes` y `transition`).
- **Adaptación simple de plantilla**: `scripts/ejemplos/audifonos.json`.
