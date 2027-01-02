# Animación declarativa, coreografía y exportación de video (MP4, WebM y GIF)

Referencia técnica para animar capas, grupos y series en Qroma sin calcular milisegundos a mano, previsualizar con storyboard y exportar video con música o micro-sonidos generativos.

---

## 1. Animación por capa (`set.motion`)

Disponible en cualquier capa excepto `background`:

| Campo | Valores y comportamiento |
| --- | --- |
| `entrance` | `"none"`, `"fade"`, `"fadeUp"`, `"fadeDown"`, `"fadeLeft"`, `"fadeRight"`, `"popScale"`, `"zoomIn"`, `"bounceIn"`, `"tiltIn"`, `"wipeLeft"`, `"wipeRight"`, `"wipeUp"`, `"wipeDown"`, `"blurIn"`, o `"drawStroke"` (solo en conectores y líneas). |
| `exit` | `"none"`, `"fade"`, `"fadeUp"`, `"fadeDown"`, `"fadeLeft"`, `"fadeRight"`, `"popScale"`, `"tiltOut"`, `"zoomOut"`, `"blurOut"` para despedir capas al cierre de la lámina. |
| `step` | `0..20`. Orden de entrada con retraso automático escalado por el ritmo global (`motion.speed`). |
| `dataReveal` | `true` en los 15 estilos de datos/infografía/tablas: `progressRing`, `barChart`, `progressBar`, `funnelChart`, `dumbbellChart`, `donutChart`, `sparkline`, `groupedBar`, `multiLine`, `stackedBar`, `waffleChart`, `pictogramChart`, `timeline`, `ratingStars` y `table` (fila por fila). |
| `countUp` | `true` en capas `text` o distintivos `badge` sin imagen para animar cifras KPI desde cero conservando prefijos, sufijos, comas, decimales y `wordStyles`. |
| `textReveal` | `"words"`, `"lines"`, `"highlight"`, `"maskUp"` o `"typewriter"` (con cursor fino) en textos o distintivos rectos (sin `textCurve`). |
| `camera` | `"zoomIn"`, `"zoomOut"`, `"panLeft"`, `"panRight"`, `"panUp"`, `"panDown"` o `"zoomPan"` en fotos (efecto Ken Burns). |
| `cameraIntensity` | `"subtle"`, `"normal"` o `"strong"` (auditada contra `photoKeepZones` mediante el aviso `PHOTO_ZONE_CAMERA_CROP`). |
| `idle` | Movimiento continuo sutil: `"float"`, `"pulse"`, `"sway"`, `"spinSlow"`, `"shimmer"`, `"nudge"`, o `"marquee"` (exclusivo en `textMarquee`). |
| `emphasis` | Guiño único de atención tras entrar: `"none"`, `"pulse"`, `"pop"`, `"nudge"` o `"shimmer"`. |
| `emphasisStep` | `0..20`. Paso en que se dispara `emphasis`. |
| `progressSync` | `"none"`, `"slide"` o `"series"` (exclusivo en `progressBar`). En `"slide"` con 1 segmento llena `0 → design.progress` durante la lámina; con `2..12` segmentos deja llenos al 100 % los segmentos previos y llena en tiempo real únicamente el segmento activo (estilo Historias de Instagram, usando `entrance: "none"` si quieres ver el avance desde el primer cuadro). En `"series"` llena `0 → 100 %` de forma continua a lo largo del video completo (y respalda en `"slide"` si se exporta una lámina aislada). En PNG y PDF estáticos siempre conserva intacto `design.progress`. |
| `speed` | `0.5..2`. Multiplicador de velocidad de esa capa. |

---

## 2. Animación de grupos y coreografía automática

- **Grupos (`group` / `group-motion`)**:
  - Pasa `motion` al crear el grupo en `op: "group"` o usa `{ "op": "group-motion", "group": "Nombre", "motion": { ... } }` (`motion: null` la quita).
  - Admite `entrance` (sin `drawStroke`), `step`, `stagger?: "none" | "agil" | "suave"` (bloque rígido o cascada automática de hijos manteniendo `idle` en fase), `idle` (sin `marquee`), `exit` y `speed`.
- **Coreografía en un paso (`op: "choreograph"`)**:
  ```json
  {
    "op": "choreograph",
    "preset": "editorial",
    "withExit": true,
    "autoHold": true,
    "holdPace": "normal",
    "speed": 1
  }
  ```
  - `preset`: `"editorial"` (arriba→abajo suave con `fadeUp`, `drawStroke`, `dataReveal` y `countUp` en KPI), `"dinamico"` (entradas direccionales alternas, `popScale` y `float` en recortes), `"datos"` (titular en `step: 0` y protagonismo a gráficas/tablas/KPI) o `"limpiar"` (quita `motion`).
  - Opcionales: `withExit: true`, `autoHold: true`, `holdPace: "normal" | "pausado" | "presentacion"`, `layers` (subconjunto sin incluir el fondo) y `speed` (`0.5..2`).
  - Coloca barras de progreso de marco en `step: 0`, evita `MOTION_NO_STAGGER`, distingue KPIs reales de años/numeradores y opcionalmente ajusta `holdSeconds` a la densidad de lectura.

