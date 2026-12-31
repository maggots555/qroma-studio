---
name: qroma-diseno
description: Crea, adapta y exporta anuncios, memes, cómics, carteles, invitaciones, carruseles, presentaciones y arte editable con los recursos nativos de Qroma. Úsala cuando pidan componer un diseño, adaptar una plantilla, retocar una foto de la biblioteca o entregar un archivo .qroma y su PNG/PDF/PPTX.
---

# Crear arte en Qroma

Trabaja desde la raíz de Qroma (`package.json` y `src/editor/`). Usa el catálogo instalado como fuente de fotos, recortes transparentes (memes, reacciones, garabatos y collage), logos, fuentes y formas. Redacta el texto y decide la composición según el encargo (anuncio, meme, cómic, cartel, invitación, historia, carrusel o presentación). Renderiza y retoca siempre con Qroma. Si falta una foto específica, indica cuál falta y propone una alternativa con el catálogo o carga una imagen local por MCP.

## Clientes y consola

- **MCP estándar (Codex, Antigravity, etc.)**: `qroma_catalogo`, `qroma_abrir`, `qroma_medir`, `qroma_componer`, `qroma_presentar` y `qroma_comparar`.
- **OpenCode**: mismos argumentos bajo `tools.qroma.<herramienta>` (ej. `tools.qroma.qroma_catalogo`).
- **Consola (CLI)**: `node scripts/qroma-arte.mjs <catalogo|abrir|medir|componer> ...` (requiere dependencias y Chromium; si falta Chromium, usa `pnpm exec playwright install chromium` o define `QROMA_CHROMIUM`).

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
  - La ficha trae `width`/`height` del dibujo (no de la miniatura), `background`, `note`, `crop`, `dominantColors` (hasta 4 hex para armonizar la paleta) y, en recortes transparentes, `opaqueBounds` (`0..1`) más `contentBox`/`contentZones` en recortes escribibles.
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
- Entrega los archivos generados (`.png`, `.qroma` y `.pdf`/`.pptx` si aplica) indicando sus dimensiones en píxeles.

---

## Reglas de oro y trampas comunes

