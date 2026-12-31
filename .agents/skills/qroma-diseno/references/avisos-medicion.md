# Medición y los 49 códigos de aviso (`qroma_medir`)

`qroma_medir` devuelve siempre los avisos primero, ordenando los **19 accionables** antes que los **30 informativos (`[info]`)**. En series, los `PALETTE_*` repetidos de capas `shared` se agrupan en `sharedWarnings`.

---

## 1. Datos clave que devuelve `qroma_medir`

- **Rejilla editorial**: `safeArea.layoutGrid` (`columns: 12`, `gutter`, `columnWidth`, `area`) para alinear columnas y tarjetas con exactitud.
- **Texto**: renglones, tamaño de letra dibujado y caja de cada palabra (`text.words` con `x`, `y`, `width`, `height`; se omite con `compacto: true`).
- **Recortes y contenedores**: `opaqueBounds` en píxeles del anuncio (recortes transparentes), `contentBox`, `contentZones` y `innerMargins` (en tarjetas `plain` con contenido).
- **Fotos**: `photo` (`naturalWidth`, `naturalHeight`, `aspectRatio`, `renderedWidth`, `renderedHeight`, `scaleFactor`, `visibleAreaPercent`, `croppedPercent`, `dominantColors`, `keepZones`).
- **Conectores, líneas y QR**: `connector.route`, `connector.points` y `connector.controlPoints` (en `curve`); `ruleLine.strokeWidth` en px; `qr` (`version`, `ecLevel`, `dotStyle`, `modules`, `modulePx`, `contrastRatio`, `logo`, `scannable`).
- **Series con `notes`**: `speakingTime` total y por lámina (`words`, `seconds`, `formatted` a `130 pal./min`).

---

## 2. Los 49 códigos de aviso

### Texto y tipografía (9)
| Código | Nivel | Qué detecta y qué devuelve |
| --- | --- | --- |
| `TEXT_SHRUNK` | Accionable | El texto se encogió para caber (`cause`: `"height" \| "width" \| "wrap"`, `drawnLines`, `requestedLines`, `recommendedFontSize`, `recommendedBox`, `recommendedSameLinesBox`, `recommendedBubble`). |
| `TEXT_CLIPPED` | Accionable | Texto recortado fuera de su caja. |
| `WORD_BROKEN` | Accionable | Palabra partida a mitad de carácter (`word`, `text`, `parts`). |
| `HIGHLIGHT_SPLIT` | Accionable | Pastilla continua de `highlight` partida entre renglones (`highlight`, `words`, `text`, `parts`, `lines`). |
| `MISSING_GLYPH` | Accionable | Caracteres fuera de las WOFF2 y `Qroma Symbols`. |
| `ORPHAN_WORD` | `[info]` | Palabra corta sola en el último renglón. |
| `DETACHED_UNIT` | `[info]` | Número separado de su unidad o puntuación suelta (`suggestion` con `\u00a0`). |
| `UNBALANCED_LINES` | `[info]` | Último renglón de 2+ palabras demasiado corto (sugiere `design.textBalance: true`). |
| `LINE_GLYPH_COLLISION` | `[info]` | Acentos en mayúsculas o descendentes muy pegados entre renglones (`gapPx`, `currentLeading`, `recommendedLeading`). |

### Legibilidad, cobertura y validación de estilo (6)
| Código | Nivel | Qué detecta y qué devuelve |
| --- | --- | --- |
| `LOW_CONTRAST` | Accionable | Contraste WCAG bajo (`ratio`, `minimum`, `fontSize`, `bold`, atajos opcionales `largeTextFontSize`, `largeTextWithBold`, `recommendedOpacity`, `hint`; si trae `word`, falla esa palabra). |
| `TEXT_COVERED` | Accionable | Otra capa cubre texto legible (`cover`, `word`; respeta máscaras curvas y cajas giradas). |
| `LOGO_COVERED` | Accionable | Capa encima de un logo (`cover`, `coveredPercent`). |
| `OUTSIDE_SAFE_AREA` | Accionable | Capa fuera de márgenes de seguridad (indica píxeles que cruzan). |
| `WRONG_PAINT_FIELD` | Accionable | Un gráfico recibió `color` en vez de `ink` o viceversa (`style`, `sentField`, `expectedField`, `ignoredValue`, `hint`). |
| `UNKNOWN_STYLE` | Accionable | Estilo que no pertenece a su `kind`, ej. `brandShield` en `graphic` en vez de `logo` (`kind`, `style`, `expectedKind`, `hint`). |

### Contenedores, globos, recortes y conectores (9)
| Código | Nivel | Qué detecta y qué devuelve |
| --- | --- | --- |
| `CONTAINER_EMPTY_SPACE` | `[info]` | Altura vacía excesiva en tarjeta o globo (`recommendedHeight`; omite tarjetas gemelas igualadas). |
| `BUBBLE_OVERLAP` | `[info]` | Cola o cuerpo de globo sobre `opaqueBounds` de un recorte (`target`, `part`, `overlapPx`, `suggestedShift`). |
| `BUBBLE_TEXT_EDGE` | `[info]` | Texto manual en globo que rebasa su `contentBox` (`target`, `overflowPx`, `suggestedBox`, `recommendedFontSize`). |
| `CONNECTOR_CROSSING` | `[info]` | Conector cruza una capa intermedia o roza su caja (`crossed`, `relation`: `"obstacle" \| "endpoint"`, `penetrationPx`, `suggested`). |
| `CONNECTOR_LABEL_TIGHT` | `[info]` | Etiqueta de conector invadiendo extremo u obstáculo (`target`, `relation`, `overlapPx`, `hint`). |
| `CUTOUT_CONTENT_OVERFLOW` | `[info]` | Contenido fuera del `contentBox`/`contentZones` de un recorte escribible o forma contenedor (`waxSeal`, `washiTape`, `ticket`, etc.; incluye `recommendedFontSize` en texto y se silencia con `design.decorative: true` en texto o gráficos sin imagen cuando el cruce es intencional). |
| `CUTOUT_TEXT_PROXIMITY` | `[info]` | Recorte transparente muy pegado a texto. |
| `DECORATION_OVERLAP` | `[info]` | Garabatos o adornos traslapados entre sí. |
| `DECORATION_BEHIND_TEXT` | `[info]` | Recorte transparente o forma decorativa cruzando detrás de texto legible. |

