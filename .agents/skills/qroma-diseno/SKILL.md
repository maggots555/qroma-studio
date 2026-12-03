---
name: qroma-diseno
description: Crea, adapta y exporta anuncios y arte editable con los recursos nativos de Qroma. Úsala cuando pidan componer un diseño, adaptar una plantilla, retocar una foto de la biblioteca o entregar un archivo .qroma y su PNG.
---

# Crear arte en Qroma

Trabaja desde la raíz de Qroma, donde están `package.json` y `src/editor/`. Usa el catálogo instalado como fuente de fotos, logos, fuentes y formas. Redacta el texto y decide la composición según el encargo. Renderiza y retoca con Qroma. Si falta una foto específica, identifica cuál falta y plantea una composición con los recursos disponibles.

## Clientes

Codex llama las herramientas por su nombre: `qroma_catalogo`, `qroma_abrir`, `qroma_medir`, `qroma_componer` y `qroma_comparar`. OpenCode las agrupa en el servidor `qroma` y se invocan desde Code Mode, por ejemplo `tools.qroma.qroma_catalogo`. Los argumentos son los mismos.

`align` y `distribute` fallan si alguna capa está bloqueada. Acomoda primero y bloquea después.

Cada foto del catálogo trae `background`, `note` y `crop` (`focusX`, `focusY`, `photoZoom`). `crop` es un punto de partida, no una garantía. Para ver una foto, un logo, un gráfico o una forma, pide `recurso` y `vistaPrevia: true`. La ficha trae `width` y `height` en píxeles de la caja del dibujo, no de la miniatura. En una forma, `paint` dice si se pinta con `color` o con `ink`. La `plate` de un logo solo sirve para verlo: no la copies al anuncio. No uses `id` para un recurso: `id` es una plantilla.

Si `background` es `dark`, no uses `clear-light`: no quita ese fondo y puede borrar luces. `qroma_medir` avisa `CLEAR_LIGHT_ON_DARK` y nombra la capa. Si es `transparent`, tampoco hace falta: el fondo ya está recortado.

Pide `vistaPrevia: true` al medir para ver el anuncio antes de exportar. No escribe archivos. Pasa `directorio` a `qroma_componer` si los archivos deben quedar en una carpeta existente. Cada ejecución crea una subcarpeta nueva.

## Flujo

1. Consulta el catálogo con `qroma_catalogo` si el MCP está conectado. En consola usa `node scripts/qroma-arte.mjs catalogo`. Pide `parte` (`plantillas`, `fotos`, `formas`, `fuentes` o `esquema`) cuando no necesites el catálogo entero. No la combines con `id` ni con `recurso`. Las formas traen `note` cuando el giro o el texto no se adivinan: la flecha apunta a la derecha y el sello no lleva texto. El resultado completo incluye el esquema JSON de la receta y la ficha de cada foto. Para ver una foto, un logo, un gráfico o una forma, pide su `recurso` y `vistaPrevia: true`, o `node scripts/qroma-arte.mjs catalogo --recurso <id> --vista`.
2. Para partir de una plantilla, pide sus capas y márgenes con `qroma_catalogo` y su `id`, o con `node scripts/qroma-arte.mjs catalogo <id>`. Para empezar en blanco, elige el ancho y alto en píxeles. Usa el tamaño pedido y respeta los márgenes de seguridad cuando el catálogo indique uno.
   Si el usuario entregó un `.qroma`, inspecciónalo con `qroma_abrir` y su campo `ruta`, o con `node scripts/qroma-arte.mjs abrir <archivo.qroma>`. Pide `vistaPrevia: true` al MCP si quieres ver el original. Usa el objeto `base` devuelto y conserva las imágenes o máscaras del diseño que sigan en uso.