- **Bloqueos**: `align`, `distribute` y `transform-layers` fallan si alguna capa está bloqueada. Acomoda primero y bloquea después.
- **Retoque `clear-light`**: nunca lo uses si `background` es `dark` (dispara `CLEAR_LIGHT_ON_DARK` y borra luces) ni si es `transparent` (ya viene recortado).
- **Recortes transparentes**: usa `fit: "contain"` (evita `cover` salvo que quieras recortar la figura). `photoZoom: 1` conserva la proporción 1:1 de `opaqueBounds`; el `crop.photoZoom` de la ficha llena la caja sin aire vacío. Si la ficha marca `darkOutline: true` (como garabatos con trazo negro) y la lámina tiene fondo oscuro, añade `design.photoStickerWidth` (`8–12 px`) con `photoStickerColor` claro (p. ej. `#f8f4ec`) o coloca una tarjeta clara detrás.
- **Pastillas y `cornerRadius`**: usa `design.cornerRadius: 400`, **nunca `999`** (el máximo del esquema es `400` y se acota a la mitad del lado corto). Solo aplica a rectángulos/distintivos `plain` sin imagen, tablas `table` y fotos `photoRounded` (**no en `badgeSquare`** ni en globos).
- **Conectores**: `connector` va directo en `set.connector` (junto a `style: "connector"`), **no** en `set.design`, y el grosor es `thickness` (px), **no** `strokeWidth`.
- **Grosor de `ruleLine`**: `design.stroke` es porcentaje (`1..300 %`), **no** píxeles (`100 % = 25 %` del lado corto, mín. `2 px`).
- **Fondos dentro de `slides[].changes` en series**: cuando una lámina agregue fondos, degradados, `techGrid` o marcas de agua, usa **`after: "Fondo"`** para no tapar encabezados, contadores ni `progressBar` de `shared`.
- **Globos `shoutBubble`**: por los picos y la cola su área útil interior es ~57 % de ancho × 41–52 % de alto; dimensiona la caja holgada desde el inicio.
- **Animaciones declarativas, tipografía cinética, cámara Ken Burns, fondos vivos y video MP4/WebM/GIF con audio y micro-SFX (`motion` / `set.motion` / `choreograph`)**: disponibles en cualquier capa excepto el fondo (nunca calcules milisegundos a mano): `entrance` (`"fade" | "fadeUp" | "fadeDown" | "fadeLeft" | "fadeRight" | "popScale" | "zoomIn" | "bounceIn" | "tiltIn" | "wipeLeft" | "wipeRight" | "wipeUp" | "wipeDown" | "blurIn" | "drawStroke"` en conectores/líneas), `exit` (`"none" | "fade" | "fadeUp" | "fadeDown" | "fadeLeft" | "fadeRight" | "popScale" | "tiltOut" | "zoomOut" | "blurOut"` para despedir capas al cierre de la lámina), `step` (`0..20`, retraso automático escalado por el ritmo global), `dataReveal: true` (en los 15 estilos de datos/infografía/tablas: `progressRing`, `barChart`, `progressBar`, `funnelChart`, `dumbbellChart`, `donutChart`, `sparkline`, `groupedBar`, `multiLine`, `stackedBar`, `waffleChart`, `pictogramChart`, `timeline`, `ratingStars` y `table` fila por fila), `countUp: true` (en capas `text` o distintivos `badge` sin imagen para animar cifras KPI desde cero conservando prefijos/sufijos, comas, decimales y alineación exacta de `wordStyles`), `textReveal` (`"words" | "lines" | "highlight" | "maskUp" | "typewriter"` con cursor fino en textos/distintivos rectos), `camera` (`"zoomIn" | "zoomOut" | "panLeft" | "panRight" | "panUp" | "panDown" | "zoomPan"` con intensidad opcional `cameraIntensity`: `"subtle" | "normal" | "strong"` auditada contra `photoKeepZones` vía `PHOTO_ZONE_CAMERA_CROP`), `idle` (`"float" | "pulse" | "sway" | "spinSlow" | "shimmer" | "nudge" | "marquee"` exclusivo en `textMarquee`), `emphasis` (`"none" | "pulse" | "pop" | "nudge" | "shimmer"` guiño único de atención tras entrar con `emphasisStep: 0..20`), `progressSync` (`"none" | "slide" | "series"` exclusivo en `progressBar` para llenarse en tiempo real durante la lámina —estilo Historias en barras segmentadas— o a lo largo del video completo), `speed` (`0.5..2`) y **animación de grupos** (`group.motion` vía `op: "group-motion"` o `motion` en `op: "group"`, con `stagger?: "none" | "agil" | "suave"` para elegir entre bloque rígido o cascada automática de hijos manteniendo `idle` en fase). Para animar toda una lámina de golpe usa la operación `{ "op": "choreograph", "preset": "editorial" | "dinamico" | "datos" | "limpiar", "withExit"?: true, "autoHold"?: true, "holdPace"?: "normal" | "pausado" | "presentacion", "layers"?: [...], "speed"?: 0.5..2 }` (coloca barras de progreso de marco en `step: 0`, evita `MOTION_NO_STAGGER`, distingue KPIs reales de años/numeradores y opcionalmente ajusta `holdSeconds` a la densidad de lectura). En series puedes remasterizar varios `.qroma` en una sola llamada pasando `slides[i].base: { "type": "qroma", "path": "..." }` (con `base` opcional en la raíz) conservando nombre, transición (`none`, `fade`, `push`, `wipe`, `slideUp`, `slideDown`, `zoom`, `zoomOut`, `fadeBlack`) y avance heredados salvo que los sobrescribas. En la raíz de una receta o serie —y combinable parcialmente por lámina con `slides[i].motion`, heredando los campos omitidos salvo `null`—, usa `motion: { speed?: 0.5..2, holdSeconds?: 0.5..20, autoHold?: true, holdPace?: "normal" | "pausado" | "presentacion", ambientBackground?: "none" | "breathe" | "drift" | "flow", feel?: "suave" | "agil" | "elastico", loop?: true }` para fijar el ritmo global, la pausa final de lectura (hasta `20 s`, o ajustarla automáticamente con `autoHold: true` / `holdSeconds: "auto"` / `"pausado"` / `"presentacion"` para exposiciones en MP4; tope de lámina `30 s`), el fondo vivo en degradados/auroras, el carácter de las curvas y el **bucle perfecto** (`loop: true`, que cierra exactamente en fase todas las ondas periódicas). En `qroma_componer` (`animacion: "mp4" | "webm" | "gif"`, con `calidadVideo: "ligera" | "estandar" | "alta"` en MP4/WebM para reducir ~50 % el peso en modo ligero y `porLamina: true` para exportar un clip independiente por lámina listo para carruseles deslizables) y `qroma_presentar` (`formato: "mp4" | "webm" | "gif"`, también con `calidadVideo` y `porLamina: true`), los videos se nombran con slug ASCII limpio y puedes adjuntar una pista de audio local en **MP4 (AAC-LC universal) y WebM (`A_OPUS`)** con `audio`, `volumenAudio` (`0..1`), `inicioAudio` (`0..600` s), `entradaAudio` (`0..10` s), `desvanecidoAudio` (`0..10` s) y `bucleAudio` (`true` por defecto con crossfade suave de 0.35 s), elegir música ambiental integrada 100 % offline sin copyright con forma A→A→B→A vía `audioPreset` (`"editorial" | "tecnologia" | "calma" | "dinamico" | "romantico" | "curioso" | "rewind"`, sin combinar con `audio`) y/o sumar **micro-sonidos generativos sincronizados con auto-ducking** (`audioSfx: "none" | "sutil" | "pop"`, combinables con música o solos), sin incrustarlos en el `.qroma` (y en `qroma_presentar` puedes sumar `velocidad: 0.5..2` al exportar). En el Editor, **Vista previa** permite reproducir la serie completa con música previa y micro-sonidos con auto-ducking en vivo (`Reproducir serie`), la barra de animación incluye una **Línea de tiempo** plegable por capa con arrastre de `step`, el Inspector incluye **Coreografía de animación** (con **Carácter del movimiento**, **Pausa de lectura**, **Fondo vivo** y **Bucle perfecto**), **Énfasis puntual**, **Cascada de capas** en grupos, **Animación en lote**, **Copiar/Pegar animación**, **Revelado de texto** y **Cámara en foto**, y **Video / GIF** ofrece atajos rápidos (*Reels / TikTok*, *WhatsApp ligero*, *GIF compacto*), selector de **Calidad** (`Ligero` / `Estándar` / `Alta`), entrega **Un clip por lámina (.zip)**, música integrada y micro-sonidos SFX.

