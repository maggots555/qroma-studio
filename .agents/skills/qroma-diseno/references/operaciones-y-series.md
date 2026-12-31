# Operaciones de receta, unidades y series (carruseles y presentaciones)

Referencia técnica para construir recetas (`receta`), series (`serie`) y presentaciones en Qroma.

---

## 1. Base y acuerdo visual (`base` y `palette`)

- **`base`** (la salida siempre se exporta como plantilla independiente):
  - Plantilla del catálogo: `{"type":"template","id":"frecuencia-studio"}` (incluye memes `meme-cara-a-cara`, `meme-antes-despues`, `meme-expectativa-realidad`, `meme-con-vineta`, `meme-del-cable`, y cartas/recuerdos `carta-portada-polaroid`, `carta-ovalo-anillo`, `carta-noche-pelicula`, `carta-tira-fotomaton`).
  - Lienzo en blanco: `{"type":"blank","width":1080,"height":1080,"color":"#f7f3eb"}` (`color` opcional para la capa `"Fondo"` ya incluida; defecto `#ffffff`).
  - Archivo existente: `{"type":"qroma","path":"mi diseño.qroma"}` (usa el objeto `base` que devuelve `qroma_abrir`).
- **`palette`** (opcional): `colors` (2 a 8 hex; prefiere 3 a 5 principales y reserva los extra para neutros o pasteles de apoyo) y `fonts` (1 a 4 fuentes del catálogo). Pasar `null` lo quita; omitirlo lo conserva.
- **`size`** (opcional): `{ width, height }` en píxeles para redimensionar la base.

---

## 2. Unidades y campos base de capa

| Concepto | Campos y reglas |
| --- | --- |
| Posición y tamaño | `x`, `y`, `width`, `height` y `fontSize` en píxeles del diseño. |
| Rotación y ángulo | `rotation` y `design.angle` en grados. Por defecto el giro sale de `top-left`; pasa `pivot: "center"` (o `top`, `top-right`, `left`, `right`, `bottom-left`, `bottom`, `bottom-right`) en `add`/`edit`, o usa la operación `rotate` (defecto `center`) para girar sin desplazar ese punto. |
| Factores y sombras | `opacity`, `focusX`, `focusY`, `contactShadow` (sombra de apoyo bajo fotos) y `shapeShadow` (sombra corta en fotos, distintivos o formas rellenas) van de `0` a `1` (un entero `2..100` se lee como porcentaje donde aplica). |
| Pintura y mezcla | `ink` para tinta de texto o tramas; `color` para rellenos. `blend`: `multiply`, `screen` u `overlay` (no usar en `background`). |
| Recorte a marco | `clipTo` (en `add`/`edit`, dentro de `set`): nombre exacto o `{ "id": "..." }` de un marco (`text` como máscara tipográfica —recto, con `style-word` o curvo—, `plain` con `frameCut`, `circle`, globo o forma rellena) o `null` para quitarlo. Respeta `flip`/`flipY` y descuenta `badgeBorderWidth`. |

---

## 3. Operaciones de `changes`

Aplica los cambios en orden. Referencia capas existentes por nombre exacto o `{ "id": "id-de-la-capa" }` si hay nombres repetidos.

### Alta, edición, orden y rotación
- **`add`**: requiere `kind`, `name`, `set`. Opcional: `before` o `after` (nombre exacto o `{ "id": "..." }`) y `pivot` si `set.rotation !== 0`.
- **`edit`**: requiere `layer` y `set` (combina `set.design` y `set.connector` de forma parcial; incluye `locked: false` si la capa está bloqueada) y `pivot` opcional al cambiar `rotation`.
- **`remove`**: elimina `layer`.
- **`move`**: reordena `layer` por índice `index` desde `0` (de atrás hacia delante).
- **`rotate`**: gira `layer` a `angle` (grados) manteniendo fijo `pivot` (`center` por defecto, o cualquier esquina/borde). Con `relative: true` suma `angle` al giro actual.

### Formato por palabra (`style-word`)
Destaca palabras, frases consecutivas o renglones completos en `text` o `badge` sin imagen (útil también para tarjetas de título + detalle en una sola capa).
- **Selector**: `layer` + uno de:
  - `index` (índice de palabra desde `0`)
  - `match` (palabra o frase consecutiva) + `occurrence` opcional (desde `1`)
  - `line` (renglón escrito separado por `\n`, desde `0`)