---

## 3. Ritmo global, fondo vivo y bucle perfecto (`motion` en raíz y por lámina)

En la raíz de una receta o serie —y combinable parcialmente por lámina con `slides[i].motion`, heredando los campos omitidos salvo `null`—:

```json
"motion": {
  "speed": 1,
  "holdSeconds": 3.5,
  "autoHold": true,
  "holdPace": "normal",
  "ambientBackground": "breathe",
  "feel": "suave",
  "loop": false
}
```

- **`speed`** (`0.5..2`): ritmo global de entradas y salidas.
- **`holdSeconds`** (`0.5..20` s, o `"auto"` / `"pausado"` / `"presentacion"`): pausa final de lectura (tope de lámina `30 s`). También puedes activar `autoHold: true` junto con `holdPace: "normal" | "pausado" | "presentacion"`.
- **`ambientBackground`**: `"none"`, `"breathe"`, `"drift"` o `"flow"` para dar movimiento sutil a fondos con degradado o `backgroundAurora`.
- **`feel`**: `"suave"`, `"agil"` o `"elastico"` (carácter de las curvas de aceleración).
- **`loop`**: `true` cierra exactamente en fase todas las ondas periódicas para bucle perfecto.

---

## 4. Previsualización rápida y exportación de video con audio

- **Storyboard antes de exportar**: pasa `vistaAnimacion: true` a `qroma_medir` (con `receta`, `serie` o `archivo`) para recibir una imagen PNG de 4 cuadros clave (inicio, desarrollo, asentado y final/salida) en segundos sin escribir archivos.
- **Exportar desde `qroma_componer`**:
  - `animacion`: `"mp4"` (H.264), `"webm"` o `"gif"`.
  - `fps`: `6..60` (defecto `30` en MP4/WebM, `15` en GIF).
  - `ladoMaximoAnimacion`: `240..1920` px (defecto `1080` en MP4/WebM, `640` en GIF).
  - `calidadVideo`: `"ligera"` (~50 % menos peso, ideal para WhatsApp y web), `"estandar"` (defecto) o `"alta"` (solo MP4/WebM).
  - `porLamina` (en series): `false` (defecto) exporta un solo video con transiciones; `true` exporta un clip independiente por lámina (`01-...`, `02-...`) para carruseles deslizables; `"ambos"` genera **tanto el video completo como todos los clips individuales en una sola pasada de Konva** sin renderizar dos veces (en consola: `--por-lamina` o `--por-lamina ambos` / `--video-y-clips`; en el editor: «Video y clips (.zip)»).
  - `transicion` (en series): `"none"`, `"fade"`, `"push"`, `"wipe"`, `"slideUp"`, `"slideDown"`, `"zoom"`, `"zoomOut"` o `"fadeBlack"`.
- **Exportar o re-empaquetar desde `qroma_presentar`**:
  - `formato: "mp4" | "webm" | "gif"`, con `fps`, `ladoMaximoAnimacion`, `calidadVideo`, `porLamina` (`true` o `"ambos"`), `transicion`, `avanceAutomatico` (`0.5..30` s cuando la lámina no fija `autoAdvanceSeconds`) y `velocidad` (`0.5..2` multiplicador global sin modificar los `.qroma`).
- **Audio y micro-sonidos generativos (solo MP4 AAC-LC y WebM Opus; nunca se incrustan en el `.qroma`)**:
  - `audio`: ruta local a un archivo MP3, WAV, M4A, OGG o WebM (hasta 24 MB).
  - `audioPreset` (sin combinar con `audio`): música ambiental generativa 100 % offline sin copyright con forma A→A→B→A (`"editorial"`, `"tecnologia"`, `"calma"`, `"dinamico"`, `"romantico"`, `"curioso"`, `"rewind"`).
  - `audioSfx`: micro-sonidos generativos sincronizados con transiciones, golpes pop, KPIs y énfasis con auto-ducking (`"none"`, `"sutil"`, `"pop"`); combinable con `audio`, con `audioPreset` o solo.
  - Ajustes compartidos con `audio` o `audioPreset`: `volumenAudio` (`0..1`, defecto `0.85`), `entradaAudio` (`0..10` s, defecto `0.25`) y `desvanecidoAudio` (`0..10` s, defecto `1.2`).
  - Ajustes exclusivos de archivo local en `audio`: `inicioAudio` (`0..600` s, defecto `0`) y `bucleAudio` (`true` defecto con crossfade de `0.35 s`; `false` termina en silencio).