---

## Referencias detalladas (lee solo lo que el encargo necesite)

Para mantener el contexto ligero, consulta únicamente los archivos relevantes de `references/` (o pide `qroma_catalogo` con `operaciones` puntuales):

- **[references/operaciones-y-series.md](references/operaciones-y-series.md)**: `base`, `palette`, unidades, todas las operaciones de `changes` (`style-word` con `underline`/`strike`, `anchor` con `textTarget`/`zone`/`edge`/`matchRotation`, `fit-container`, `connect`, grupos, `retouch`), `serie` (`shared`, `tokens`, `themePalettes`, `panoramic`, `notes`, `transition`, `autoAdvanceSeconds`) y `qroma_presentar`.
- **[references/graficas-tablas-qr.md](references/graficas-tablas-qr.md)**: gráficas paramétricas (`barChart`, `groupedBar`, `sparkline`, `multiLine`, `donutChart`, `stackedBar`, `pictogramChart`, `funnelChart`, `dumbbellChart`, `progressRing`, `waffleChart`), `timeline`, `progressBar`, `ratingStars`, `table` y `qrCode`.
- **[references/acabados-texto-fotos.md](references/acabados-texto-fotos.md)**: efectos tipográficos (`textCurve`, `textRing`, `textMarquee`, `textHollow`, `textExtrude`, degradados), tarjetas (`handDrawn`, `accentBar*`, `backdropBlur`, `shadowStyle: "halftone"`), filtros/marcos de foto (`photoPolaroid`, `photoFilm` con `filmLabel`, `duotone`, `risograph`, `photoFadeSide`), globos, conectores, papelería táctil (`waxSeal`, `washiTape` con `tapePattern`) y biblioteca de íconos.
- **[references/avisos-medicion.md](references/avisos-medicion.md)**: tabla completa de los **45 códigos de aviso** de `qroma_medir` (19 accionables + 26 `[info]`) y métricas que devuelve.

### Ejemplos de receta listos para consultar
- **Pieza moderna en blanco**: `scripts/ejemplos/pieza-moderna.json` (`palette`, `style-word` con `underline: "wavy"`, `barChart` con `patternFill` y `chartCallouts`, `progressRing`, `qrCode`, `anchor` con `textTarget: "lastLine"` + `fitWidth`, `fit-container` individual y gemelas).
- **Serie / presentación de 3 láminas**: `scripts/ejemplos/serie-presentacion.json` (`themePalettes`, `tokens` + `$numPad`/`$total`/`$progreso`, `shared` + `after: "Fondo"`, `backgroundAurora`, `dumbbellChart`, tarjeta `handDrawn`, `timeline` alternada numerada, `notes` y `transition`).
- **Adaptación simple de plantilla**: `scripts/ejemplos/audifonos.json`.