- **`set`**:
  - `ink` (hex), `bold` (bool), `italic` (`true` / `false` / `null` para heredar), `fontSize` (px)
  - `highlight` (hex o `null`; palabras consecutivas con el mismo color se fusionan en una sola pastilla continua)
  - `shadowColor` (hex, `"none"` o `null`)
  - `underline` (`"solid"` línea recta, `"wavy"` ondulado o `"marker"` trazo de marcador detrás) + `underlineColor` (hex opcional; si se omite, `solid`/`wavy` heredan tinta y `marker` usa `#facc15` en tintas oscuras/saturadas)
  - `strike` (`true` tacha la palabra con línea horizontal central)
- **`set: null`** restaura el formato general de la capa.

### Alineación, distribución y transformación múltiple
> **Regla**: `align`, `distribute` y `transform-layers` fallan si alguna capa está bloqueada. Acomoda primero y bloquea después.

- **`align`**: `layers`, `axis` (`"x"` | `"y"`) y `fraction` (`0`, `0.5` o `1`).
- **`distribute`**: reparte espacio entre 3+ capas, o usa separación fija `gap` (px) con 2+ capas.
- **`stack`**: apila 2+ capas en orden en un eje (`"x"` | `"y"`) con separación fija `gap` (px, defecto `16`) y alineación perpendicular opcional (`"start"` | `"center"` | `"end"` respecto a la primera capa).
- **`transform-layers`**: mueve (`x`, `y`), escala (`scale`) o gira rígidamente (`angle` en grados sobre `pivot`, defecto `center`) 2+ capas seleccionadas sin crear un grupo.

### Anclaje preciso (`anchor`)
Coloca `layer` respecto a `to` (no guarda vínculo dinámico).
- **Selectores opcionales sobre `to`** (usa como máximo uno):
  - En texto/distintivo: `word` (índice desde `0`), `match` (+ `occurrence` opcional), `line` (renglón desde `0`) o `textTarget` (`"ink"` área real pintada de todas las palabras sin aire de caja, o `"lastLine"` último renglón dibujado —ideal para `handUnderline` con `fitWidth: true`).
  - En formas o recortes compuestos con `place: "inside"`: `zone` (`main`/`stub` en `ticket`; `window`/`caption` en `polaroidFrame`, `photoPolaroid` o `studio-marco-instantaneo`).
- **Posición**:
  - `side`: `left`, `right`, `top`, `bottom`, `center` (`center` solo con `place: "inside"`).
  - `place`: `outside` (defecto), `edge` (centra la capa justo sobre el borde —ideal para cintas `tapeStrip`/`washiTape`/`studio-cinta-adhesiva`, sellos o insignias) o `inside`.
  - `gap` (px, defecto `0`): en `outside`/`edge` puede ser negativo para acercar o traslapar (p. ej. subrayado pegado al texto); en `inside` debe ser `>= 0`.
  - `fit: true` (solo con `inside` + `center`): ajusta `width` y `height` al interior descontando `gap`.
  - `fitWidth: true`: iguala `width` al ancho exacto de la referencia conservando `height` (no combinar con `fit`).
  - `matchRotation: true`: hereda el ángulo de `to` y calcula el anclaje en su marco inclinado (ideal para pies de Polaroid, notas adhesivas y cintas).
  - `offsetX` / `offsetY`: desfase fino opcional en px tras anclar.
- **Cajas interiores automáticas (`place: "inside"`)**: usa el `contentBox` seguro (o `contentZones[zone]`) respetando `flip`/`flipY` en globos, rectángulos `plain`, distintivos, formas contenedor (`circle`, `seal`, `hexagon`, `diamond`, `star`, `heart`, `triangle`, `ribbon`, `priceTag`, `ticket`, `tapeStrip`, `polaroidFrame`, `arch`, `handCircle`, `blobSoft`, `blobPebble`, `blobWave`, `waxSeal`, `washiTape`) y los 7 recortes escribibles (`studio-garabato-alto-letrero`, `studio-garabato-monito-plan`, `studio-nota-adhesiva`, `studio-hoja-papel-cuadriculado`, `studio-papel-rasgado`, `studio-sello-lacre`, `studio-marco-instantaneo`).

