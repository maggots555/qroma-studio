# Gráficas paramétricas, líneas de tiempo, tablas y códigos QR

Todas estas formas viven en `kind: "graphic"` (sin imagen) y se configuran en `set.design`, excepto los colores base (`color`, `ink`), tipografía (`font`, `bold`, `fontSize`) y `text` en `qrCode`.

---

## 1. Campos compartidos entre gráficas de datos

| Campo en `design` | Uso |
| --- | --- |
| `chartValues` | 2 a 12 números `>= 0` (`barChart`, `sparkline`, `donutChart`, `stackedBar`, `pictogramChart`, `funnelChart`, `waffleChart`). |
| `chartSeries` | 2 a 6 series `{ label, values, color? }` con igual número de datos (`groupedBar`, `multiLine` y 2 series en `dumbbellChart`). |
| `chartColors` | 1 a 12 colores hex individuales por barra, sector, celda o nodo. |
| `chartLabels` | 1 a 12 etiquetas (hasta 36 caracteres). |
| `chartValueLabels` | 1 a 12 textos personalizados (hasta 36 caracteres, ej. `"2 meses"`) que reemplazan la cifra visible sin alterar la escala (`barChart`, `sparkline`, `funnelChart`). |
| `chartShowValues` | Muestra valores numéricos o porcentajes sobre la gráfica (en `progressRing` muestra el complemento restante). |
| `chartFormat` | `"number"` (defecto), `"percent"` (agrega `%`) o `"currency"` (agrega `$`). |
| `chartScale` | `"linear"` (defecto) o `"log"` (`log10(1+x)`, compara órdenes de magnitud incluso con `0`) en `barChart`, `sparkline`, `groupedBar`, `multiLine` y `funnelChart`. |
| `chartDecimals` | `0`, `1` o `2` decimales fijos (si se omite, formatea automáticamente). |
| `chartCompact` | `true` (defecto) abrevia `1k`/`1M`; `false` muestra separador de miles completo (ej. `"1,000.0"`). |
| `chartPercentSpace` | `true` antepone un espacio inseparable antes de `%` (ej. `"40\u00a0%"` en estilo editorial español). |
| `chartPrefix` / `chartSuffix` | Hasta 8 caracteres antes o después de cada valor (ej. `"+"`, `" °C"`). |
| `chartLabelColor` / `chartLegendColor` | Color hex de ejes/valores y color independiente para la leyenda exterior (`donutChart`, `stackedBar`, `pictogramChart`, `waffleChart`, `dumbbellChart`). |
| `chartFontSize` | `8..64` px opcional (si se omite, se calcula según la caja). |
| `trackColor` | Color de pistas, guías o celdas vacías. |
| `chartShowGrid` / `chartShowGridLabels` | Líneas guía y etiquetas de escala (con ticks "redondos" automáticos en escala lineal). |
| `chartTickStep` | Paso explícito entre marcas del eje lineal (ej. `100` o `200`) en `barChart`, `groupedBar`, `multiLine` y `dumbbellChart`. |
| `chartRefValue` / `chartRefLabel` / `chartRefColor` | Línea horizontal de referencia/umbral (defecto `#dc2626`) en `barChart`, `sparkline`, `groupedBar` y `multiLine`. |
| `chartCallouts` | 1 a 6 anotaciones nativas `{ index, label, seriesIndex?, color?, side? }` ancladas a puntos reales en `barChart`, `sparkline` y `multiLine` (`side`: `"auto" \| "top" \| "bottom" \| "left" \| "right"`). |
| `chartHighlightIndex` | Índice `0..11` destacado con `design.endColor` (o sector separado en `donutChart`). |
| `chartFootnote` | Nota al pie o fuente editorial discreta (hasta 120 caracteres, ej. `"Fuente: INEGI 2026"`) reservada debajo de cualquier gráfica de datos. |
| `chartXTitle` / `chartYTitle` | Títulos nativos opcionales de eje X (horizontal inferior) y eje Y (rotado vertical a la izquierda, hasta 60 caracteres) en `barChart`, `groupedBar`, `sparkline`, `multiLine` y `dumbbellChart`. |

---

## 2. Catálogo de gráficas e infografías

- **`barChart`** (barras simples):
  - `chartOrientation`: `"vertical"` (defecto) o `"horizontal"` (rankings).
  - `chartMax`: límite superior explícito (`>=` al dato máximo).
  - `patternFill: true`: rayado diagonal estilo póster sobre la barra destacada (o toda la serie).
  - `frameCut`: redondeo de esquinas. Admite `chartShowGrid`, `chartShowGridLabels`, `chartTickStep`, `chartRefValue`, `chartCallouts`.