3. Si el tamaño del título importa, mídelo antes de armar el cartel: `qroma_medir` con `frase` (`text`, `font`, `fontSize`, `bold` y, si hace falta, `width`, `tracking` y `leading`). No escribe archivos ni usa `vistaPrevia`. Después prepara una receta con `name`, `base` y `changes`. Aplica los cambios en orden y elige por nombre exacto las capas existentes. Si hay dos con el mismo nombre, usa `{ "id": "id-de-la-capa" }`. Usa los identificadores de recursos que devolvió el catálogo o que incluye el archivo.
4. Mide la receta con `qroma_medir` o con `node scripts/qroma-arte.mjs medir <receta.json>`. Pide `vistaPrevia: true`, o `--vista` en consola, para ver el anuncio antes de exportar. Usa los renglones, el tamaño de letra dibujado, la caja de cada palabra (`text.words` con `x`, `y`, `width` y `height`) y los píxeles que cruzan el margen de seguridad para decidir si hace falta ajustar el diseño. Revisa en especial `TEXT_CLIPPED`, `TEXT_COVERED`, `LOW_CONTRAST`, `CLEAR_LIGHT_ON_DARK` y compara `fontSize` con `requestedFontSize` si el tamaño del texto importa. `LOW_CONTRAST` trae `ratio` y `minimum`: si `ratio` es menor, cambia la tinta o el fondo. Si el aviso incluye `word`, el problema es esa palabra. `TEXT_COVERED` trae `cover` y `word`: una capa dibujada encima tapa esa palabra. Una capa que quedó detrás no avisa.
5. Llama `qroma_componer` con la misma receta, ya corregida si hizo falta. Pasa `directorio` si los archivos deben quedar en una carpeta existente. En consola usa `node scripts/qroma-arte.mjs componer <receta.json> [directorio-de-salida]`. La salida da las rutas del PNG y el archivo editable. Cada ejecución crea una carpeta nueva dentro del directorio elegido o temporal del sistema.
6. Revisa la miniatura del MCP o abre el PNG local. Comprueba el contraste, los efectos y los cruces entre capas. Corrige la receta y vuelve a componer cuando haga falta. Entrega los dos archivos e indica las dimensiones.

## Propiedades y operaciones

- `base` acepta `{"type":"template","id":"frecuencia-studio"}`, `{"type":"blank","width":1080,"height":1080}` o `{"type":"qroma","path":"mi diseño.qroma"}`. La composición se exporta como una plantilla independiente.
- Usa `add` con `kind`, `name` y `set`. El nombre indicado en `add` identifica el gráfico aunque el estilo tenga otro nombre en la galería. Usa `edit` con `layer` y `set`. Incluye `locked: false` al editar una capa bloqueada. `remove` elimina una capa y `move` la acomoda por índice desde cero, de atrás hacia delante.
- `x`, `y`, `width`, `height` y `fontSize` usan píxeles del anuncio. `rotation` usa grados. `opacity`, `focusX`, `focusY` y `contactShadow` van de 0 a 1. `contactShadow` es la fuerza de la sombra de apoyo bajo una foto: 0 la apaga y 0.4 deja una sombra corta y suave. Un entero de 2 a 100 en la receta se lee como ese porcentaje. Usa `ink` para la tinta del texto y `color` para el relleno. Usa `design` para parámetros como el color final de un degradado, el contorno y la sombra del texto.
- Para destacar una palabra en la misma capa, usa `style-word` con `layer`, `index` desde cero y `set` con `ink`, `bold` o `fontSize`. Los espacios separan palabras y la puntuación acompaña a la palabra. `set: null` restaura el formato general. Reescribe la capa con `edit` e inspecciona sus renglones y `text.words` con `qroma_medir`.
- `align` opera sobre dos o más capas desbloqueadas. Pasa `layers`, `axis` y `fraction` con 0, 0.5 o 1 para alinear por el borde inicial, centro o borde final. `distribute` separa tres o más capas sobre el eje indicado.
- `anchor` coloca una capa respecto a otra y deja el resultado en `x` e `y`. No guarda la relación: si mueves la referencia, vuelve a anclar. `layer` es la que se mueve, `to` es la referencia, `word` es el índice opcional si `to` es texto, `side` es `left`, `right`, `top` o `bottom` y `gap` son píxeles. El lado separa los bordes y el otro eje centra las dos cajas. El giro sale de la esquina superior izquierda.
- Si varias capas forman un bloque que conviene reutilizar, usa `group` con `name` y `layers`. `transform-group` mueve su esquina superior izquierda con `x` e `y` o cambia su tamaño proporcional con `scale`. `insert-group` copia un grupo de una plantilla del catálogo mediante `template` y `group`. Consulta la caja y las capas de cada grupo con `qroma_medir`.
- Para órbitas, indicadores y flechas circulares usa `arc` o `ring` como estilo de gráfico. En `design`, `arcThickness` es un porcentaje del radio. Para un arco, `arcStart` parte de 0° arriba, `arcSweep` avanza en sentido horario y `arcArrowheads` acepta `none`, `start`, `end` o `both`. El anillo y el arco de 360° quedan cerrados.
- Para `retouch`, indica la capa de foto y una lista de `actions`. `clear-light` con `tolerance` quita el fondo claro que conecta con el borde. `brush` usa modo `erase` o `restore`, `diameter` en píxeles de la máscara y `points` como proporciones de la foto original, con `x` y `y` de 0 a 1. El .qroma conserva la foto y la máscara por separado.

Para ver una receta completa basada en una plantilla, abre `scripts/ejemplos/audifonos.json`. Los comandos requieren las dependencias de Qroma y Chromium. Si el equipo carece de Chromium, usa `pnpm exec playwright install chromium` o configura `QROMA_CHROMIUM` con la ruta del ejecutable disponible.