### Fotos, retoque y ritmo de serie (8)
| Código | Nivel | Qué detecta y qué devuelve |
| --- | --- | --- |
| `CLEAR_LIGHT_ON_DARK` | Accionable | Se usó `clear-light` en una foto con fondo `dark` (nombra la capa; para fondos oscuros o complejos usa `retouch` con `op: "remove-bg"`). |
| `PHOTO_ZONE_CROPPED` | Accionable | Zona protegida (`photoKeepZones`) recortada por encuadre/marco. |
| `PHOTO_ZONE_COVERED` | Accionable | Zona protegida tapada por capa superior (respeta máscaras curvas reales). |
| `PHOTO_ZONE_CAMERA_CROP` | `[info]` | Movimiento de cámara Ken Burns (`camera`/`cameraIntensity`) recorta una zona protegida (`minVisiblePercent`, `worstProgress`; sugiere `cameraIntensity: "subtle"` o ajustar `focusX`/`focusY`). |
| `PHOTO_HEAVY_CROP` | `[info]` | Recorte fuerte de la foto (`croppedPercent >= 45`). |
| `PHOTO_LOW_RES` | `[info]` | Foto escalada por encima de su resolución natural (`scaleFactor > 1.5`). |
| `PHOTO_TONE_OUTLIER` | `[info]` | Foto de una serie fuera de brillo, calidez o saturación (`dimension`, `recommendedFilter`). |
| `SERIES_LAYOUT_REPEAT` | `[info]` | 3+ láminas seguidas repitiendo el mismo marco y alineación horizontal. |

### Gráficas, línea de tiempo, tabla y códigos QR (12)
| Código | Nivel | Qué detecta y qué devuelve |
| --- | --- | --- |
| `CHART_REF_LABEL_OVERLAP` | Accionable | Etiqueta de línea de referencia tapando un valor o etiqueta de eje. |
| `CHART_REF_LINE_VALUE_OVERLAP` | `[info]` | Línea de referencia cruzando un valor. |
| `CHART_VALUE_LABEL_OVERLAP` | `[info]` | Valores o etiquetas de gráfica chocando entre sí. |
| `CHART_CALLOUT_OVERLAP` | `[info]` | Pastilla de `chartCallouts` chocando con valores, etiquetas u otro callout. |
| `WAFFLE_NORMALIZED` | `[info]` | `chartValues` de `waffleChart` no suma 100 y se reescaló a 100 celdas (`sum`, `normalizedTo`). |
| `TIMELINE_TIGHT` | `[info]` | Hitos de `timeline` en columnas/filas demasiado estrechas (`orientation`, `itemCount`, `slotPx`, `hint`). |
| `TABLE_TIGHT` | `[info]` | Celdas de `table` recortadas o apretadas (`truncatedCells`). |
| `QR_LOW_CONTRAST` | Accionable | Contraste insuficiente entre módulos y fondo del QR. |
| `QR_TOO_SMALL` | Accionable | Módulos del QR demasiado pequeños para escanear con fiabilidad. |
| `QR_TRUNCATED` | Accionable | Texto excede la capacidad UTF-8 de versión 10 para el nivel de corrección activo. |
| `QR_LOGO_TOO_LARGE` | Accionable | `qrLogoSize > 24 %` compromete la lectura del QR. |
| `QR_DEFAULT_TEXT` | `[info]` | `qrCode` sin `text` propio (codifica el enlace de ejemplo). |

### Acuerdo visual (2)
| Código | Nivel | Qué detecta y qué devuelve |
| --- | --- | --- |
| `PALETTE_COLOR` | `[info]` | Color fuera de `palette.colors` (acepta exactos, tintes pastel claros, sombras oscuras semánticas y tintes/sombras cercanos de la misma familia). |
| `PALETTE_FONT` | `[info]` | Fuente fuera de `palette.fonts`. |

### Animación y ritmo de lectura (3)
| Código | Nivel | Qué detecta y qué devuelve |
| --- | --- | --- |
| `MOTION_HIDDEN_LAYER` | `[info]` | Capa oculta que conserva metadatos `motion` no visibles al exportar. |
| `MOTION_NO_STAGGER` | `[info]` | 3+ capas de contenido entran simultáneamente en `step: 0` (`count`); excluye capas comunes `shared` y marco editorial (`progressBar`, encabezados/pies discretos y líneas de borde). |
| `MOTION_HOLD_TIGHT` | `[info]` | Pausa final `holdSeconds` demasiado corta para el texto y gráficas visibles (`visibleWords`, `recommendedHoldSeconds`, hasta `20 s`). |