- **`groupedBar`** (barras agrupadas multi-serie):
  - Usa `chartSeries` (2..6 series), `chartLabels`, `chartScale`, `chartShowLegend` (defecto `true`), `chartShowGrid`, `chartShowGridLabels`, `chartTickStep`, `chartRefValue`.
- **`sparkline`** (tendencia simple):
  - `chartShowArea` (defecto `true`), `chartShowDots` (defecto `true`), `chartSmooth` (Bézier `true` defecto o recta `false`), `chartShowPeaks` (pastillas en máximo/mínimo si `chartShowValues` está apagado), `stroke`.
  - `chartMin`: límite inferior explícito (`<=` al menor dato) para aprovechar el alto vertical en series altas.
  - `chartXValues`: eje X proporcional estrictamente creciente (ej. `[2004, 2012, 2026]`). Admite `chartCallouts` y `chartRefValue`.
- **`multiLine`** (líneas múltiples):
  - Usa `chartSeries` (2..6 series), `chartScale`, `chartMin`, `chartXValues` (proporcional sin solape), `chartCallouts` (con `seriesIndex`), `chartShowLegend` (defecto `true`), `chartShowGrid`, `chartShowGridLabels`, `chartTickStep`, `chartRefValue`.
- **`donutChart`** (dona):
  - `arcThickness` (`8..80 %`), `angle` (`0..360°`), `chartCenterText` (hasta 24 chars), `chartCenterSubtext` (hasta 32 chars), `chartHighlightIndex`, `chartShowLegend` (defecto `false`), `chartLegendColor`. Los porcentajes suman exactamente 100 %.
- **`stackedBar`** (barra 100 % apilada):
  - `chartShowLegend` (defecto `true` cuando hay `chartLabels`; omite `"(%)"` redundante si el porcentaje ya cabe dentro del segmento).
  - `chartValueMode`: `"percent"` (defecto), `"value"` (valor real) o `"both"` (valor y porcentaje).
  - `stackedRows`: 2 a 8 filas `{ label, values }` para modo comparativo multi-fila horizontal con una sola leyenda compartida.
- **`pictogramChart`** (matriz de íconos):
  - `density`: total de íconos (`4..50`, defecto `10`), repartidos proporcionalmente a `chartValues` por método de mayor resto.
  - `pictogramShape`: `"person"` (defecto), `"circle"`, `"square"` o `"star"`. Soporta `chartColors`, `chartLabels`, `chartShowLegend`, `chartLegendColor`.
- **`funnelChart`** (embudo de conversión/retención):
  - Trapecios centrados de arriba hacia abajo con etiquetas a la izquierda y pastilla de retención entre etapas (`↓ X%`) a la derecha cuando `chartShowValues: true`.
  - Usa `chartValues`, `chartColors`, `chartLabels`, `chartValueLabels`, `chartScale`, `chartFormat`, `chartDecimals`, `chartPercentSpace`, `chartHighlightIndex`, `frameCut`.
- **`dumbbellChart`** (mancuernas / brecha):
  - Compara 2 series en `chartSeries` a través de `2..12` categorías horizontales (`chartLabels`), dibujando el puente conector y el delta (`Δ`) centrado sobre el puente cuando `chartShowValues: true` y cabe sin chocar.
  - Admite `chartMin`, `chartTickStep`, `chartShowGrid`, `chartShowGridLabels`, `chartShowLegend` (defecto `true`), `chartLegendColor`, `trackColor`.
- **`progressRing`** (anillo KPI compacto):
  - `progress` (`0..100 %`, defecto `68.5`), `arcThickness` (`8..60 %`, defecto `22`), `angle` (`0..360°`, `0°` arriba), `trackColor`, `gradientFill` + `endColor`.
  - Texto central: `chartCenterText` (por defecto el porcentaje formateado), `chartCenterSubtext`, `chartDecimals`, `chartPercentSpace`. Si `chartShowValues: true`, muestra debajo el complemento restante usando `chartLabels[1]` (defecto `"restante"`).
- **`waffleChart`** (cuadrícula editorial 10×10 = 100 celdas):
  - Rellena 100 celdas de abajo hacia arriba según `chartValues` (si no suma 100, normaliza y avisa `WAFFLE_NORMALIZED` `[info]`).
  - Soporta `chartColors`, `chartLabels`, `chartShowValues`, `chartShowLegend`, `chartLegendColor`, `trackColor`, `frameCut`.
