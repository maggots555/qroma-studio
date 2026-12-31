# Acabados de texto, tarjetas, fotos, globos, conectores e íconos

Referencia de propiedades en `design`, estilos especiales y catálogos de formas/recortes.

---

## 1. Tipografía y texto (`kind: "text"` o `"badge"` sin imagen)

- **Ritmo y caja**: `tracking`, `leading`, `verticalAlign` (`top`, `middle`, `bottom`), `textBalance: true` (equilibra saltos automáticos sin aumentar líneas; respeta `\n` escritos).
- **Texto monumental / marca de agua**: `decorative: true` en `text` sin imagen omite `LOW_CONTRAST`, `TEXT_COVERED` y `OUTSIDE_SAFE_AREA`, conservando `TEXT_SHRUNK`, `TEXT_CLIPPED` y `MISSING_GLYPH`.
- **Texto curvo, circular y repetido**:
  - `textCurve`: `-100..100 %` (positivos en bóveda hacia arriba, negativos en sonrisa hacia abajo, `0` recto).
  - `style: "textRing"` (`kind: "text"` sin imagen): sello tipográfico 360° con `design.angle` (`0..360°` de inicio), `design.textRingShape` (`"circle"` defecto o `"ellipse"` adaptado a `width × height` por longitud de arco), `design.textRingRepeat: true` (repite la frase con separador `•`), `design.textRingUprightBottom: true` (lee derecha la mitad inferior sin partir frases repetidas) y `contentBox` central elíptico/cuadrado.
  - `style: "textMarquee"` (`kind: "text"` sin imagen): banda tipográfica repetida recortada al ancho de la caja.
- **Contorno, hueco, pastilla y sombra 3D**:
  - `textOutlineWidth` (`0..64` px) + `textOutlineColor`.
  - `textHollow: true`: solo contorno sin relleno interior (hereda `ink` si no se fija `textOutlineColor`).
  - `textHighlightColor` + `textHighlightOpacity` (`0..1`, pastilla por renglón).
  - `textShadowOpacity` (`0..1`), `textShadowColor`, `textShadowOffsetX` / `textShadowOffsetY` (`-80..80` px), `shadowStyle` (`soft` defecto o `hard` estilo cómic/neo-brutalista).
  - `textExtrude: true`: extrusión 3D continua a lo largo del vector de desplazamiento (compatible con texto recto, `style-word`, `textCurve`/`textRing`/`textMarquee`, distintivos y logos tipográficos).
- **Degradado en texto**: `gradientFill: true` + `endColor` + `angle` (grados) en `kind: "text"` sin imagen; va de `ink` a `endColor` (las palabras con `ink` propio en `style-word` conservan su color sólido; `qroma_medir` verifica contraste WCAG a lo largo del degradado).
- **Fuentes destacadas**: impacto (`Anton`), cómic (`Bangers`), manuscrita (`Caveat`, pesos 400 y 700), además de símbolos en `Qroma Symbols` / `Qroma Symbols 2` (consulta `fuentes.symbols` en `qroma_catalogo`).

---

## 2. Tarjetas, distintivos, fondos y formas vectoriales

- **Esquinas y relleno interior**:
  - `padding` (`0..400` px en `badge` y rectángulos `plain` sin imagen, descontando `badgeBorderWidth`).
  - `frameCut` (`1..50 %` proporcional al lado corto en fotos, `plain`, `progressBar`, `qrCode` hasta `30 %` y distintivos `plain`).
  - `cornerRadius` (`0..400` px fijos en rectángulos `plain`, tablas `table`, distintivos `plain` sin imagen y fotos `photoRounded` —**no en `badgeSquare`**; **para pastillas tipo pill usa `400`, no `999`**; manda sobre `frameCut` y se acota a la mitad del lado más corto).
- **Franja de acento** (tarjetas `plain` sin imagen): `accentBarSide` (`"top" | "left" | "right" | "bottom"`), `accentBarWidth` (`1..32` px, defecto `4`), `accentBarColor` y `accentBarEndColor` (degradado opcional a lo largo del borde, recortado al radio de esquina).
- **Contorno hecho a mano**: `design.handDrawn: true` en rectángulos `plain` y distintivos `plain`/`badgeSquare` sin imagen (trazo orgánico determinista por capa).
- **Degradados y fondos aurora**:
  - `gradientFill: true` + `endColor` (+ `middleColor` en `gradientTrio`) + `angle` (grados).
  - En `background`, `style: "backgroundAurora"` dibuja una malla multicolor orgánica en una sola capa con `color` (base), `middleColor`, `endColor`, `angle` (`0..360°`, defecto `45°`; gira en sentido horario: `0°` sitúa el foco principal `endColor` abajo-derecha, `45°` abajo, `90°` abajo-izquierda, `180°` arriba-izquierda y `270°` arriba-derecha) y `balance` (`10..90 %`, defecto `55 %`).
