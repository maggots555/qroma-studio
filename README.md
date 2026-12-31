# Qroma Studio

> **Language / Idioma:** **English** · [Leer en español](README.es.md)

![Qroma Studio v2.0.0](https://img.shields.io/badge/Qroma%20Studio-v2.0.0-blue?style=flat)
![MIT License](https://img.shields.io/badge/license-MIT-brightgreen?style=flat)
[![M8ven Score](https://m8ven.ai/badge/mcp/maggots555-qroma-studio-7d7qcs?v=e06ac50478b7571a54c86a4a30e25220)](https://m8ven.ai/mcp/maggots555-qroma-studio-7d7qcs?s=readme)

![Astro 7.5.5](https://img.shields.io/badge/Astro-7.5.5-8A3D17?style=flat&logo=astro&logoColor=white)
![React 19.3.1](https://img.shields.io/badge/React-19.3.1-087EA4?style=flat&logo=react&logoColor=white)
![TypeScript 6.0.3](https://img.shields.io/badge/TypeScript-6.0.3-3178C6?style=flat&logo=typescript&logoColor=white)
![Konva 10.14.0](https://img.shields.io/badge/Konva-10.14.0-1D4ED8?style=flat)
![IndexedDB local-first](https://img.shields.io/badge/IndexedDB-local--first-475569?style=flat)

![Node.js 26.13.1](https://img.shields.io/badge/Node.js-26.13.1-339933?style=flat&logo=nodedotjs&logoColor=white)
![pnpm 12.21.0](https://img.shields.io/badge/pnpm-12.21.0-965200?style=flat&logo=pnpm&logoColor=white)

An open-source, **100 % browser-based** graphic design, presentation, and motion studio built with Astro, React, TypeScript, and `react-konva`. No backend, no accounts, and no subscriptions — everything is stored locally in IndexedDB, exports full-resolution PNGs, PDF/PPTX decks, animated **MP4/WebM/GIF** videos with offline music, and shares portable editable `.qroma` packages.

**Try it live:** https://maggots555.github.io/qroma-studio/

- **Declarative motion & video engine (new in v2.0):** One-click choreography (`choreograph`), 15 entrances, 7 idle loops, 10 exits, kinetic typography (`words`, `lines`, `highlight`, `maskUp`, `typewriter`), KPI `countUp`, live animated charts & tables (`dataReveal`), audited Ken Burns photo camera, 7 royalty-free offline music presets + micro-SFX with auto-ducking, visual timeline, and direct **MP4, WebM & GIF** export.
- **Local AI background removal (ONNX):** Remove complex or dark backgrounds right in the browser with `onnxruntime-web` (WebGPU/WASM, zero uploads) alongside the reversible mask brush.
- **Presentations & series:** Build 16:9 slide decks and 4:5 carousels exported to **PDF** and **PowerPoint (`.pptx`)** with speaker notes, transitions, and one-click remastering of static `.qroma` files into video.
- **Single shared engine for humans and AI:** Whether you drag layers on the canvas, chat with your own AI key in the browser, or drive Qroma through the CLI / local MCP server, all four operate on the exact same editable layered document.
- **Local Brand Kit:** Upload your own logos and photos (PNG, WebP, or JPG), manage a custom color palette, and save reusable text snippets directly in IndexedDB. Used assets are automatically bundled when exporting `.qroma`.
- **Bring Your Own Key (BYOK) AI:** Connect Google Gemini or any OpenAI-compatible API (OpenAI, OpenRouter, local Ollama, LM Studio) directly from the browser — with automatic model discovery, visual preview verification, and zero intermediary servers.
- **Included starter templates (14):** *Frecuencia Studio*, *Promoción · Laptop*, *Venta de equipos*, *Servicio · Diagnóstico*, *Recursos · Servicios* (with 13 reusable groups), *Invitación de evento*, *Cartel de evento*, *Historia de evento*, *Cita en voz baja*, *Meme con viñeta*, *Meme cara a cara*, *Meme antes y después*, *Meme expectativa vs realidad*, and *Meme del cable*.

> **Qroma Studio 2.0.0 — 100 % backward-compatible with `1.x`:** Bumping to `2.0.0` marks the evolution from a static template editor to a full motion, video, presentation, and local-AI studio while **keeping `schemaVersion: 1` untouched**. Every existing IndexedDB project and `.qroma` file from `1.0` opens cleanly without migration — and can be animated in one click. All data stays strictly in your browser (`IndexedDB`). *(Note: the editor UI is currently in Spanish.)*

## Screenshots

<p align="center">
  <img src="docs/screenshots/editor.png" alt="Qroma Studio editor showing the Frecuencia Studio template on the canvas" width="800">
  <br>
  <em>Interactive Konva canvas, layers panel, safe-area guides, and inspector</em>
</p>

<p align="center">
  <img src="docs/screenshots/biblioteca.png" alt="Qroma Studio template library grouped by dimensions" width="800">
  <br>
  <em>Template and piece library grouped by canvas size</em>
</p>

<p align="center">
  <img src="docs/screenshots/vista-previa.png" alt="Preview dialog showing the full ad and Create Piece action" width="800">
  <br>
  <em>Full-resolution preview, logo-coverage check, and one-click piece creation</em>
</p>

<p align="center">
  <img src="docs/screenshots/retoque.png" alt="Reversible photo retouch dialog with brush and background removal" width="800">
  <br>
  <em>Non-destructive photo retouching with mask brush and original comparison</em>
</p>

<p align="center">
  <img src="docs/screenshots/ayuda.png" alt="Help dialog with keyboard shortcuts grouped by topic" width="800">
  <br>
  <em>Shortcuts and gesture guide</em>
</p>

<p align="center">
  <img src="docs/screenshots/acerca-de.png" alt="About Qroma dialog with animated night beach scene" width="800">
  <br>
  <em>About Qroma Studio</em>
</p>

## Quick start (local development)

Requires **Node.js 26.13.1+** (`.nvmrc`) and **pnpm 12.21.0** (`packageManager` in `package.json`). If `pnpm` is not installed yet, run `npm install -g pnpm@12.21.0`.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

- `pnpm dev` — starts the local Astro dev server.
- `pnpm build` — runs `astro check` (TypeScript + Astro diagnostics) and outputs the static site to `dist/`.
- `pnpm preview` — serves the compiled `dist/` build locally.
- `QROMA_BASE=/subpath pnpm build` — builds for deployment under a subpath (used automatically by GitHub Pages).

All npm dependency versions are pinned cleanly in `package.json` and locked in `pnpm-lock.yaml`.

## Core capabilities

### Templates, reusable pieces, and precision layout
- **Template → Piece workflow:** Lock your layout in a template and mark which fields (`text`, `asset`, `crop`) can be changed in derived pieces. Pieces keep a reference (`source.id` / `source.revision`) to their source template and auto-shrink overflowing text consistently on both the canvas and exported PNG.
- **Multi-selection, snapping, rotation & groups:** `Shift + click` to select multiple layers, snap to edges/centers with magnetic guides, align or distribute evenly (or with a fixed pixel `gap`), transform multiple unlocked layers rigidly (`transform-layers`), rotate around any 9-point `pivot` (`top-left` through `bottom-right`), and group layers to rename, duplicate, scale, rotate, or export reusable `.qroma` blocks.
- **Clipping masks, flip & blend modes:** Clip any layer inside a frame (`clipTo`: free/curved text mask, rounded rectangle, circle, bubble, or filled shape), mirror photos/diagonals/vector shapes (`flip`, `flipY`), and composite with `multiply`, `screen`, or `overlay` blend modes (unavailable on backgrounds).
- **Safe-area guides:** Generic safe-area presets for **18 standard formats** (`1080×1080`, `1080×1350`, `1080×1520`, `1080×1920`, `1200×628`, `1200×800`, `1200×450`, `1280×720`, `1600×900`, `1920×1080`, `480×1200`, `1360×140/180/200`, `600×200`, `400×120`, `300×250`, `728×90`), plus automatic ~5 % proportional margins on custom canvases ≥ `640×450` px.
- **Container fitting & smart anchoring:** Anchor any layer outside, centered on an edge (`edge`), or inside another layer's safe `contentBox` or named `contentZones` (`main`/`stub` on `ticket`, `window`/`caption` on `polaroidFrame` and `photoPolaroid`, plus 7 transparent cutouts with measured writable areas). Supports targeting a specific `word`, `match`, or `line`, `fit`/`fitWidth` sizing, `matchRotation`, and individual or multi-card `fit-container` height/width equalization.

### Typography & text effects
- **15 bundled WOFF2 fonts + symbols:** `Arial` (Arimo), `Inter Variable`, `Georgia` (Gelasio), `Courier New` (Cousine), `Barlow Condensed`, `Montserrat`, `Lora`, `Oxanium`, `Atkinson Hyperlegible Next`, `Bricolage Grotesque`, `Fraunces`, `IBM Plex Mono`, `Anton`, `Bangers`, and `Caveat`. True italics for `Arial`, `Inter Variable`, and `Barlow Condensed`, plus built-in fallback glyphs via `Qroma Symbols` and `Qroma Symbols 2`.
- **Per-word, phrase & line styling (`style-word`):** Style individual words (`index`), consecutive phrases (`match` + `occurrence`), or written lines (`line`) inside a single `text` or image-free `badge` layer — independent color (`ink`), bold, italic, font size, continuous merged highlight pill (`highlight`), and per-word shadow (`shadowColor` or `"none"`).
- **Layout & balance:** `tracking`, `leading`, `verticalAlign` (`top`/`middle`/`bottom`), automatic `textBalance` (balances wrapped lines without increasing line count), and `decorative: true` (marks monumental background/watermark text so measurement skips contrast, coverage, and safe-area alerts).
- **Shaped & stylized text:** Arched `textCurve` (`-100..100 %`), 360° circular stamp `textRing` (with optional `textRingUprightBottom`), repeating banner `textMarquee`, outline (`textOutlineWidth`/`textOutlineColor`), `textHollow` (stroke-only text), per-line highlight (`textHighlightColor`/`textHighlightOpacity`), drop shadow (`soft` or `hard`, `textShadowOffsetX/Y`), continuous 3D long shadow (`textExtrude`), and linear gradients (`gradientFill` + `endColor` + `angle`).

### Photos, cutouts & non-destructive retouching
- **198 bundled photos & transparent cutouts** across 6 categories: `tecnologia` (58), `reparacion` (15), `memes` (16), `garabatos` (76), `collage` (17), and `estilo-de-vida` (16). Every asset exposes auto-detected `background`, `note`, `crop`, `dominantColors`, and (for transparent assets) pixel-accurate `opaqueBounds`. Seven cutouts also provide writable `contentBox`/`contentZones`: `studio-garabato-alto-letrero`, `studio-garabato-monito-plan`, `studio-nota-adhesiva`, `studio-hoja-papel-cuadriculado`, `studio-papel-rasgado`, `studio-sello-lacre`, and `studio-marco-instantaneo`.
- **11 photo frames:** `plain`, `photoRound`, `photoOval`, `photoRounded`, `photoChamfer`, `photoArch`, `photoStamp`, `photoTorn`, `photoBlob`, `photoPolaroid` (`window`/`caption` zones), and `photoFilm` (35 mm filmstrip). Shaped frames support `trackColor` paper fill.
- **Framing, color & finishing effects:** Zoom `100 %–800 %` (`photoZoom`) with focal point panning (`focusX`/`focusY`, `Shift + wheel` and `Shift + move`), `contactShadow`, `shapeShadow`, reflections (`reflectionOpacity`/`reflectionHeight`), color filters (`none`, `bw`, `warm`, `cool`, `contrast`, `duotone`, and rotated halftone `risograph` with `photoFilterIntensity`), tone sliders (`photoBrightness`, `photoContrast`, `photoSaturation`), gaussian `blur`, alpha edge fade (`photoFadeSide`/`photoFadeAmount`), `photoVignette`, alpha-aware color overlay, sticker outline (`photoStickerWidth`/`photoStickerColor`), silhouette drop shadow (`photoShadow*`), and card borders (`badgeBorderWidth`, `badgeBorderColor`, `badgeBorderDash`).
- **Non-destructive retouching:** Edge-connected light-background removal (`clear-light`, with `CLEAR_LIGHT_ON_DARK` protection warning) and an undoable erase/restore mask `brush` that always stores the mask separately from the original image.

### Backgrounds, badges, graphics, charts, QR codes & connectors
- **8 background styles:** `plain`, `spectrum`, `gradientLinear`, `gradientRadial`, `gradientTrio`, `backgroundSplit`, `backgroundHalo`, and organic multicolor `backgroundAurora`.
- **11 badge styles & 13 logo styles:** Badges (`plain`, `badgeSquare`, `badgeOutline`, `badgeCut`, `badgeTag`, `badgeTicket`, `badgeTab`, `badgeDouble`, `badgePennant`, `badgeStamp`, `badgeFold`) and logos (`plain`, `wordmark`, `brandChip`, `brandScreen`, `brandLaptop`, `brandShield`, `brandLink`, `brandHex`, `brandSpark`, `brandWrench`, `brandPackage`, `brandBolt`, `brandType`).
- **148 graphic styles in 11 groups:**
  - *Gráficos (27):* `plain`, `arrow`, `connector`, `curvedArrow`, `chevrons`, `ribbon`, `seal`, `frame`, `priceTag`, `ticket` (configurable vertical perforation via `lineDash`/`stroke`/`symbolColor` and `main`/`stub` zones), `speechBubble`, `thoughtBubble`, `shoutBubble` (directional tails via `bubbleTailSide`/`bubbleTailOffset`), `sparkle`, `ovalFrame`, `photoCorners`, `circle`, `spotlight`, `speedLines`, `arc`, `ring`, `diamond`, `divider`, `ruleLine`, `dimensionLine`, `steppedAccentLine`, `shield`.
  - *Pinceladas (17):* `underline`, `marker`, `dryBrush`, `doubleStroke`, `waveStroke`, `chalk`, `inkSwipe`, `paintRoller`, `highlighter`, `paintSwipe`, `offsetStroke`, `handHeart`, `handUnderline`, `handArrow`, `handCircle`, `handBracket`, `handSparkles`.
  - *Equipos (10):* `laptopIcon`, `monitorIcon`, `towerIcon`, `keyboardIcon`, `mouseIcon`, `ssdIcon`, `routerIcon`, `ramIcon`, `usbIcon`, `batteryIcon`.
  - *Venta y servicio (9):* `packageIcon`, `shippingIcon`, `wrenchIcon`, `clockIcon`, `pinIcon`, `receiptIcon`, `checkSeal`, `serviceChat`, `qrCode`.
  - *Editorial (18):* `quoteMarks`, `star`, `star4`, `heart`, `triangle`, `hexagon`, `tapeStrip`, `polaroidFrame`, `arch`, `compassIcon`, `hourglassIcon`, `scaleIcon`, `eyeIcon`, `lightbulbIcon`, `brainIcon`, `keyIcon`, `waxSeal`, `washiTape`.
  - *Eventos (8):* `calendarIcon`, `megaphoneIcon`, `musicNote`, `micIcon`, `cameraIcon`, `coffeeIcon`, `bookIcon`, `arrowThin`.
  - *Reacciones (8):* `fireIcon`, `warningSign`, `questionMark`, `exclamationMark`, `crossMark`, `checkMark`, `boltComic`, `sweatDrop`.
  - *Infografía (28):* `leafIcon`, `globeIcon`, `planetIcon`, `cometIcon`, `waterDrop`, `sunIcon`, `recycleIcon`, `sproutIcon`, `barChartIcon`, `trendUpIcon`, `progressBar`, `ratingStars`, `barChart`, `groupedBar`, `sparkline`, `multiLine`, `donutChart`, `stackedBar`, `pictogramChart`, `funnelChart`, `dumbbellChart`, `progressRing`, `waffleChart`, `timeline`, `table`, `blobSoft`, `blobPebble`, `blobWave`.
  - *Tecnología (10):* `rings`, `wave`, `techPulse`, `techGrid`, `techCircuit`, `techDots`, `techHex`, `techScan`, `techBars`, `techScope`.
  - *Tramas (8):* `patPolka`, `patHalftone`, `patStripes`, `patNotebook`, `patWaves`, `patCrosses`, `patGrain`, `patPaperFiber`.
  - *Diagonales (5):* `diagonalFine`, `diagonalWide`, `diagonalCorner`, `diagonalOpposite`, `diagonalRepeat`.
- **Shared visual finishes:** Solid or linear gradient fills (`gradientFill`, `endColor`, `middleColor`, `angle`), comic or gradient glass borders (`badgeBorderWidth`, `badgeBorderColor`, `badgeBorderEndColor`, `badgeBorderDash`), rounded corners (`frameCut`), internal `padding`, gaussian `blur` (`0–120 px`), frosted-glass `backdropBlur` (`0–60 px`), and `soft`/`hard` drop shadows (`shapeShadow`, `shapeShadowColor`).
- **Data-driven charts & ratings:** `progressBar` (`progress`, `segments` 1–12), `ratingStars` (half-star precision), `barChart` (vertical or horizontal ranking, optional diagonal `patternFill`), `sparkline` (smooth/straight, area, dots, automatic min/max `chartShowPeaks`), and `donutChart` (`chartCenterText`/`chartCenterSubtext`, exact 100 % percentages) — all with `chartValues` (2–12), `chartColors`, `chartLabels`, `chartFormat` (`number`/`percent`/`currency`), `chartDecimals`, `chartPrefix`/`chartSuffix`, `chartRefValue`/`chartRefLabel`/`chartRefColor`, `chartFontSize`, and `chartHighlightIndex`.
- **Native scannable QR codes (`qrCode`):** ISO/IEC 18004 (versions 1–10), EC level **M** (up to 213 UTF-8 bytes) or automatic **H** (30 %, up to 119 bytes) when embedding a central logo (`qrLogoAssetId`, `qrLogoShape`, `qrLogoFit`, `qrLogoSize`), module styles (`square`, `rounded`, `dots`), `trackColor` quiet zone, and `frameCut`.
- **Smart connectors (`connector`):** Anchor ends to layer edges (`auto`, `top`, `right`, `bottom`, `left`, `center`), interior callout coordinates (`0.01..0.99`), or free canvas pixels; routes `straight`, `elbow`, `chamfer`, and cubic Bézier `curve` (`bend`, `curve`), `solid`/`dashed`/`dotted` strokes, comic outline (`outlineWidth`/`outlineColor`), end caps `none`/`dot`/`arrow`/`target`, exterior `gap`, and automatic `avoidObstacles` routing.

### Local Brand Kit (IndexedDB)
Open **Marca** from the left tool rail to manage your local brand assets:
- **Logos & photos:** Upload PNG, WebP, or JPG files (up to 24 MB / 50 MP) and insert them proportionally inside safe areas. Any asset used in a design is automatically embedded inside exported `.qroma` archives.
- **Color palette:** Add custom `#rrggbb` colors synced live with inspector color pickers and available to the AI assistant.
- **Reusable text snippets:** Save frequent taglines, disclaimers, or CTAs and insert them as editable badges.

### Bring Your Own Key (BYOK) AI Assistant
Switch to **IA** in the top bar to generate or iterate on editable designs directly in your browser:
1. Click **Configurar API Key** (or the key icon in the chat header) and choose **Google Gemini** or **OpenAI-compatible** (OpenAI, OpenRouter, local Ollama, LM Studio, or any custom `/v1` endpoint).
2. Enter your API key — Qroma automatically queries available chat-compatible models into a dropdown (with manual entry fallback). Your key is stored only in `localStorage` (or `sessionStorage` for tab-only persistence) and sent directly to your chosen provider.
3. The in-browser agent runs the exact same local engine (`qroma_catalogo`, `qroma_frase`, `qroma_medir`, `qroma_componer`), inspects your Brand Kit, renders a PNG preview to verify layout, contrast, safe areas, and logo coverage, fixes warnings, and delivers a 100 % editable document to your canvas.

**Using local Ollama from the published site.** The **Ollama local** preset points to `http://127.0.0.1:11434/v1` and does not require an API key. By default, Ollama only allows browser requests from `localhost`. If you open Qroma Studio from another origin (such as GitHub Pages), listing models and chatting will fail with a connection/CORS error until you allow that origin. On Linux, add a systemd drop-in and restart Ollama:

```bash
sudo mkdir -p /etc/systemd/system/ollama.service.d
sudo tee /etc/systemd/system/ollama.service.d/origins.conf >/dev/null <<'EOF'
[Service]
Environment="OLLAMA_ORIGINS=https://maggots555.github.io"
EOF
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

Use the origin **without a path** (replace `https://maggots555.github.io` with your own domain if self-hosting). `OLLAMA_ORIGINS=*` also works, but any website you visit would be able to reach your local models.

### Local CLI & MCP Server (for coding agents)
Qroma Studio ships with a local CLI (`scripts/qroma-arte.mjs`) and a **Model Context Protocol (MCP)** server (`scripts/qroma-mcp.mjs`) that expose the same Chromium-rendered composition, measurement, and pixel-diff comparison engine:

```bash
# CLI usage
node scripts/qroma-arte.mjs catalogo
node scripts/qroma-arte.mjs catalogo frecuencia-studio
node scripts/qroma-arte.mjs catalogo --partes fotos,formas,fuentes --categoria garabatos --buscar "orgullo, calma" --limite 20 --compacto
node scripts/qroma-arte.mjs catalogo --parte esquema --operaciones fit-container,connect --compacto
node scripts/qroma-arte.mjs catalogo --recurso studio-laptop --vista
node scripts/qroma-arte.mjs catalogo --recursos studio-headphones,studio-laptop --vista
node scripts/qroma-arte.mjs abrir "my-design.qroma"
node scripts/qroma-arte.mjs medir --imagen foto=./photo.png --vista
node scripts/qroma-arte.mjs medir scripts/ejemplos/audifonos.json --vista --compacto
node scripts/qroma-arte.mjs medir serie.json --vista --solo-avisos
node scripts/qroma-arte.mjs componer scripts/ejemplos/audifonos.json
node scripts/qroma-arte.mjs componer serie.json ./out --laminas 2,4 --actualizar

# Register as a local MCP server (e.g., Codex)
codex mcp add qroma -- node "$PWD/scripts/qroma-mcp.mjs"
```

#### Available MCP tools (6)
- `qroma_catalogo` — inspect `plantillas`, `fotos` (with `background`, `note`, `crop`, `dominantColors`, and `opaqueBounds`), `formas` (with `paint` and notes), `fuentes` (including `italicFonts` and `symbols`), and the composition `esquema`. Supports `id`, `recurso`, `recursos` (2–8 IDs with contact sheet when `vistaPrevia: true`), `parte`, `partes` (2–5 sections), `categoria`, `buscar` (multi-query OR with `,`/`|`), `limite` (1–100), `operaciones`, and `compacto: true`.
- `qroma_abrir` — inspect an existing `.qroma` archive (`ruta`, optional `vistaPrevia: true`) and return its layers, groups, safe area, embedded assets, and reusable `base` object.
- `qroma_medir` — dry-run a `receta`, a carousel `serie` (2–12 slides), a local `.json` `archivo`, a standalone `frase`, or local `imagenes` only (returning dimensions, aspect ratio, orientation, background, crop, `opaqueBounds`, `dominantColors`, and optional labeled contact sheet). Supports `laminas`, `compacto`, `soloAvisos`, `vistaPrevia`, and `vistaAnimacion` (4-frame motion storyboard).
- `qroma_componer` — render and export full-resolution `.png`, portable `.qroma`, and animated video (`.mp4`, `.webm`, `.gif`) from a `receta`, `serie`, or `archivo` (supports local `imagenes` attachments embedded inside `.qroma`, `laminas` partial export, `directorio`, `calidadVideo`, and `actualizar: true`).
- `qroma_comparar` — pixel-level visual diff between two `.qroma` files (`original`, `revision`), returning `changedPixels`, `bounds`, and a pink-highlighted PNG diff thumbnail.
- `qroma_presentar` — assemble and export multi-slide decks and series to **PDF**, **PowerPoint (`.pptx`)** with speaker notes and transitions, or **animated video (MP4/WebM/GIF)** with offline music, micro-SFX, and remastering of existing `.qroma` files.

#### All 19 recipe operations (`changes`)

| Category | Operations | Key fields |
| --- | --- | --- |
| Layers & order | `add`, `edit`, `remove`, `move` | `before`/`after` z-placement on `add`; partial merge of `design`/`connector` on `edit`; `pivot` on rotation; `clipTo` masking |
| Rotation & layout | `rotate`, `align`, `distribute`, `transform-layers` | `pivot` (default `center`), `relative`; fixed `gap` on `distribute` (2+ layers); rigid multi-layer transform without grouping |
| Smart placement | `anchor`, `fit-container` | `outside`/`edge`/`inside`, `word`/`match`/`line`/`zone`, `fit`/`fitWidth`, `matchRotation`, `offsetX`/`offsetY`; single `layer` or multi-card `containers` equalization |
| Text & photo | `style-word`, `retouch` | `index`/`match`/`line` word styling (`ink`, `bold`, `italic`, `fontSize`, `highlight`, `shadowColor`); `clear-light` and mask `brush` (`erase`/`restore`) |
| Connectors | `connect` | `end` (`start`/`end`), `to`, `side` (`auto`/`top`/`right`/`bottom`/`left`/`center`) or `0..1` interior callouts, `gap`, `avoidObstacles` |
| Groups | `group`, `rename-group`, `ungroup`, `transform-group`, `duplicate-group`, `insert-group` | Full group lifecycle including rigid rotation around `pivot` and copying blocks from catalog templates |

#### Carousels & series (`serie`)
Pass `serie` (2 to 12 slides) instead of `receta` to `qroma_medir` or `qroma_componer` with `base`, optional `palette`, `tokens`, `shared` changes, `panoramic` continuous layers across slides, `stripPreview: true` (borderless panoramic contact sheet), and `slides: [{ name, theme?, tokens?, changes, palette? }]`. Built-in themes (`"dark"`, `"light"`) resolve `"$token"` references across `shared`, `panoramic`, and slides. Use `archivo` to iterate on disk and `laminas` with `directorio` + `actualizar: true` to re-export specific slides preserving their numbering (`01-…`, `02-…`).

#### Measurement warnings (`qroma_medir`, 32 codes)
Actionable checks are reported first; advisory checks marked *(info)* follow:
- **Text & typography:** `TEXT_SHRUNK`, `TEXT_CLIPPED`, `WORD_BROKEN`, `HIGHLIGHT_SPLIT`, `MISSING_GLYPH`, `ORPHAN_WORD` *(info)*, `DETACHED_UNIT` *(info)*, `UNBALANCED_LINES` *(info)*, `LINE_GLYPH_COLLISION` *(info)*
- **Readability, coverage & safe area:** `LOW_CONTRAST`, `TEXT_COVERED`, `LOGO_COVERED`, `OUTSIDE_SAFE_AREA`, `WRONG_PAINT_FIELD`
- **Layout, bubbles, cutouts & connectors:** `CONTAINER_EMPTY_SPACE` *(info)*, `BUBBLE_OVERLAP` *(info)*, `CONNECTOR_CROSSING` *(info)*, `CUTOUT_CONTENT_OVERFLOW` *(info)*, `CUTOUT_TEXT_PROXIMITY` *(info)*, `DECORATION_OVERLAP` *(info)*
- **Photos & retouch:** `CLEAR_LIGHT_ON_DARK`, `PHOTO_HEAVY_CROP` *(info)*, `PHOTO_LOW_RES` *(info)*
- **Charts & QR codes:** `CHART_REF_LABEL_OVERLAP`, `CHART_REF_LINE_VALUE_OVERLAP` *(info)*, `CHART_VALUE_LABEL_OVERLAP` *(info)*, `QR_LOW_CONTRAST`, `QR_TOO_SMALL`, `QR_TRUNCATED`, `QR_LOGO_TOO_LARGE`
- **Palette agreement:** `PALETTE_COLOR` *(info)*, `PALETTE_FONT` *(info)*

Requires Chromium (`pnpm exec playwright install chromium` or `QROMA_CHROMIUM=/path/to/chromium`). Run `pnpm qroma:diagnostico` to verify the MCP server end-to-end.

## Document format (`.qroma`)

A `.qroma` file is a standard ZIP archive containing:
- `template.json` — schema v1 document validated with Zod 4 (`src/editor/model.ts`), storing canvas dimensions, ordered layers, optional `groups`, and `source` revision metadata for pieces.
- `assets.json` & `assets/` — immutable binary images and retouch masks referenced by opaque `assetId` / `maskId`.

Bundled WOFF2 fonts and their licenses are documented in [`public/assets/fonts/LEEME.txt`](public/assets/fonts/LEEME.txt).

## Codebase map

- **Editor state & local persistence:** [`src/editor/Editor.tsx`](src/editor/Editor.tsx), [`src/editor/storage.ts`](src/editor/storage.ts), [`src/editor/database.ts`](src/editor/database.ts)
- **Document schema v1 (single source of truth):** [`src/editor/model.ts`](src/editor/model.ts), [`src/editor/layerDesignSchema.ts`](src/editor/layerDesignSchema.ts)
- **Canvas & full-resolution PNG rendering:** [`src/editor/Scene.tsx`](src/editor/Scene.tsx)
- **Local Brand Kit:** [`src/editor/brandKit.ts`](src/editor/brandKit.ts), [`src/editor/BrandKitGallery.tsx`](src/editor/BrandKitGallery.tsx)
- **BYOK AI engine:** [`src/editor/aiSettings.ts`](src/editor/aiSettings.ts), [`src/editor/aiModels.ts`](src/editor/aiModels.ts), [`src/editor/aiProviders.ts`](src/editor/aiProviders.ts), [`src/editor/aiAgent.ts`](src/editor/aiAgent.ts)
- **Shared composition, series & measurement engine:** [`src/editor/agentComposition.ts`](src/editor/agentComposition.ts), [`src/editor/agentMeasurement.ts`](src/editor/agentMeasurement.ts), [`src/editor/seriesComposition.ts`](src/editor/seriesComposition.ts), [`src/editor/agentRender.ts`](src/editor/agentRender.ts)

## Testing & verification

```bash
pnpm test:rapido   # Fast Node unit tests (schema v1, safe areas, Brand Kit, BYOK, layout math)
pnpm build         # astro check + static production build
pnpm test:e2e      # Full Playwright E2E suite (editor, BYOK AI, startup, CLI & MCP)
```

## License

Released under the [MIT License](LICENSE).

<details>
<summary>Sample product photo credit</summary>

The default headphones asset (`public/assets/headphones.webp`) was generated for this project and can be replaced anytime from the inspector.

> A single premium pair of matte graphite black wireless over-ear studio headphones isolated on genuinely transparent background. Photoreal high-end industrial product photography. Floating upright in three-quarter view, headband leaning 22 degrees clockwise to the RIGHT, earcups to the left and lower right, beautifully visible crisp brushed black aluminium shells and thick black soft leather ear cushions, finely ribbed fabric texture on inner band. Cool studio softboxes give a subtle lavender rim light, silver graphite highlights. Frame whole headphones tightly with small even clear margins. No text, logo, lettering, icons, props, base, cables, floor or backdrop. Square composition.

</details>