- **`timeline`** (línea de tiempo nativa):
  - `timelineItems`: 2 a 6 hitos `{ date, title, detail?, color? }` (`date` <= 24, `title` <= 48, `detail` <= 96 chars).
  - `timelineOrientation`: `"horizontal"` (defecto) o `"vertical"`.
  - `timelineLayout` (en horizontal): `"single"` (todos abajo, defecto) o `"alternate"` (arriba y abajo para dar doble ancho de lectura).
  - `timelineNumbered: true`: amplía los nodos y muestra `1, 2, 3…` con contraste automático.
  - Usa `trackColor` para el eje, `chartFontSize` y `chartLabelColor`. Si queda apretada, `qroma_medir` avisa `TIMELINE_TIGHT` `[info]`.
- **`progressBar`** y **`ratingStars`**:
  - `progressBar`: `progress` (`0..100 %`), `segments` (`1..12` bloques estilo historias), `activeSegmentColor` (hex opcional para resaltar el segmento activo cuando `segments >= 2`), `trackColor`, `frameCut`.
  - `ratingStars`: `segments` (`1..12`, defecto `5`), `progress` (`0..100 %`, defecto `90` = `4.5 / 5`), `color` o degradado para llenas, `trackColor` para vacías y borde opcional.

---

## 3. Tabla nativa (`style: "table"`)

Editable en una sola capa dentro de `design.tableData`:
- **Estructura**: `headers` (2 a 8 textos), `rows` (1 a 12 filas con igual número de celdas).
- **Columnas**: `columnWidths?` (pesos relativos `> 0..20`), `columnAligns?` (`"left" | "center" | "right"`), `columnBold?` (booleanos), `columnFonts?` (nombres de fuente del catálogo).
- **Estilo y énfasis**:
  - `badges?`: reglas `{ match, color, ink? }` para pastillas semánticas de estado con contraste automático.
  - `cellStyles?`: estilos puntuales por celda `{ row (0..11), col (0..7), color?, ink?, bold? }`.
  - `zebra?` (defecto `true`), `autoRowHeight?` (reparte alturas proporcionalmente a los renglones envueltos respetando `\n`), `verticalAlign?` (`"top" | "middle" | "bottom"`, defecto `"middle"`).
  - `headerInk?` (hex opcional; si se omite, elige blanco u oscuro por contraste automático).
  - `highlightColumn?` (`0..7`) y `highlightRow?` (`0..11`) para destacar suavemente una columna o fila recomendada/total.
- **Colores y borde de la capa**: `color` (encabezado), `design.endColor` (fondo de filas), `design.trackColor` (líneas divisorias), `design.chartLabelColor`, `design.chartFontSize`, `design.cornerRadius` (`0..400` px) y borde exterior opcional (`badgeBorderWidth`/`Color`/`Dash`; sin borde explícito, el trazo de 1 px rodea solo el cuerpo para dejar limpias las esquinas del encabezado oscuro).
- `qroma_medir` mide cada celda y avisa `TABLE_TIGHT` `[info]` (con `truncatedCells`) si alguna se recorta o queda apretada.

---

## 4. Código QR vectorial (`style: "qrCode"`)

Grupo `Venta y servicio`. Escaneable ISO/IEC 18004 (versiones 1–10: nivel **M** hasta 213 bytes UTF-8 sin logo; nivel **H** 30 % hasta 119 bytes UTF-8 automático con logo).
- **Contenido y colores**: `text` (URL, WhatsApp o texto), `color` (módulos oscuros), `design.trackColor` (tarjeta con zona de silencio, defecto `#ffffff`), `design.frameCut` (`0..30 %`), borde/sombra opcionales.
- **Estilo y logo central**:
  - `design.qrDotStyle`: `"square"` (defecto), `"rounded"` o `"dots"`.
  - `design.qrLogoAssetId`: imagen central incrustada en `.qroma` (despeja ventana limpia sin tocar los patrones de búsqueda).
  - `design.qrLogoShape`: `"rounded"` (defecto) o `"circle"`.
  - `design.qrLogoFit`: `"contain"` (defecto, logos transparentes) o `"cover"` (fotos).
  - `design.qrLogoSize`: `12..28 %` (defecto `22 %`; `> 24 %` avisa `QR_LOGO_TOO_LARGE`).
- **Medición**: `qroma_medir` devuelve `layer.qr` (`version`, `ecLevel`, `dotStyle`, `modules`, `modulePx`, `contrastRatio`, `logo`, `scannable`).