- **Desenfoque y vidrio esmerilado**:
  - `blur` (`0..120` px) en formas gráficas sin imagen (excepto conectores) y fotos —halos ambientales, aurora/mesh o profundidad de campo.
  - `backdropBlur` (`0..60` px) en rectángulos `plain`, globos, formas cerradas rellenas y distintivos `plain`/`badgeSquare` sin imagen —desenfoca al 100 % lo dibujado detrás mientras `opacity` regula el tinte encima (*glassmorphism*).
- **Borde y sombra**:
  - `badgeBorderWidth` (`0..16` px) + `badgeBorderColor` + `badgeBorderEndColor` (trazo degradado lineal usando `design.angle`, `45°` defecto, ideal para *glass border*) + `badgeBorderDash` (`solid`, `dashed`, `dotted`).
  - `shapeShadow` (`0..1`), `shapeShadowColor`, `shadowStyle` (`soft`, `hard` o `halftone` semitono de puntos cómic en placas rectangulares).
- **Espejo**: `flip: true` (horizontal) y `flipY: true` (vertical) en fotos, diagonales y formas vectoriales.

---

## 3. Fotos y recortes transparentes

- **Encuadre y recortes transparentes**:
  - Para recortes transparentes (memes, garabatos, collage) usa `fit: "contain"`: con `photoZoom: 1` conservas el margen original y la proporción 1:1 de `opaqueBounds`; con el `crop.photoZoom` sugerido de la ficha llenas la caja sin aire vacío. Si la ficha informa `darkOutline: true` (trazo exterior oscuro) y lo colocas sobre un fondo oscuro, aplica `photoStickerWidth` (`8–12 px`) con `photoStickerColor` claro (p. ej. `#f8f4ec`) o una tarjeta clara detrás.
  - Nunca apliques `clear-light` si `background` es `dark` o `transparent`.
- **Filtros y tono**:
  - `photoFilter`: `none`, `bw`, `warm`, `cool`, `contrast`, `warmFilm`, `pastelInstant`, `editorialMatte`, `duotone` (sombras en `photoOverlayColor`, luces en `endColor`, respeta transparencia) o `risograph` (semitono rotado con tinta en `photoOverlayColor`, papel en `endColor`, `density` `3..60`, `angle` `0..360°`).
  - `photoFilterIntensity` (`0..1`, defecto `1`).
  - `photoBrightness` / `photoContrast` / `photoSaturation` (`-100..100`, `0` neutro).
- **Marcos fotográficos y papelería táctil**:
  - Estilos: `plain`, `photoRounded`, `photoRound`, `photoOval`, `photoArch`, `photoChamfer`, `photoStamp` (estampilla postal), `photoTorn` (papel rasgado), `photoBlob` (mancha orgánica), `photoPolaroid` (tarjeta instantánea con barbilla inferior, sombra interior y `contentZones` `window`/`caption`), `photoFilm` (celuloide 35 mm con perforaciones transparentes reales, sombra interior y etiqueta opcional `design.filmLabel` de hasta 16 caracteres, ej. `"05A"`).
  - `design.trackColor` (hex): color de papel/soporte en cualquier marco recortado o decorativo (`photoPolaroid` y `photoFilm` generan degradado táctil y contrastes automáticos). En `photoPolaroid` y `photoFilm`, añade opcionalmente `design.photoWindowColor` (hex) para pintar el fondo interior de la ventana detrás de recortes transparentes sin alterar el marco.
  - Borde y sombra directos en `photo`: `badgeBorderWidth`/`Color`/`Dash` + `shapeShadow`/`shapeShadowColor`/`shadowStyle`.
- **Integración con el fondo y siluetas**:
  - `photoFadeSide` (`none`, `bottom`, `top`, `left`, `right`, `radial`) + `photoFadeAmount` (`0..100 %`, defecto `45`): desvanecimiento alfa real sin rectángulos parche.
  - `photoVignette` (`0..1`): viñeteado suave hacia las esquinas.
  - `photoOverlayColor` + `photoOverlayOpacity` (`0..1`): velo sobre la silueta transparente.
  - `photoStickerWidth` (`0..40` px) + `photoStickerColor`: borde calcomanía siguiendo la silueta.
  - Sombra de silueta: `photoShadowOpacity` (`0..1`), `photoShadowColor` (defecto `#000000`), `photoShadowBlur` (`0..80` px, defecto `18`), `photoShadowOffsetX`/`Y` (`-80..80` px, defecto `0`/`12`).
  - Reflejo: `reflection: true` + `reflectionOpacity` (`0.05..0.8`) + `reflectionHeight` (`0.1..0.5`).
  - Zonas protegidas: `design.photoKeepZones` (1..6 cajas `{ label?, x, y, width, height }` normalizadas `0..1`) para que `qroma_medir` avise `PHOTO_ZONE_CROPPED` o `PHOTO_ZONE_COVERED`.