### Ajuste de contenedores (`fit-container`)
- Individual: ajusta el alto (o ancho y alto con `axis: "both"`) de una tarjeta rectangular `plain` o un globo (`layer`, con `layers` opcional) y `padding` opcional (`0..400` px).
- Tarjetas gemelas: pasa `containers: ["Tarjeta A", "Tarjeta B"]` (nombres o `{ "id": "..." }` de las tarjetas), `match` (`"height"` defecto, `"width"` o `"both"`) y `align` (`"top"` defecto, `"center"` o `"bottom"`) para ajustarlas e igualarlas juntas.

### Conectores (`connect`)
- Fija `end: "start" | "end"` de un `connector` a otra capa `to` con:
  - `side`: `"auto"` (defecto), `"top"`, `"right"`, `"bottom"`, `"left"`, `"center"`, **o**
  - `x`/`y` (`0..1`): p. ej. `x: 0.25, y: 1` y `x: 0.75, y: 1` separan dos flechas saliendo del borde inferior de una misma tarjeta en árboles. Coordenadas interiores `0.01..0.99` crean una llamada (*callout*) dentro de una foto o forma que sigue a la capa, no dispara `CONNECTOR_CROSSING` y se mantiene fija cuando `avoidObstacles: true` optimiza el otro extremo.
- Opcionales: `gap` (`0..200` px hacia afuera) y `avoidObstacles: true` (elige automáticamente los puertos de borde con mayor despeje libre).
- Sin `to`: deja el extremo libre en `x`/`y` en píxeles del diseño (un extremo libre apuntando al interior de una capa sin atravesarla tampoco dispara `CONNECTOR_CROSSING`).

### Coreografía automática (`choreograph`)
Asigna entradas, escalonamiento (`step`), `dataReveal`, `countUp`, `idle` y salidas opcionales a las capas visibles en un solo paso (misma lógica que el acordeón **Coreografía de animación** del Inspector):
- **`preset`**: `"editorial"` (arriba→abajo suave, `fadeUp`, `drawStroke`, `dataReveal` y `countUp` en KPI), `"dinamico"` (entradas direccionales alternas, `popScale` y `float` en recortes), `"datos"` (titular inmediato `step: 0`, protagonismo a gráficas/tablas/KPI y textos secundarios en `fade`) o `"limpiar"` (quita `motion` de las capas afectadas).
- Opcionales: `withExit: true` (agrega salidas limpias al cierre de la lámina), `layers` (subconjunto de nombres o `{ "id": "..." }` sin incluir el fondo) y `speed` (`0.5..2`).

### Grupos y retoque
- **Grupos**:
  - `group`: agrupa `layers` bajo `name` (opcional `motion` para animar el grupo como pieza rígida o en cascada con `stagger: "none" | "agil" | "suave"`).
  - `group-motion`: asigna o quita (`motion: null`) animación de grupo (`entrance` sin `drawStroke`, `step`, `stagger?: "none" | "agil" | "suave"`, `idle` sin `marquee`, `exit`, `speed`) sobre un grupo existente (`group`).
  - `rename-group`: renombra `group` a `name`.
  - `ungroup`: disuelve `group`.
  - `transform-group`: mueve (`x`, `y`), escala (`scale`) o gira rígidamente (`angle` sobre `pivot`, defecto `center`) sin desalinear capas.
  - `duplicate-group`: clona `group` (opcional `name`, `x`, `y`, `scale`, `angle`, `pivot`).
  - `insert-group`: copia un grupo de una plantilla del catálogo (`template`, `group`, con `name`, `x`, `y`, `scale`, `angle`, `pivot` opcionales).
- **Retoque (`retouch`)**:
  - Recibe `layer` (foto) y `actions`:
    - `clear-light` (`tolerance`): quita fondo claro conectado al borde (nunca en fotos con `background: "dark"` o `"transparent"`).
    - `brush` (`mode: "erase" | "restore"`, `diameter` en px de máscara, `points` con `x`/`y` de `0` a `1`).
  - El `.qroma` conserva foto y máscara por separado.

---

## 4. Series (carruseles y presentaciones de 2 a 12 láminas)

Envía `serie` en lugar de `receta` a `qroma_medir` y `qroma_componer`:

```json
{
  "name": "mi-serie",
  "base": { "type": "blank", "width": 1080, "height": 1350, "color": "#f7f3eb" },
  "palette": { "colors": ["#18181b", "#f7f3eb", "#e11d48"], "fonts": ["Bricolage Grotesque", "Inter Variable"] },
  "themePalettes": { "dark": { "colors": ["..."], "fonts": ["..."] }, "light": { "colors": ["..."], "fonts": ["..."] } },
  "tokens": { "accent": "#e11d48" },
  "transition": "fade",
  "autoAdvanceSeconds": 6,
  "shared": [],
  "panoramic": [],
  "stripPreview": false,
  "slides": [
    {
      "name": "Portada",
      "theme": "dark",
      "tokens": {},
      "palette": null,
      "paletteExtend": ["#38bdf8"],
      "notes": "Guion del orador (hasta 4000 caracteres)",
      "transition": "push",
      "autoAdvanceSeconds": 8,
      "changes": []
    }
  ]
}
```

### Reglas clave de `serie`
- **`shared` y orden de fondos**: `shared` arma una sola vez las capas comunes (tramas, `progressBar`, encabezado y pie). **Cuando una lámina agregue fondos, degradados, mallas (`techGrid`) o marcas de agua dentro de `slides[].changes`, usa `after: "Fondo"`** para que queden detrás de los encabezados, contadores y barra de progreso de `shared`.
- **Paletas por lámina**: cada lámina hereda `palette` (o `themePalettes[theme]` si aplica), puede definir su propia `palette` (o `null` para quitar el acuerdo) o usar `paletteExtend` (1 a 4 hex o `"$tokens"` extra sin duplicar la paleta completa).
- **`tokens` y `theme` (`"dark"` | `"light"`)**: resuelven `"$nombre"` dentro de `shared`, `panoramic` y `slides[].changes`, incluso interpolados en frases (`"$numPad / $total"` → `"02 / 12"`, `progress: "$progreso"`). Prioridad: automáticos (`num`, `numPad`, `total`, `progreso`) < preset `theme` < `tokens` de serie < `tokens` de lámina.
- **`panoramic` y `stripPreview`**: `panoramic` coloca capas continuas en coordenadas de tira completa (`0 .. ancho * láminas`) y las proyecta en cada lámina desplazando `x` (con holgura si llevan rotación). Con `stripPreview: true`, la hoja de contacto de `qroma_medir` une las láminas borde con borde sin márgenes.
- **Notas del orador y enlaces clicables**: `notes` (hasta 4000 caracteres por lámina) se guarda en cada `.qroma`, se exporta al `.pptx` y hace que `qroma_medir` devuelva `speakingTime` total y por lámina (`words`, `seconds`, `formatted` a `130 pal./min`). Al exportar a **PDF o `.pptx`**, los `qrCode` con URL válida (`https:`, `http:`, `mailto:`, `tel:`) y las capas de texto/distintivo no decorativas con una única URL explícita se incrustan automáticamente como enlaces clicables (`/Annot /Link` en PDF, `<a:hlinkClick>` en PPTX). El PDF incluye además marcadores navegables (`/Outlines`) con el nombre de cada lámina.
- **Remasterización en serie desde `.qroma` (`slides[i].base`)**: cada lámina puede declarar su propio `base: { "type": "qroma", "path": "..." }` (y omitir `base` en la raíz de la serie si todas las láminas traen el suyo). Si la lámina no sobrescribe `name`, `transition`, `autoAdvanceSeconds`, `motion`, `palette` ni `notes`, conserva intactos los metadatos del `.qroma` original. Combínalo con `directorio` + `actualizar: true` y `animacion: "mp4"` para remasterizar y exportar el video en una sola llamada.
- **Transiciones, ritmo, fondo vivo y avance**: `transition` (`"none"` | `"fade"` | `"push"` | `"wipe"` | `"slideUp"` | `"slideDown"` | `"zoom"` | `"zoomOut"` | `"fadeBlack"`), `autoAdvanceSeconds` y `motion` (`{ speed?: 0.5..2, holdSeconds?: 0.5..20, autoHold?: true, holdPace?: "normal" | "pausado" | "presentacion", ambientBackground?: "none" | "breathe" | "drift" | "flow", feel?: "suave" | "agil" | "elastico" }`) pueden fijarse a nivel de serie; `slides[i].motion` hace mezcla parcial sobre el `motion` de la serie (conserva `speed`/`feel` heredados salvo los campos que sobrescribas, y `null` lo restablece). En capas encima del fondo, `set.motion` admite `entrance` (`fade`, `fadeUp/Down/Left/Right`, `popScale`, `zoomIn`, `bounceIn`, `tiltIn`, `wipeLeft`, `wipeRight`, `wipeUp`, `wipeDown`, `blurIn`, `drawStroke`), `exit` (`fade`, `fadeUp/Down/Left/Right`, `popScale`, `tiltOut`, `zoomOut`, `blurOut`), `step`, `dataReveal`, `countUp`, `textReveal` (`"words"` | `"lines"` | `"highlight"` | `"maskUp"` | `"typewriter"` con cursor fino), `camera` (`"zoomIn"` | `"zoomOut"` | `"panLeft"` | `"panRight"` | `"panUp"` | `"panDown"` | `"zoomPan"` en fotos), `idle` (`"float"` | `"pulse"` | `"sway"` | `"spinSlow"` | `"shimmer"` | `"nudge"` | `"marquee"` exclusivo en `textMarquee`) y `speed`.

