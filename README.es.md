# Qroma Studio

> **Language / Idioma:** **Español** · [Read in English](README.md)

![Qroma Studio v2.0.0](https://img.shields.io/badge/Qroma%20Studio-v2.0.0-blue?style=flat)
![Licencia MIT](https://img.shields.io/badge/licencia-MIT-brightgreen?style=flat)
[![M8ven Score](https://m8ven.ai/badge/mcp/maggots555-qroma-studio-7d7qcs?v=e06ac50478b7571a54c86a4a30e25220)](https://m8ven.ai/mcp/maggots555-qroma-studio-7d7qcs?s=readme)

![Astro 7.5.5](https://img.shields.io/badge/Astro-7.5.5-8A3D17?style=flat&logo=astro&logoColor=white)
![React 19.3.1](https://img.shields.io/badge/React-19.3.1-087EA4?style=flat&logo=react&logoColor=white)
![TypeScript 6.0.3](https://img.shields.io/badge/TypeScript-6.0.3-3178C6?style=flat&logo=typescript&logoColor=white)
![Konva 10.14.0](https://img.shields.io/badge/Konva-10.14.0-1D4ED8?style=flat)
![IndexedDB, guardado local](https://img.shields.io/badge/IndexedDB-guardado%20local-475569?style=flat)

![Node.js 26.13.1](https://img.shields.io/badge/Node.js-26.13.1-339933?style=flat&logo=nodedotjs&logoColor=white)
![pnpm 12.21.0](https://img.shields.io/badge/pnpm-12.21.0-965200?style=flat&logo=pnpm&logoColor=white)

Editor de plantillas, diseño gráfico, presentaciones y animación en el navegador, open source y 100 % local, construido con Astro, React, TypeScript y `react-konva`. Guarda tus diseños en IndexedDB, exporta PNG a resolución completa, presentaciones PDF/PPTX, videos MP4/WebM y GIF con música offline, y comparte proyectos editables en formato `.qroma`.

**Pruébalo en vivo:** https://maggots555.github.io/qroma-studio/

- **Motor de animación y video 100 % local (nuevo en v2.0):** coreografía declarativa en 1 clic (`choreograph`), 15 entradas, 7 bucles, 10 cierres, tipografía cinética (`words`, `lines`, `highlight`, `maskUp`, `typewriter`), conteo KPI (`countUp`), gráficas y tablas animadas (`dataReveal`), cámara Ken Burns auditada, 7 músicas generativas offline + micro-SFX con *auto-ducking*, línea de tiempo visual y exportación directa a **MP4, WebM y GIF**.
- **Recorte de fondos complejos por IA local (ONNX):** quita fondos directamente en el navegador mediante `onnxruntime-web` (WebGPU/WASM, sin subir tus fotos a ningún servidor) junto al pincel de máscara reversible.
- **Presentaciones y series multipropósito:** diseña decks 16:9 y carruseles 4:5 exportables a **PDF** y **PowerPoint (`.pptx`)** con notas, transiciones y remasterización de `.qroma` estáticos a video.
- **Plantillas de muestra (14):** Frecuencia Studio, Promoción · Laptop, Venta de equipos, Servicio · Diagnóstico, Recursos · Servicios (con 13 grupos reutilizables), Invitación de evento, Cartel de evento, Historia de evento, Cita en voz baja, Meme con viñeta, Meme cara a cara, Meme antes y después, Meme expectativa vs realidad y Meme del cable.
- **Kit de diseño local:** sube logos, fotos para memes o carteles (PNG, WebP o JPG), una paleta de colores y textos frecuentes guardados en IndexedDB.
- **Diseño asistido por IA (BYOK):** conecta tu propia API Key de Google Gemini o de cualquier servidor OpenAI-compatible (OpenAI, OpenRouter, Ollama, LM Studio) directo desde el navegador, con carga automática de los modelos disponibles y sin servidor intermedio.

> **Qroma Studio 2.0.0 — 100 % retrocompatible con `1.x`:** el salto a `2.0.0` refleja el paso de editor estático a motor animado con video, audio offline, presentaciones y recorte IA local, **manteniendo intacto el formato `schemaVersion: 1`**. Todos los diseños guardados en `IndexedDB` y los archivos `.qroma` creados en `1.0` abren sin migración e incluso se pueden animar en 1 clic. Todo sigue viviendo únicamente en tu navegador (sin cuenta ni servidor).

## Capturas de pantalla

<p align="center">
  <img src="docs/screenshots/editor.png" alt="Editor de Qroma con la promoción Frecuencia Studio en el lienzo" width="800">
  <br>
  <em>Lienzo, capas e inspector de la plantilla</em>
</p>

<p align="center">
  <img src="docs/screenshots/biblioteca.png" alt="Biblioteca de Qroma con miniaturas de plantillas" width="800">
  <br>
  <em>Biblioteca de plantillas y piezas</em>
</p>

<p align="center">
  <img src="docs/screenshots/vista-previa.png" alt="Diálogo de vista previa con el anuncio completo" width="800">
  <br>
  <em>Vista previa del anuncio y acceso a Crear pieza</em>
</p>

<p align="center">
  <img src="docs/screenshots/retoque.png" alt="Auriculares sobre un fondo a cuadros en el diálogo de retoque" width="800">
  <br>
  <em>Retoque de foto con pincel y comparación con el original</em>
</p>

<p align="center">
  <img src="docs/screenshots/ayuda.png" alt="Panel de Ayuda con los atajos de lienzo y fotos, capas y edición" width="800">
  <br>
  <em>Ayuda con gestos y atajos agrupados por tema</em>
</p>

<p align="center">
  <img src="docs/screenshots/acerca-de.png" alt="Ficha Acerca de Qroma sobre la playa de noche con luna, estrellas y aves en forma de Q" width="800">
  <br>
  <em>Acerca de Qroma y la escena nocturna de la playa</em>
</p>

## Arranque local

Hace falta Node 26.13.1 o posterior (la LTS activa, Lithium) y pnpm 12.21.0. El archivo `.nvmrc` fija Node, y `packageManager` en `package.json` fija pnpm. Si el comando `pnpm` no existe, instálalo una vez con `npm install -g pnpm@12.21.0`.

Ejecuta `pnpm install --frozen-lockfile` y `pnpm dev`. Abre la dirección local que imprima Astro. `pnpm build` comprueba TypeScript y genera el sitio estático en `dist/`. `pnpm preview` sirve esa compilación.

Las librerías del editor están fijadas con número exacto en `package.json`. `pnpm-lock.yaml` repite esas mismas versiones para que la instalación congelada las reinstale igual.

## Crear una promoción

1. Después de la bienvenida, Qroma abre **Biblioteca → Plantillas → Galería**. Pulsa un diseño para verlo y elige **Editar plantilla**, cambia a **Tarjetas** o pulsa **Crear plantilla** para empezar con medidas propias. **Editor** abre el último documento y el logo de **Qroma** te lleva a la galería.
2. Selecciona una capa en la lista o en el lienzo. Al arrastrarla cerca de un borde o del centro del anuncio, las guías la alinean. El botón **Guías magnéticas** permite apagar el ajuste. Usa el inspector para ajustar el contenido y la posición de la capa. En **Al usar la plantilla**, elige las propiedades que podrá cambiar quien produzca la pieza.
3. Abre **Vista previa → Usar plantilla**. La nueva pieza conserva una copia de la composición y la revisión de origen. Si el texto perdería algún renglón, Qroma ajusta el tamaño con el que lo dibuja dentro de su caja. El lienzo y el PNG muestran el mismo ajuste. Cambia los campos habilitados y pulsa **Exportar PNG**.
4. Cada cambio se guarda en IndexedDB en el navegador y origen actuales. Para mover la plantilla a otra computadora, usa **Compartir .qroma** y luego **Biblioteca → Importar .qroma**. El paquete contiene el documento y sus archivos. Limpiar los datos del sitio elimina la biblioteca local.
5. En una capa de foto, **Propiedades → Imagen → Zoom de la foto** acerca la imagen del 100 al 800 % sobre el encuadre elegido. Ajusta **Posición horizontal** y **Posición vertical** para centrar el detalle dentro del marco. El zoom se guarda con el diseño y conserva la foto original. En una pieza, **Permitir ajustar y retocar foto** habilita el encuadre, la posición, el tamaño, el giro, la opacidad, la mejora y el reflejo.
6. Para retocar una foto, pulsa **Retocar foto**. En el diálogo, **Quitar fondo claro** trabaja desde los bordes y protege regiones blancas encerradas. Acerca la foto y usa **Desplazar** para navegar. El contorno del pincel muestra el área que **Borrar** o **Recuperar** va a tocar. Puedes deshacer y rehacer trazos o pulsar **Ver original** para comparar. **Aplicar retoque** guarda la máscara junto con la foto original.

En una plantilla, usa **Mayús + clic** en el lienzo o en la lista para añadir o quitar capas de una selección. Arrastra una de las seleccionadas para moverlas juntas. En **Propiedades**, puedes alinearlas y, si hay al menos tres, distribuirlas con la misma separación entre bordes.

Con una sola foto editable seleccionada, mantén **Mayús** sobre ella y gira la rueda para acercar o alejar alrededor del puntero. Mueve el mouse sin pulsar sus botones para recorrer la imagen dentro del marco y suelta **Mayús** para guardar el encuadre en un solo paso de Deshacer. Pulsa **Esc** durante el gesto para descartarlo.

Para guardar una selección, elige **Capas → Agrupar**. Selecciona el grupo en el panel para cambiar su nombre, posición o tamaño proporcional. Para editar una capa por separado, selecciónala en la lista de capas. **Copiar grupo** y **Pegar** lo llevan a otra plantilla en la misma pestaña. **Exportar grupo** descarga un `.qroma` con sus capas e imágenes. Puedes importarlo como plantilla y volver a copiar el grupo cuando lo necesites.

Haz **doble clic** en un texto del lienzo para cambiar su contenido. **Enter** o un clic fuera guardan el cambio. **Mayús + Enter** agrega un renglón y **Esc** descarta el borrador. Usa el inspector para ajustar tipografía, tamaño y espaciado. En una pieza, puedes editar el texto que Diseño dejó habilitado.

En una capa de texto, abre **Propiedades → Estilo por palabra**, elige una palabra y ajusta su color, peso o tamaño. El titular se sigue editando desde un solo campo. Cuando cambias el contenido, Qroma busca las palabras que siguen apareciendo en el mismo orden y conserva su estilo. Entre coincidencias, las palabras nuevas heredan el estilo de la posición que reemplazan. Si el cambio abarca más de 256 inserciones o borrados de palabras, Qroma compara por posición entre el inicio y el final que siguen iguales.

En **Propiedades → Contorno y sombra**, ajusta el grosor y el color del contorno o la intensidad de la sombra. Pon el grosor o la intensidad en cero para apagar ese efecto. Las piezas heredan los efectos de su plantilla.

En **Forma**, elige **Arco editable** o **Anillo editable**. Desde **Propiedades → Apariencia**, ajusta el grosor como porcentaje del radio. En el arco también puedes elegir el inicio, la apertura y las puntas de flecha. El inicio de 0° apunta hacia arriba y la apertura avanza en sentido horario. Usa 360° para cerrar el arco. Cambiar el ancho y alto de la capa permite dibujar una elipse.

En los formatos estándar (18 tamaños predefinidos para banners web, redes sociales, correo y panorámicos: `1080×1080`, `1080×1350`, `1080×1520`, `1080×1920`, `1200×628`, `1200×800`, `1200×450`, `1280×720`, `1600×900`, `1920×1080`, `480×1200`, `1360×140/180/200`, `600×200`, `400×120`, `300×250` y `728×90`), el recuadro ámbar indica los márgenes de seguridad recomendados por Qroma; en lienzos personalizados desde `640×450` px calcula un margen proporcional (~5 %). Puedes mostrarlos u ocultarlos con **Márgenes de seguridad** en la barra inferior. La vista previa y el PNG muestran la composición final del anuncio.

### Capacidades completas del motor

El editor, el chat IA **BYOK**, el CLI y el MCP comparten exactamente el mismo motor de dibujo, medición y exportación:

- **Composición y maquetación:** plantillas → piezas con `source.id`/`source.revision`, multiselección, guías magnéticas, rotación sobre pivote de 9 puntos (`pivot`), `transform-layers`, grupos completos (`group`, `rename-group`, `ungroup`, `transform-group`, `duplicate-group`, `insert-group`), máscaras de recorte (`clipTo` con texto recto/curvo, rectángulo redondeado, círculo, globo o forma rellena), espejo horizontal/vertical (`flip`/`flipY`), modos de mezcla (`multiply`, `screen`, `overlay`), anclaje inteligente (`anchor` en `outside`/`edge`/`inside`, por `word`/`match`/`line`/`zone`, `fit`, `fitWidth`, `matchRotation`, `offsetX`/`offsetY`) y ajuste de contenedores individuales o tarjetas gemelas (`fit-container`).
- **Tipografía y efectos (15 fuentes WOFF2 + símbolos):** `Arial` (Arimo), `Inter Variable`, `Georgia` (Gelasio), `Courier New` (Cousine), `Barlow Condensed`, `Montserrat`, `Lora`, `Oxanium`, `Atkinson Hyperlegible Next`, `Bricolage Grotesque`, `Fraunces`, `IBM Plex Mono`, `Anton`, `Bangers` y `Caveat`, con cursiva auténtica en `Arial`, `Inter Variable` y `Barlow Condensed`, más `Qroma Symbols` y `Qroma Symbols 2`. Incluye `style-word` (por índice, frase `match` o renglón `line`, con pastillas continuas `highlight` y sombra por palabra), `tracking`, `leading`, `verticalAlign`, `textBalance`, `decorative`, `textCurve` (`-100..100 %`), `textRing` 360° (con `textRingUprightBottom`), `textMarquee` repetido, contorno, `textHollow`, resaltado por renglón, sombra `soft`/`hard` con desplazamiento, extrusión 3D (`textExtrude`) y degradado lineal en texto.
- **Fotos, recortes y retoque (198 recursos en 6 categorías):** `tecnologia` (58), `reparacion` (15), `memes` (16), `garabatos` (76), `collage` (17) y `estilo-de-vida` (16), todos con `background`, `note`, `crop`, `dominantColors` y `opaqueBounds` cuando son transparentes (7 recortes además incluyen `contentBox`/`contentZones`: `studio-garabato-alto-letrero`, `studio-garabato-monito-plan`, `studio-nota-adhesiva`, `studio-hoja-papel-cuadriculado`, `studio-papel-rasgado`, `studio-sello-lacre` y `studio-marco-instantaneo`). 11 marcos (`plain`, `photoRound`, `photoOval`, `photoRounded`, `photoChamfer`, `photoArch`, `photoStamp`, `photoTorn`, `photoBlob`, `photoPolaroid`, `photoFilm`), fondo de papel `trackColor`, zoom `100–800 %`, filtros (`bw`, `warm`, `cool`, `contrast`, `duotone` y semitono `risograph`), tono (`photoBrightness`/`photoContrast`/`photoSaturation`), `blur`, desvanecimiento de bordes (`photoFadeSide`/`photoFadeAmount`), `photoVignette`, velo de color, borde calcomanía (`photoSticker*`), sombra de silueta (`photoShadow*`), `clear-light` y pincel de máscara reversible.
- **Fondos, distintivos, logos y gráficos:** 8 fondos (incluido `backgroundAurora`), 11 distintivos, 13 logos y **133 estilos gráficos** en 11 grupos: *Gráficos* (27, incl. `ticket` con perforación configurable `lineDash`/`stroke`/`symbolColor`, `ruleLine`, `divider`, `dimensionLine`, globos `speechBubble`/`thoughtBubble`/`shoutBubble`, `arc`, `ring`, `spotlight`, `speedLines`, `connector`), *Pinceladas* (15), *Equipos* (10), *Venta y servicio* (9, incl. `qrCode` nativo ISO/IEC 18004 nivel M/H con logo central y estilos `square`/`rounded`/`dots`), *Editorial* (16), *Eventos* (8), *Reacciones* (8), *Infografía* (18, incl. `progressBar`, `ratingStars`, `barChart` vertical/horizontal con `patternFill`, `sparkline` con `chartShowPeaks` y `donutChart` con texto central), *Tecnología* (10), *Tramas* (7, incl. `patGrain` y `patHalftone`) y *Diagonales* (5). Todos los estilos rellenos admiten degradados, bordes sólidos/degradados (`badgeBorder*`), `frameCut`, `padding`, `blur`, vidrio esmerilado `backdropBlur` (`0–60 px`) y sombra `soft`/`hard`.
- **Conectores inteligentes (`connector`):** puertos `auto`/`top`/`right`/`bottom`/`left`/`center`, llamadas interiores (`0.01..0.99`), rutas `straight`/`elbow`/`chamfer`/`curve`, trazo `solid`/`dashed`/`dotted`, contorno cómic, remates `none`/`dot`/`arrow`/`target`, separación `gap` y `avoidObstacles`.

## Kit de diseño local

Desde el botón **Kit** en el riel de herramientas guardas recursos reutilizables en IndexedDB: logos, fotos para memes o carteles, colores y textos.

- **Logos y fotos:** sube archivos PNG, WebP o JPG e insértalos con un clic conservando su proporción. Al exportar un `.qroma`, los recursos utilizados se incrustan automáticamente en el paquete.
- **Paleta de colores:** agrega o edita colores en hexadecimal (`#rrggbb`). La paleta aparece en los selectores de color del inspector y se puede aplicar a texto, rellenos o fondos nuevos.
- **Textos rápidos:** guarda frases, avisos o llamadas a la acción reutilizables.

## Diseño asistido por IA (BYOK)

Activa el modo **IA** desde la barra superior del editor para conversar sobre el anuncio abierto y generar o iterar diseños con el mismo motor de composición local:

1. Pulsa el icono de llave (**Configurar IA**) en el encabezado del chat y elige **Google Gemini** o **OpenAI-compatible** (OpenAI, OpenRouter, Ollama local o LM Studio).
2. Introduce tu API Key. Qroma consulta automáticamente los modelos compatibles disponibles con tu clave y los muestra en un desplegable (con opción para escribir otro manualmente). La clave se guarda únicamente en tu navegador (`localStorage`, o en `sessionStorage` si activas guardar solo en esta pestaña) y se envía directamente al proveedor elegido, sin backend intermedio.
3. Al recibir un encargo, el agente local consulta el catálogo y tu **Kit de diseño**, mide el contraste, las cajas tipográficas y los márgenes de seguridad con una vista previa PNG, corrige avisos y entrega el diseño editable directamente en el lienzo.

**Ollama local desde el sitio publicado.** El botón **Ollama local** usa `http://127.0.0.1:11434/v1` y no pide clave. Por defecto, Ollama solo acepta llamadas del navegador desde `localhost`. Si abres Qroma en otro origen, como GitHub Pages, listar modelos y el chat fallan con un error de conexión o CORS hasta que permitas ese origen. En Linux, agrega este drop-in y reinicia Ollama:

```bash
sudo mkdir -p /etc/systemd/system/ollama.service.d
sudo tee /etc/systemd/system/ollama.service.d/origins.conf >/dev/null <<'EOF'
[Service]
Environment="OLLAMA_ORIGINS=https://maggots555.github.io"
EOF
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

El origen va **sin ruta** (cambia `https://maggots555.github.io` por tu dominio si lo alojas aparte). `OLLAMA_ORIGINS=*` también funciona, pero cualquier sitio que abras podría usar tus modelos locales.

## Crear arte con Codex o CLI

Abre el repositorio en Codex e invoca `$qroma-diseno`. La skill arma una receta a partir de una plantilla del catálogo, un lienzo en blanco o un archivo `.qroma` y revisa el resultado. El script usa el mismo lienzo, retoque y empaquetado que Qroma. Deja un PNG y una plantilla `.qroma` independiente que puedes importar en la biblioteca. Usa los recursos incluidos en la instalación o en el archivo de origen y funciona en local.

Desde la raíz del repositorio puedes probar el flujo sin Codex.

```bash
node scripts/qroma-arte.mjs catalogo
node scripts/qroma-arte.mjs catalogo frecuencia-studio
node scripts/qroma-arte.mjs catalogo --partes fotos,formas,fuentes --categoria garabatos --buscar "orgullo, calma" --limite 20 --compacto
node scripts/qroma-arte.mjs catalogo --parte esquema --operaciones fit-container,connect --compacto
node scripts/qroma-arte.mjs catalogo --recurso studio-laptop --vista
node scripts/qroma-arte.mjs catalogo --recursos studio-headphones,studio-laptop --vista
node scripts/qroma-arte.mjs abrir "mi diseño.qroma"
node scripts/qroma-arte.mjs medir --imagen foto=./foto.png --vista
node scripts/qroma-arte.mjs medir scripts/ejemplos/audifonos.json --vista --compacto
node scripts/qroma-arte.mjs medir serie.json --vista --solo-avisos
node scripts/qroma-arte.mjs componer scripts/ejemplos/audifonos.json
node scripts/qroma-arte.mjs componer serie.json ./salida --laminas 2,4 --actualizar
```

`catalogo` devuelve los recursos y el esquema de la receta. Cada foto trae `background`, `note` y `crop` (`focusX`, `focusY`, `photoZoom`). `crop` es un punto de partida. Con un ID muestra las capas y los márgenes de la plantilla. `--recurso` pide la ficha de una foto, un logo, un gráfico o una forma. `width` y `height` son la caja del dibujo en píxeles, no el tamaño de la miniatura. En una forma, `paint` dice si se pinta con `color` o con `ink`. Con `--vista` guarda su miniatura y deja la ruta en `vista`. `abrir` inspecciona un archivo local y devuelve su base para usarla en una receta. `medir` devuelve el informe como JSON en la consola. Con `--vista` también guarda una miniatura y no escribe el PNG ni el `.qroma`. `componer` guarda el PNG y el archivo editable en una subcarpeta nueva dentro de Descargas del sistema (con respaldo automático en la carpeta temporal si Descargas no está disponible). Puedes pasar un directorio existente como argumento adicional solo si quieres guardar en otra ruta. Se requiere Chromium. Si falta, instala el de Playwright con `pnpm exec playwright install chromium` o fija `QROMA_CHROMIUM` con su ruta.

#### Las 6 herramientas MCP

- `qroma_catalogo`: consulta `plantillas`, `fotos`, `formas`, `fuentes` (incluidas `italicFonts` y `symbols`) y `esquema`. Admite `id`, `recurso`, `recursos` (2 a 8 fichas; con `vistaPrevia: true` devuelve hoja de contacto PNG), `parte`, `partes` (2 a 5 secciones), `categoria`, `buscar`, `limite` (1 a 100), `operaciones` y `compacto: true`.
- `qroma_abrir`: inspecciona un `.qroma` local (`ruta`, `vistaPrevia: true` opcional) y devuelve capas, grupos, `safeArea`, `embeddedAssetIds` y `base`.
- `qroma_medir`: evalúa una `receta`, una `serie` (2 a 12 láminas), un `archivo` `.json` local (preferiblemente ruta absoluta), una `frase` suelta o solo `imagenes` (inspección previa de dimensiones, orientación, fondo, `opaqueBounds`, `dominantColors` y hoja de contacto con `vistaPrevia: true`). Admite `laminas`, `compacto`, `soloAvisos`, `vistaPrevia` y `vistaAnimacion` (storyboard de 4 cuadros).
- `qroma_componer`: exporta `.png`, `.qroma` y video animado (`.mp4`, `.webm`, `.gif`) desde `receta`, `serie` o `archivo` (incrustando `imagenes` locales; admite `laminas`, `directorio`, `calidadVideo` y `actualizar: true`).
- `qroma_comparar`: compara dos `.qroma` (`original`, `revision`) y devuelve `changedPixels`, `bounds` y una miniatura con diferencias en rosa.
- `qroma_presentar`: ensambla y exporta series y presentaciones completas a **PDF**, **PowerPoint (`.pptx`)** con notas y transiciones, o **video animado (MP4/WebM/GIF)** con música offline, micro-SFX y remasterización de `.qroma` existentes.

#### Las 19 operaciones de receta (`changes`)

| Categoría | Operaciones | Detalles clave |
| --- | --- | --- |
| Capas y orden | `add`, `edit`, `remove`, `move` | `before`/`after` en `add`; combinación parcial de `design`/`connector` en `edit`; `pivot` al girar; `clipTo` |
| Rotación y acomodo | `rotate`, `align`, `distribute`, `transform-layers` | `pivot` (defecto `center`), `relative`; `gap` fijo en `distribute` (2+ capas); transformación rígida sin agrupar |
| Anclaje y ajuste | `anchor`, `fit-container` | `outside`/`edge`/`inside`, `word`/`match`/`line`/`zone`, `fit`/`fitWidth`, `matchRotation`, `offsetX`/`offsetY`; ajuste individual o grupal `containers` |
| Texto y foto | `style-word`, `retouch` | `index`/`match`/`line` (`ink`, `bold`, `italic`, `fontSize`, `highlight`, `shadowColor`); `clear-light` y `brush` (`erase`/`restore`) |
| Conectores | `connect` | `end` (`start`/`end`), `to`, `side` (`auto`/`top`/`right`/`bottom`/`left`/`center`) o callouts `0..1`, `gap`, `avoidObstacles` |
| Grupos | `group`, `rename-group`, `ungroup`, `transform-group`, `duplicate-group`, `insert-group` | Ciclo completo con giro rígido sobre `pivot` e inserción desde plantillas del catálogo |

#### Series y carruseles (`serie`)

En lugar de `receta`, pasa `serie` (2 a 12 láminas) con `base`, `palette` opcional, `tokens`, `shared`, `panoramic` (capas continuas en `0 .. ancho * láminas`), `stripPreview: true` (hoja de contacto sin márgenes) y `slides: [{ name, theme?: "dark" | "light", tokens?, changes, palette? }]`. Los temas `"dark"` y `"light"` resuelven referencias `"$nombre"` en `shared`, `panoramic` y cada lámina.

#### Los 32 códigos de aviso de `qroma_medir`

Los avisos accionables salen primero y los informativos (*info*) al final:
- **Texto y tipografía:** `TEXT_SHRUNK`, `TEXT_CLIPPED`, `WORD_BROKEN`, `HIGHLIGHT_SPLIT`, `MISSING_GLYPH`, `ORPHAN_WORD` *(info)*, `DETACHED_UNIT` *(info)*, `UNBALANCED_LINES` *(info)*, `LINE_GLYPH_COLLISION` *(info)*
- **Legibilidad, cobertura y margen:** `LOW_CONTRAST`, `TEXT_COVERED`, `LOGO_COVERED`, `OUTSIDE_SAFE_AREA`, `WRONG_PAINT_FIELD`
- **Contenedores, globos, recortes y conectores:** `CONTAINER_EMPTY_SPACE` *(info)*, `BUBBLE_OVERLAP` *(info)*, `CONNECTOR_CROSSING` *(info)*, `CUTOUT_CONTENT_OVERFLOW` *(info)*, `CUTOUT_TEXT_PROXIMITY` *(info)*, `DECORATION_OVERLAP` *(info)*
- **Fotos y retoque:** `CLEAR_LIGHT_ON_DARK`, `PHOTO_HEAVY_CROP` *(info)*, `PHOTO_LOW_RES` *(info)*
- **Gráficas y códigos QR:** `CHART_REF_LABEL_OVERLAP`, `CHART_REF_LINE_VALUE_OVERLAP` *(info)*, `CHART_VALUE_LABEL_OVERLAP` *(info)*, `QR_LOW_CONTRAST`, `QR_TOO_SMALL`, `QR_TRUNCATED`, `QR_LOGO_TOO_LARGE`
- **Acuerdo visual:** `PALETTE_COLOR` *(info)*, `PALETTE_FONT` *(info)*

### Conectar el MCP local

Si quieres llamar esas funciones desde Codex, ejecuta este comando desde la raíz de Qroma y abre un chat nuevo. El MCP se comunica por la entrada y salida del proceso local.

```bash
codex mcp add qroma -- node "$PWD/scripts/qroma-mcp.mjs"
```

`qroma_catalogo` consulta los recursos. Cada foto incluye `background`, `note` y `crop`. `id` abre una plantilla. `recurso` abre una foto, un logo, un gráfico o una forma; con `vistaPrevia: true` adjunta su miniatura. `width` y `height` son la caja del dibujo en píxeles. Usa `parte` para una sección o `partes: ["fotos", "formas", "fuentes"]` para recibir varias en una llamada. Elige un selector. Envía la receta a `qroma_medir`, ajusta lo que haga falta y pasa la receta corregida a `qroma_componer` para obtener la miniatura y los archivos. Medir y componer reciben el mismo argumento `receta`. Medir acepta `vistaPrevia` para ver el anuncio sin escribir archivos. Componer acepta `directorio`: una carpeta existente donde se crea la subcarpeta de esa exportación.

Para continuar un diseño existente, usa `qroma_abrir` con `ruta` y, si quieres ver el diseño, `vistaPrevia: true`. El resultado incluye el documento, los márgenes de seguridad y el objeto `base` que puedes pegar en la receta. Usa una ruta absoluta o relativa al directorio de trabajo del MCP. Las imágenes y máscaras incrustadas acompañan a la copia. Cada capa conserva su ID para poder elegirla como `{ "id": "id-de-la-capa" }` si su nombre está repetido.

```json
{
  "name": "Mi diseño · nueva versión",
  "base": { "type": "qroma", "path": "mi diseño.qroma" },
  "changes": [{ "op": "edit", "layer": { "id": "id-de-la-capa" }, "set": { "text": "Nuevo título" } }]
}
```

La medición devuelve las cajas de las capas visibles y los renglones con su ancho en píxeles. En `layers[].text`, `requestedFontSize` es el tamaño solicitado y `fontSize` es el que se dibuja. El Trazo de señal calcula su tamaño a partir del símbolo y devuelve `requestedFontSize: null`. La medición de texto usa la caja tipográfica de los renglones. El contorno y la sombra se ven en la miniatura de exportación.

Cada aviso en `warnings` identifica la capa por nombre e índice desde cero, de atrás hacia delante. `TEXT_SHRUNK` indica cuántos píxeles se redujo la letra. `TEXT_CLIPPED` indica que faltan caracteres en el dibujo. `LOW_CONTRAST` indica que el texto no se separa del fondo: `ratio` es el contraste medido y `minimum` es el mínimo para ese tamaño (3 en títulos grandes y 4.5 en el resto). Si falla una palabra, el aviso incluye `word` con su índice desde cero. `TEXT_COVERED` indica que una capa dibujada encima tapa una palabra al menos 8 px de ancho y 8 px de alto: `cover` es esa capa y `word` es la palabra. Una capa que quedó detrás del texto no avisa. `CLEAR_LIGHT_ON_DARK` indica que `clear-light` se aplicó a una foto de fondo oscuro: no lo quita y puede borrar luces. En los formatos con guía activa, `OUTSIDE_SAFE_AREA` indica cuántos píxeles cruzan el margen de seguridad el texto, los logos o los distintivos. En `safeAreaClearancePx`, un valor positivo indica espacio libre y uno negativo indica que la capa cruzó ese borde. `qroma_medir` con `vistaPrevia: true` adjunta la miniatura y no genera archivos. Con `frase` en lugar de `receta` mide un texto suelto (`text`, `font`, `fontSize`, `bold`) y no escribe archivos.

`LOGO_COVERED` nombra la capa que tapa el logo en `cover` y estima el porcentaje de píxeles cubiertos en `coveredPercent`. El mismo aviso aparece en **Vista previa** del editor.

En el editor, agrega **Forma → Conector**. Arrastra sus extremos sobre una capa para fijarlos, o usa **Extremos del conector** para elegir la capa y ajustar la posición, el grosor y los remates. Mantén Alt al soltar un extremo para dejarlo libre sobre cualquier capa. Los extremos fijos siguen la caja de su referencia al moverla, girarla o redimensionarla. Al borrar esa referencia, el extremo queda libre en su última posición.

En una receta, agrega un gráfico con `style: "connector"`. Ajusta `set.color` y, dentro de `set.connector`, `thickness` en píxeles, `startCap` y `endCap` (cada uno admite `none`, `dot` o `arrow`). Después usa `connect` para colocar cada extremo. Con `to`, las coordenadas van de 0 a 1 dentro de la caja de la capa. Al omitir `to`, son píxeles del anuncio. `qroma_medir` devuelve la posición final de los dos extremos en píxeles.

```json
{"op":"connect","layer":"Llamada","end":"start","to":"Foto del equipo","x":0.25,"y":0.5}
```

En una capa de texto encogida, `TEXT_SHRUNK` puede incluir `recommendedBox` con el `width` y `height` sugeridos en píxeles para conservar el tamaño solicitado. La sugerencia conserva el ancho cuando basta con dar altura. También aparece junto al tamaño de letra en el inspector. Después de ajustar la caja, vuelve a medir para comprobar la composición.

En una foto, `contactShadow` es la fuerza de la sombra de apoyo, de 0 a 1. 0 la apaga. 0.4 deja una sombra corta y suave bajo el producto. El mismo número se usa en el inspector, donde se muestra como porcentaje.

Usa `qroma_comparar` con dos archivos `.qroma` para revisar una edición. La miniatura muestra en rosa lo que cambió sobre la revisión. El informe cuenta los cambios a tamaño real en `changedPixels` y devuelve su caja en `bounds`. El mismo renderizador del PNG dibuja por franjas para limitar la memoria de la comparación. Si son visualmente iguales, el conteo es cero y la caja es `null`. Si sus dimensiones difieren, Qroma alinea las esquinas superiores izquierdas y marca también el área añadida o retirada.

```json
{"original":"banner-original.qroma","revision":"banner-revisado.qroma"}
```

Si el cliente solo muestra **Connection closed**, ejecuta `pnpm qroma:diagnostico` desde Qroma. La prueba abre el mismo servidor, verifica la inicialización MCP y consulta el catálogo con Chromium. Los registros de stderr indican si llegó a cargar dependencias, inicializar la conexión, abrir Chromium o ejecutar la herramienta. Si una solicitud falla mientras la conexión sigue abierta, su respuesta también identifica la etapa. Cuando el cliente cancela una solicitud o se cierra la conexión, Qroma detiene el navegador de esa llamada y limpia cualquier exportación que quedó a medias.

Para cambiar la apariencia de una palabra, usa `style-word` con el nombre o ID de la capa y un `index` desde cero. Los espacios separan palabras y la puntuación queda con la palabra que acompaña. Puedes usar `set: null` para restaurar el formato general de esa palabra. `qroma_medir` conserva los renglones y la caja del titular en un solo bloque de texto. Su lista `text.words` indica el renglón, el color, el peso, la cursiva activa, el tamaño y la caja (`x`, `y`, `width`, `height`) de cada palabra, en píxeles del anuncio.

Usa **Cursiva** junto a **Negrita** para cambiar toda la capa, o **Estilo por palabra** para cambiar solo una palabra. En la receta, `set.italic` activa o desactiva la cursiva de la capa. En `style-word`, `set.italic: null` devuelve la palabra al estilo general. Consulta `italicFonts` en `qroma_catalogo` para ver las familias con cursiva auténtica. Al medir una frase suelta puedes enviar también `frase.italic`.

`anchor` coloca una capa respecto a otra y deja el resultado en `x` e `y`. `layer` es la que se mueve, `to` es la referencia, `word` es el índice opcional si `to` es texto, `side` es `left`, `right`, `top` o `bottom` y `gap` son píxeles. El lado separa los bordes y el otro eje centra las dos cajas. No guarda la relación: si mueves la referencia, vuelve a anclar.

```json
{"op":"style-word","layer":"Titular","index":1,"set":{"ink":"#0132d4","bold":true,"fontSize":80}}
```

Para trabajar con grupos en una receta, usa `group` con `name` y los nombres de sus `layers`. Puedes aplicar `rename-group`, `transform-group`, `duplicate-group` o `ungroup` por nombre de grupo. `insert-group` copia un grupo de una plantilla del catálogo. En estas operaciones, `x` e `y` son la posición de la esquina superior izquierda en píxeles y `scale` es el factor que se aplica al tamaño actual. `qroma_medir` devuelve la caja del grupo y los nombres de sus capas.

```json
{"op":"insert-group","template":"recursos-servicios","group":"Diagnóstico","name":"Bloque del anuncio","x":56,"y":24,"scale":0.85}
```

En `add` o `edit` de una capa de foto, usa `photoZoom` entre 1 y 8 para acercar la imagen sobre el ajuste `fit`. Un factor de 1 equivale al 100 % y es el que usan los diseños que omiten el campo. Usa `focusX` y `focusY` entre 0 y 1 para desplazar el detalle dentro del marco.

```json
{"op":"edit","layer":"Acercamiento","set":{"fit":"cover","photoZoom":3.75,"focusX":0.25,"focusY":0.35}}
```

Las pruebas del script y del MCP se ejecutan con `pnpm test:e2e tests/agent.spec.ts`. Ese comando vuelve a compilar el editor local antes de abrir el navegador.

### Usar una foto local en el MCP

Envía `imagenes` junto a `receta` en `qroma_medir` y vuelve a enviar la misma lista a `qroma_componer`. Cada imagen tiene un `id` único que puedes usar como `assetId` al crear o editar una capa. La `ruta` puede ser absoluta o relativa al directorio de trabajo del MCP. Qroma acepta JPG, PNG y WebP de hasta 24 MB y 50 megapíxeles por archivo.

```json
{
  "imagenes": [{ "id": "foto-taller", "ruta": "/ruta/al/taller.png" }],
  "receta": {
    "name": "Banner de mantenimiento",
    "base": { "type": "blank", "width": 1122, "height": 1402 },
    "changes": [
      {
        "op": "add",
        "kind": "photo",
        "name": "Fotografía del taller",
        "set": { "assetId": "foto-taller", "width": 1122, "height": 1402, "fit": "cover" }
      }
    ]
  }
}
```

Agrega `vistaPrevia: true` a la llamada de medición para revisar el encuadre. Al componer, el `.qroma` incluye las imágenes que quedaron en uso y se puede abrir en otro equipo. Si un `id` coincide con otro adjunto o con un recurso del catálogo o del archivo de origen, elige una clave distinta. `imagenes` es un argumento de las herramientas del MCP local.

### Degradado en distintivos

Selecciona una cápsula o placa rectangular y elige **Degradado** en **Relleno del distintivo**. Ajusta el color inicial, el final y el ángulo en grados. Si vuelves a **Sólido**, Qroma conserva el color final y el ángulo para la próxima vez.

```json
{"op":"edit","layer":"Agenda tu mantenimiento","set":{"color":"#f52540","design":{"gradientFill":true,"endColor":"#941326","angle":90}}}
```

### Formas circulares en una receta

`qroma_catalogo` anuncia `arc` y `ring` con sus ajustes iniciales. Para dibujar un arco, usa `arcStart` de 0° a 360°, `arcSweep` de 1° a 360° y `arcArrowheads` con `none`, `start`, `end` o `both`. En ambas formas, `arcThickness` va de 2 a 80 % del radio. El anillo y el arco de 360° dibujan un contorno cerrado con el centro transparente.

```json
{"op":"add","kind":"graphic","name":"Flecha de retorno","set":{"style":"arc","color":"#0132d4","design":{"arcStart":300,"arcSweep":140,"arcThickness":26,"arcArrowheads":"end"}}}
```

## Formato

El documento JSON v1 contiene dimensiones lógicas y un arreglo de capas ordenadas de atrás hacia delante. El campo opcional `groups` referencia capas de esa lista. Una pieza lleva `source.id` y `source.revision` y conserva los grupos de esa revisión. La definición y la validación de entrada están en `src/editor/model.ts`. Las referencias `assetId` y `maskId` identifican imágenes inmutables. El archivo ZIP con extensión `.qroma` reúne `template.json`, `assets.json` y los recursos en `assets/`.

El texto guarda el nombre elegido en **Tipografía**. Qroma dibuja con los archivos regular y negrita de su catálogo. Arial, Inter Variable, Georgia y Courier New se dibujan con Arimo, Inter, Gelasio y Cousine, respectivamente. Las demás familias se dibujan con sus propios archivos. Como el `.qroma` guarda el nombre, abrir un diseño con una tipografía nueva requiere una versión del editor que ya la incluya. [Catálogo de fuentes y licencias](public/assets/fonts/LEEME.txt)

## Por dónde empezar a leer el código

- **Seguir un cambio desde el editor hasta el guardado.** Empieza en `edit` y sigue a `save`. La primera conserva el estado anterior para deshacer. La segunda guarda los cambios en orden, incluso si la persona sigue escribiendo. [Editor](src/editor/Editor.tsx) · [Almacenamiento local](src/editor/storage.ts)
- **Entender qué puede cambiar una pieza.** `useTemplate` espera a que la plantilla tenga una revisión guardada y `copyPiece` conserva esa referencia. [Editor](src/editor/Editor.tsx) · [Modelo del documento](src/editor/model.ts)
- **Entender el PNG y el archivo editable.** `exportPNG` dibuja las capas al tamaño original. `share` empaqueta el documento con sus recursos y `unpack` lo recupera como una copia que se puede seguir editando. [Lienzo y PNG](src/editor/Scene.tsx) · [Intercambio de archivos .qroma](src/editor/storage.ts)

## Verificación

- `pnpm build` comprueba tipos y genera el sitio estático en `dist/`.
- `pnpm test:rapido` ejecuta las pruebas unitarias.
- `pnpm exec playwright install chromium` y `pnpm test:e2e` recorren el lienzo local en el puerto 4399. Puedes apuntar a Chromium instalado con `QROMA_CHROMIUM=/ruta/a/chromium`.

## Licencia

Este proyecto se distribuye bajo la licencia [MIT](LICENSE).

### Foto de muestra

La capa de auriculares usa `public/assets/headphones.webp`, generada con la herramienta integrada ImageGen. Se puede reemplazar desde el inspector.

<details><summary>Prompt de generación</summary>

A single premium pair of matte graphite black wireless over-ear studio headphones isolated on genuinely transparent background. Photoreal high-end industrial product photography. Floating upright in three-quarter view, headband leaning 22 degrees clockwise to the RIGHT, earcups to the left and lower right, beautifully visible crisp brushed black aluminium shells and thick black soft leather ear cushions, finely ribbed fabric texture on inner band. Cool studio softboxes give a subtle lavender rim light, silver graphite highlights. Frame whole headphones tightly with small even clear margins. No text, logo, lettering, icons, props, base, cables, floor or backdrop. Square composition.

</details>