- **Recortes escribibles con `contentBox` / `contentZones`** (7 del catálogo):
  - `studio-garabato-alto-letrero`, `studio-garabato-monito-plan`, `studio-nota-adhesiva`, `studio-hoja-papel-cuadriculado`, `studio-papel-rasgado`, `studio-sello-lacre` y `studio-marco-instantaneo` (`window`/`caption`).

---

## 4. Globos, líneas, conectores, tramas y biblioteca de formas

- **Globos (`speechBubble`, `thoughtBubble`, `shoutBubble`)**:
  - `bubbleTailSide` (`bottom`, `top`, `left`, `right`, `none`), `bubbleTailOffset` (`15..85 %`), borde cómic (`badgeBorderWidth`/`Color`), `contentBox` seguro y `anchor` interior con `fit: true`. En `shoutBubble`, el área útil interior es ~57 % de ancho × 41–52 % de alto (dimensiona la caja holgada).
- **Líneas y boletos**:
  - `ruleLine` (horizontal/vertical según lado más largo): `color`, `design.stroke` (`1..300 %`, **no píxeles**: `100 % = 25 %` del lado corto, mín. `2 px`; `qroma_medir` reporta `ruleLine.strokeWidth` en px) y `design.lineDash` (`solid`, `dashed`, `dotted`).
  - `divider` (separador ornamental con rombo y nodos) y `dimensionLine` (cota arquitectónica con `color`, `text` e `ink`).
  - `ticket`: perforación vertical con `design.lineDash` (`dashed` defecto), `design.stroke` (`1..300 %`) y `design.symbolColor`.
- **Conectores (`style: "connector"`)**:
  - **Importante**: `connector` va directo en `set.connector` (junto a `style: "connector"`), **no** dentro de `set.design`.
  - `start`/`end`: proporciones `0..1` dentro de su caja (usa la operación `connect` para píxeles o anclar a capas).
  - Grosor: `thickness` (`0.25..100` px, defecto `4`, **no** `strokeWidth`).
  - Trazo: `route` (`straight`, `elbow` 90° en `bend`, `chamfer` tramo inicial + diagonal 45°, `curve` Bézier suave), `bend` (`0.1..0.9`), `curve` (`-1..1`: `0` curva S tangente, `+` arriba/izquierda, `-` abajo/derecha), `dash` (`solid`, `dashed`, `dotted`), `startCap`/`endCap` (`none`, `dot`, `arrow`, `target` mira concéntrica), `cornerRadius` (`0..60` px en `elbow`/`chamfer`), `outlineWidth` (`0..16` px) + `outlineColor`, y etiqueta integrada opcional `text` (pastilla automática WCAG; ajusta `fontSize` y `design.trackColor`).
- **Marcos, tramas y arcos**:
  - `frame`, `ovalFrame`, `photoCorners` (`design.stroke` `1..300 %`).
  - Tramas (`ink`): `patGrain`, `patHalftone` (`ink`, `opacity`, `blend`, `density`, `stroke`, `angle` `0..360°`), `patNotebook`, `patStripes`, `patPolka`, `patWaves`, `patCrosses`.
  - Rayos radiales: `speedLines` (`color`, `opacity`, `blend`, `density` `3..60`, `balance` `10..90 %`, `angle` `0..360°`).
  - `arc` / `ring`: `arcThickness` (% del radio), `arcStart` (`0°` arriba), `arcSweep` (horario; `360°` cierra), `arcArrowheads` (`none`, `start`, `end`, `both`).
- **Íconos y formas vectoriales compatibles con degradado y borde cómic**:
  - *Reacciones*: `fireIcon`, `warningSign`, `questionMark`, `exclamationMark`, `crossMark`, `checkMark`, `boltComic`, `sweatDrop`.
  - *Infografía y naturaleza*: `leafIcon`, `globeIcon`, `planetIcon`, `cometIcon`, `waterDrop`, `sunIcon`, `recycleIcon`, `sproutIcon`, `barChartIcon`, `trendUpIcon`, `blobSoft`, `blobPebble`, `blobWave`.
  - *Editoriales y conceptuales*: `compassIcon`, `hourglassIcon`, `scaleIcon`, `eyeIcon`, `lightbulbIcon`, `brainIcon`, `keyIcon`.
  - *Trazos hechos a mano (`Pinceladas`)*: `handArrow` (apunta a la derecha), `handCircle` (óvalo abierto con `contentBox`), `handBracket` (`{`; `flip: true` para `}`), `handSparkles`, `handHeart`, `handUnderline` (ideal con `anchor` + `fitWidth: true`).
  - *Collage y papelería tintable (`Editorial`)*: `waxSeal` (sello de lacre con `contentBox`) y `washiTape` (cinta rasgada con `contentBox` y trama táctil opcional `design.tapePattern`: `"stripes" | "polka" | "grain"`).
  - *Formas rellenas*: `circle`, `star`, `star4`, `heart`, `triangle`, `hexagon`, `diamond`, `shield`, `ribbon`, `seal`, `priceTag`, `ticket`, `sparkle`, `arrow`, `curvedArrow`, `chevrons`, `tapeStrip`, `quoteMarks`.
