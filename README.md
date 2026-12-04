# Qroma Studio

> **Language / Idioma:** **English** · [Leer en español](README.es.md)

![Qroma Studio v1.0.0](https://img.shields.io/badge/Qroma%20Studio-v1.0.0-blue?style=flat)
![MIT License](https://img.shields.io/badge/license-MIT-brightgreen?style=flat)

![Astro 7.4.13](https://img.shields.io/badge/Astro-7.4.13-8A3D17?style=flat&logo=astro&logoColor=white)
![React 19.3.1](https://img.shields.io/badge/React-19.3.1-087EA4?style=flat&logo=react&logoColor=white)
![TypeScript 6.0.3](https://img.shields.io/badge/TypeScript-6.0.3-3178C6?style=flat&logo=typescript&logoColor=white)
![Konva 10.10.0](https://img.shields.io/badge/Konva-10.10.0-1D4ED8?style=flat)
![IndexedDB local-first](https://img.shields.io/badge/IndexedDB-local--first-475569?style=flat)

![Node.js 26.13.1](https://img.shields.io/badge/Node.js-26.13.1-339933?style=flat&logo=nodedotjs&logoColor=white)
![pnpm 12.21.0](https://img.shields.io/badge/pnpm-12.21.0-965200?style=flat&logo=pnpm&logoColor=white)

An open-source, **100 % browser-based** template and graphic design editor built with Astro, React, TypeScript, and `react-konva`. No backend, no accounts, and no subscriptions — everything is stored locally in IndexedDB, exports full-resolution PNGs, and shares portable editable `.qroma` packages.

**Try it live:** https://maggots555.github.io/qroma-studio/

- **Single shared engine for humans and AI:** Whether you drag layers on the canvas, chat with your own AI key in the browser, or drive Qroma through the local MCP server, all three operate on the exact same editable layered document.
- **Local Brand Kit:** Upload your own logos and photos (PNG, WebP, or JPG), manage a custom color palette, and save reusable text snippets directly in IndexedDB. Used assets are automatically bundled when exporting `.qroma`.
- **Bring Your Own Key (BYOK) AI:** Connect Google Gemini or any OpenAI-compatible API (OpenAI, OpenRouter, local Ollama, LM Studio) directly from the browser — with automatic model discovery, visual preview verification, and zero intermediary servers.
- **Included starter templates:** *Frecuencia Studio*, *Promoción · Laptop*, *Venta de equipos*, *Servicio · Diagnóstico*, and *Recursos · Servicios*.

> **Local-first by design:** All templates, pieces, Brand Kit assets, and AI chats live strictly in your browser (`IndexedDB`). Export a `.qroma` file anytime to back up your work or open it on another machine. *(Note: the editor UI is currently in Spanish.)*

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
- **Template → Piece workflow:** Lock your layout in a template and mark which fields (`text`, `asset`, `crop`) can be changed in derived pieces. Pieces keep a reference to their source template and auto-shrink overflowing text consistently on both the canvas and exported PNG.
- **Multi-selection, snapping & groups:** `Shift + click` to select multiple layers, snap to edges/centers with magnetic guides, align or distribute evenly, and group layers to scale, duplicate, or export reusable `.qroma` blocks.
- **Typography & per-word styling:** Embedded WOFF2 font catalog (consistent rendering across operating systems, including true italics for Arial/Arimo, Inter Variable, and Barlow Condensed), outline and drop shadow, plus **per-word styling** (independent color, weight, italic, and font size inside a single text block).
- **Photo framing & non-destructive retouching:** Zoom from 100 % to 800 % with focal point framing (`Shift + wheel` and `Shift + move`), contact shadow, geometric frames, light-background removal from edges, and an undoable mask brush that always preserves the original image.
- **Vector graphics, connectors & badges:** Editable arcs and rings, connectors anchored to layers (following movement, resize, and rotation), solid or gradient-filled badges with short shadows, and generic **safe-area guides** for web banners and social formats (`1080×1080`, `1080×1350`, `1080×1920`, `1200×628`, `480×1200`, `1360×140/180/200`).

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
node scripts/qroma-arte.mjs medir scripts/ejemplos/audifonos.json --vista
node scripts/qroma-arte.mjs componer scripts/ejemplos/audifonos.json

# Register as a local MCP server (e.g., Codex)
codex mcp add qroma -- node "$PWD/scripts/qroma-mcp.mjs"
```

Available MCP tools:
- `qroma_catalogo` — inspect templates, photos (with auto-detected background & crop hints), shapes, fonts, and JSON recipe schema.
- `qroma_abrir` — inspect an existing `.qroma` archive to continue editing it.
- `qroma_medir` — dry-run a recipe and return exact layer boxes, wrapped text lines, word coordinates, optional PNG thumbnail, and actionable warnings (`TEXT_SHRUNK`, `TEXT_CLIPPED`, `LOW_CONTRAST`, `TEXT_COVERED`, `LOGO_COVERED`, `OUTSIDE_SAFE_AREA`, `CLEAR_LIGHT_ON_DARK`).
- `qroma_componer` — render and export the final full-resolution `.png` and portable `.qroma` package (supports local `imagenes` attachments in MCP mode).
- `qroma_comparar` — pixel-level visual diff between two `.qroma` revisions.

Requires Chromium (`pnpm exec playwright install chromium` or `QROMA_CHROMIUM=/path/to/chromium`). Run `pnpm qroma:diagnostico` to verify the MCP server end-to-end.

## Document format (`.qroma`)

A `.qroma` file is a standard ZIP archive containing:
- `template.json` — schema v1 document validated with Zod 4 (`src/editor/model.ts`), storing canvas dimensions, ordered layers, optional `groups`, and `source` revision metadata for pieces.
- `assets.json` & `assets/` — immutable binary images and retouch masks referenced by opaque `assetId` / `maskId`.

Bundled WOFF2 fonts and their licenses are documented in [`public/assets/fonts/LEEME.txt`](public/assets/fonts/LEEME.txt).

## Codebase map

- **Editor state & local persistence:** [`src/editor/Editor.tsx`](src/editor/Editor.tsx), [`src/editor/storage.ts`](src/editor/storage.ts), [`src/editor/database.ts`](src/editor/database.ts)
- **Document schema v1 (single source of truth):** [`src/editor/model.ts`](src/editor/model.ts)
- **Canvas & full-resolution PNG rendering:** [`src/editor/Scene.tsx`](src/editor/Scene.tsx)
- **Local Brand Kit:** [`src/editor/brandKit.ts`](src/editor/brandKit.ts), [`src/editor/BrandKitGallery.tsx`](src/editor/BrandKitGallery.tsx)
- **BYOK AI engine:** [`src/editor/aiSettings.ts`](src/editor/aiSettings.ts), [`src/editor/aiModels.ts`](src/editor/aiModels.ts), [`src/editor/aiProviders.ts`](src/editor/aiProviders.ts), [`src/editor/aiAgent.ts`](src/editor/aiAgent.ts)
- **Shared composition & measurement engine:** [`src/editor/agentComposition.ts`](src/editor/agentComposition.ts), [`src/editor/agentMeasurement.ts`](src/editor/agentMeasurement.ts), [`src/editor/agentRender.ts`](src/editor/agentRender.ts)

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