---

## 5. Iteración rápida en disco y `qroma_presentar`

- Guarda el `.json` temporal de la receta o serie fuera del repositorio (en la carpeta temporal del sistema, p. ej. `/tmp` o `%TEMP%`) y pasa `archivo: "<ruta-absoluta.json>"` a `qroma_medir` y `qroma_componer` (evita reenviar el JSON entero en cada iteración; usa ruta absoluta en MCP).
- **Láminas puntuales**: pasa `laminas: [4]` (o `--laminas 2,4` en consola) para medir o re-exportar solo esas láminas conservando su numeración (`04-...`).
- **Carpeta de salida y reemplazo en sitio**: omite `directorio` por defecto en `qroma_componer` para guardar en Descargas del sistema (con respaldo automático en temporal si Descargas no está disponible) sin escribir dentro del proyecto. Combina `directorio` + `actualizar: true` (o `--actualizar`) solo para sobrescribir directamente en una carpeta existente (p. ej. la recién creada en Descargas) sin crear subcarpetas nuevas. Si además pasas `laminas` junto con `formato: "pdf" | "pptx" | "ambos"`, tras actualizar esas láminas re-empaqueta automáticamente el PDF/PPTX completo con todos los `.qroma` de la carpeta.
- **Exportar presentación y video con audio opcional**:
  - Directo en `qroma_componer`: `formato: "pdf" | "pptx" | "ambos"` y/o `animacion: "mp4" | "webm" | "gif"`, más `calidad` (`60..100`, defecto `92`), `imagenPptx` (`"jpeg"` | `"png"`), `transicion` (`"none"` | `"fade"` | `"push"` | `"wipe"` | `"slideUp"` | `"slideDown"` | `"zoom"` | `"zoomOut"` | `"fadeBlack"`), `fps`, `ladoMaximoAnimacion` y pista de audio opcional en MP4/WebM (`audio`, `volumenAudio: 0..1`, `inicioAudio: 0..600`, `entradaAudio: 0..10`, `desvanecidoAudio: 0..10`, `bucleAudio: true|false` con crossfade de `0.35 s`; o música ambiental integrada sin copyright vía `audioPreset: "editorial" | "tecnologia" | "calma" | "dinamico" | "romantico" | "curioso" | "rewind"`, sin combinar con `audio`).
  - Re-empaquetar sin volver a renderizar o unir tandas de más de 12 láminas (hasta 100 `.qroma`): llama **`qroma_presentar`** con `directorio` o `archivos`, `formato` (`"pdf" | "pptx" | "ambos" | "mp4" | "webm" | "gif"`), y opcionalmente `orden` (`"auto"` | `"serie"` | `"archivo"` | `"explicito"`), `titulo`, `salida`, `calidad`, `imagenPptx`, `transicion` (si se omite, respeta la transición guardada en cada `.qroma`), `fps`, `ladoMaximoAnimacion`, `velocidad` (`0.5..2` en video/GIF) y `audio`/`audioPreset`/`volumenAudio`/`inicioAudio`/`entradaAudio`/`desvanecidoAudio`/`bucleAudio` (en MP4/WebM).
