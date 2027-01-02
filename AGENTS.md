# AGENTS.md — Guía de desarrollo de Qroma Studio

> **Proyecto**: Qroma Studio, editor de plantillas y diseño gráfico open source en el navegador  
> **Stack**: Astro 7 · React 19 · TypeScript 6 · Konva 10 · IndexedDB · pnpm 12.21 · Node 26.13.1  
> **Modo de ejecución**: 100 % standalone en el navegador, sin backend propietario

---

## Idioma y usuario

**CRITICAL — comunicación:** toda respuesta al usuario va en **español (es-MX)**.
- Explicar el cambio con palabras simples. El usuario programa como aficionado y quiere saber el *por qué*.
- El código que ya está en inglés se deja así, salvo que el cambio obligue a tocarlo.

### Documentación obligatoria dentro del código

- Documenta en español (es-MX) cada función, método, clase y componente que agregues o cuya lógica modifiques, incluidos los auxiliares internos. En JavaScript y TypeScript usa un bloque JSDoc `/** … */` justo antes de la declaración.
- Escribe para alguien que está aprendiendo. Explica qué tarea resuelve esa unidad y, cuando corresponda, qué recibe, qué devuelve o qué cambia. Aclara las unidades y el significado de los valores cuando hagan falta para usarla.
- Dentro de cada bloque con una decisión de negocio, un cálculo, una validación o una transformación, coloca un comentario junto a la lógica que explique qué hace y por qué se hace así. Para un arreglo o catálogo, explica qué representan sus datos y quién los usa. Agrupa las líneas que cumplen un mismo propósito.
- Antes de entregar, revisa los archivos que cambiaste. Completa la documentación que falte en el código nuevo o modificado y corrige los comentarios que hayan quedado desactualizados.

---

## 1. Qué es este repositorio

Qroma Studio es una herramienta web open source que corre completamente en el navegador. Los diseños, las imágenes, las conversaciones de IA y el **Kit de diseño local** se guardan en IndexedDB de ese navegador. Exportar un `.qroma` (ZIP con `template.json`, `assets.json` y `assets/`) permite compartir o trasladar proyectos editables a otra computadora.

```
❌ NUNCA subir node_modules/, dist/, .astro/, .env ni package-lock.json
❌ NUNCA incrustar claves de API, logos propietarios ni datos de contacto reales en el repositorio
✅ El día a día de esta carpeta es pnpm, pruebas unitarias (test:rapido) y pruebas de navegador (test:e2e)
```

### Ordenado por fuera, el mismo potencial para la persona y para la IA

La pantalla sigue ordenada: biblioteca, lienzo e inspector. Eso no esconde funciones. Lo que el motor sabe hacer lo puede usar la persona desde el lienzo o desde las propiedades de esa capa, y lo puede pedir una IA con la receta. Ninguna de las dos se queda con una versión reducida.

Por dentro hay un solo motor de dibujo, medición, retoque y empaquetado. La pantalla, el chat de IA **BYOK (Bring Your Own Key)**, el script `scripts/qroma-arte.mjs` y el MCP (`qroma_catalogo`, `qroma_abrir`, `qroma_medir`, `qroma_componer`, `qroma_comparar`) llaman a esos mismos módulos. No hay un segundo lienzo "para la IA" ni un atajo de la pantalla que la receta no pueda repetir.

Los números significan lo mismo en todos lados: píxeles del anuncio, factores de 0 a 1 y grados, con el mismo nombre que en `model.ts`. `qroma_medir` informa si quedó bien (caja, renglones, márgenes de seguridad, contraste, texto encogido o recortado, logos cubiertos) antes de que `qroma_componer` entregue el diseño. La persona ve ese mismo resultado en el lienzo y en el PNG.

Una capacidad nueva nace en el módulo de ese cálculo. En el mismo cambio se abre en el inspector o en el gesto del lienzo que le corresponde, entra en la receta como un campo del documento y se expone al agente local (`aiAgent.ts`). El control vive junto a la capa que modifica. No se amontona un botón nuevo en la barra por cada función, y tampoco se deja una función solo en la receta o solo en el chat.

El modo IA **BYOK** corre 100 % en el navegador:
- La configuración (proveedor **Google Gemini** o **OpenAI-compatible**, API Key, modelo y URL base) vive en `aiSettings.ts` (`localStorage` o `sessionStorage`) y viaja directo al proveedor elegido sin servidor intermedio.
- Los adaptadores HTTP viven en `aiProviders.ts`. Al traducir esquemas para Gemini, **nunca** se coloca un número dentro de `enum`: esa API solo acepta texto en `enum`.
- El bucle de herramientas vive en `aiAgent.ts` y llama directamente a `agentRender.ts` (`agentCatalog`, `measureTextPhrase`, `measureInBrowser`, `composeInBrowser`), inyectando además el **Brand Kit local** del usuario (`brandKit.ts`).

La importación directa de imágenes por ruta es exclusiva del **MCP local**. Sus herramientas `qroma_medir` y `qroma_componer` aceptan `imagenes: [{ id, ruta }]` junto a `receta`. En el navegador, la persona sube imágenes desde el selector de fotos o desde su **Kit de diseño local**.

```
❌ NUNCA un dibujo, un retoque o un empaquetado distinto en el MCP, el chat BYOK y el navegador
❌ NUNCA una operación que solo pueda usar la receta, o solo la pantalla, o solo el chat IA
❌ NUNCA una operación cuyo resultado el documento v1 no pueda guardar
❌ NUNCA simplificar las unidades en un lado: los números significan lo mismo en el inspector, en la receta y en aiAgent.ts
❌ NUNCA amontonar en la barra un botón por cada función; el control va con la capa que modifica
❌ NUNCA un número dentro de `enum` en el esquema que se envía a Gemini
✅ La persona, la receta y la IA llegan al mismo resultado, con los mismos campos, cada uno dentro de su alcance
✅ Medir antes de exportar, con avisos que nombran la capa y cuántos píxeles cambiaron
✅ Si el motor gana una operación, tests/editor.spec.ts la recorre en la pantalla y tests/agent.spec.ts por el MCP
```

### Consultas al catálogo y revisión del anuncio

- Agrupa en una llamada de `qroma_catalogo` las secciones independientes que el encargo ya requiere. Usa `partes`, por ejemplo `["fotos", "formas", "fuentes"]`, y reutiliza las fichas recibidas durante la generación.
- Después de medir, revisa la vista previa o el PNG incluso si hay cero avisos. Comprueba que el logo se vea completo, en especial junto a diagonales y otros adornos, y verifica legibilidad, contraste y ortografía.

---

## 2. Comandos de esta carpeta

Hace falta Node 26.13.1 o posterior (`.nvmrc`) y pnpm 12.21.0 (`packageManager` en `package.json`). Si `pnpm` no existe: `npm install -g pnpm@12.21.0`.

```bash
pnpm install --frozen-lockfile
pnpm dev          # editor en el navegador, datos locales
pnpm build        # astro check + sitio estático en dist/
pnpm preview      # previsualización local de dist/
pnpm test:e2e     # lienzo local con Playwright en 127.0.0.1:4399
pnpm test:rapido  # cálculos puros y planes sin navegador ni compilación
```

**Pruebas:**
- `pnpm test:rapido` vigila los cálculos que no pintan: planes de arranque y salida, márgenes de seguridad, Brand Kit, adaptadores BYOK, conectores, encuadre, contraste, estilo por palabra, traducción de recetas y validación del documento v1 (`tests/unit/document_examples.json`).
- `pnpm test:e2e` ejecuta `scripts/preview-e2e.mjs` (compila `dist/` y lo sirve en `127.0.0.1:4399`) y corre `editor.spec.ts`, `agent.spec.ts`, `startup.spec.ts` y `aiChat.spec.ts`.
- `tests/aiChat.spec.ts` intercepta con `page.route()` las llamadas a las APIs de Gemini / OpenAI-compatible para probar el flujo BYOK sin consumir créditos reales.
- No hace falta un test por un comentario, un color o un texto del README. El encogido del texto sigue probándose en el navegador: Konva no mide una letra sin lienzo.

---

## 3. Estructura

```
qroma-studio/
├── src/pages/
│   ├── index.astro              # portada estática (landing page); monta Landing.astro sin React
│   └── editor.astro             # aplicación del editor; monta EditorStartup + Editor
├── src/landing/                 # Landing.astro y Landing.css de la portada interactiva
├── src/editor/
│   ├── Editor.tsx               # pantalla principal; ya pasó el tope, no recibe bloques nuevos
│   ├── EditorWorkspace.tsx      # nombre, desplazamiento, zoom y controles del lienzo
│   ├── EditorDialogs.tsx        # montaje de los diálogos del documento abierto
│   ├── Conversations.tsx        # menú de chats y plantillas; no vive dentro de Editor.tsx
│   ├── Scene.tsx                # lienzo Konva
│   ├── Inspector.tsx            # propiedades de la capa elegida
│   ├── Dialogs.tsx              # diálogos (nuevo, vista previa, confirmar salida)
│   ├── BrandKitGallery.tsx      # panel local de logos, fotos, paleta y textos propios
│   ├── BrandColorChoices.tsx    # muestras rápidas sincronizadas con el Brand Kit
│   ├── brandKit.ts              # persistencia del Brand Kit en IndexedDB
│   ├── safeArea.ts              # márgenes de seguridad genéricos por formato
│   ├── AiChat.tsx               # panel de diseño asistido (BYOK)
│   ├── aiSettings.ts            # configuración BYOK en localStorage / sessionStorage
│   ├── AiSettingsDialog.tsx     # diálogo para API Key, proveedor y modelo
│   ├── aiProviders.ts           # adaptadores fetch para Gemini y OpenAI-compatible
│   ├── aiAgent.ts               # bucle de herramientas sobre el motor local
│   ├── model.ts                 # documento v1 y validación Zod
│   ├── storage.ts               # IndexedDB y empaquetado/desempaquetado .qroma
│   ├── database.ts              # esquema IndexedDB (qroma-studio v4)
│   ├── publicUrl.ts             # respeta QROMA_BASE al compilar en subruta
│   ├── presets.ts               # plantillas de muestra incluidas
│   └── studio.css               # estilo compartido; el de una sección nueva no se apila aquí
├── public/                      # icono, fuentes WOFF2 + licencias, fotografías de catálogo
├── scripts/                     # CLI (qroma-arte), MCP (qroma-mcp) y servidor de pruebas e2e
├── tests/                       # pruebas Playwright y pruebas unitarias en tests/unit/
├── pnpm-lock.yaml               # lockfile oficial del repositorio
└── AGENTS.md
```

`dist/`, `.astro/` y `node_modules/` se generan. No se editan.

---

## 4. Reglas de esta app

### Contrato del documento v1 (`model.ts`)

`src/editor/model.ts` valida el documento en el navegador con Zod 4. El `schemaVersion` sigue en `1` hasta que se decida una migración de documentos ya guardados.

El examen de anuncios vive en `tests/unit/document_examples.json`. Cada caso dice si el documento se acepta o se rechaza y `pnpm test:rapido` lo pasa por `documentSchema`. No se cambia `accept` para poner una prueba en verde: se corrige la validación o la regresión que discrepó.

**Sombra corta.** `shapeShadow` solo se guarda en un distintivo o en una forma rellena, según `acceptsShapeShadow` (`src/editor/shapeShadow.ts`).

Una plantilla (`type: "template"`) no lleva `source`. Una pieza (`type: "piece"`) guarda `source.id` y `source.revision` de la plantilla de la que nació, y solo permite cambiar las propiedades marcadas en `editable` (`text`, `asset`, `crop`).

### Imágenes y Kit de diseño local

Solo JPEG, PNG y WebP (hasta 24 MB y 50 megapíxeles). El id de un archivo es opaco (`assetId` / `maskId`); las imágenes del catálogo incluido viven en `bundled` (`src/editor/presets.ts`) y las subidas por el usuario (tanto en capas como en el **Kit de diseño**) se guardan en el almacén `assets` de IndexedDB para que al exportar `.qroma` viajen incrustadas automáticamente.

### Fuentes del anuncio

El JSON guarda uno de los nombres de `fontNames` en `src/editor/model.ts`. Arial, Inter Variable, Georgia y Courier New se dibujan con Arimo, Inter, Gelasio y Cousine. Las demás familias se registran con nombres propios de Qroma para usar sus archivos desde `public/assets/fonts/` incluso si el sistema tiene una fuente con el mismo nombre. Si un archivo no carga, se avisa y no se genera el PNG. No registres Arimo con el nombre Arial: el sistema volvería a ganar. La Inter variable de la interfaz es otra y no mide el texto del anuncio.

La cursiva auténtica usa los WOFF2 de Arial (Arimo), Inter Variable y Barlow Condensed en pesos 400 y 700 (`italicFonts`). `italic` es opcional en el texto de la capa y en el estilo de una palabra. Por palabra, `false` deja el texto recto y `null` en `style-word` vuelve a heredar de la capa.

El relleno degradado de distintivos se activa con `design.gradientFill` en las cápsulas (`plain`) y placas rectangulares (`badgeSquare`) sin imagen. Conserva el contorno y la sombra, y usa `color`, `design.endColor` y `design.angle` en grados.

### Dónde nace cada cosa

Astro no es el lugar de la lógica. `src/pages/index.astro` sirve la portada estática (`src/landing/Landing.astro`) y `src/pages/editor.astro` solo monta `<Editor>` con su bienvenida y estilo. El orden en `src/editor/` sigue cuatro cajones claros:

| Qué es | Dónde nace | Archivos de ejemplo |
| --- | --- | --- |
| La forma del anuncio: campos, tipos y qué puede editar una pieza | `model.ts` | `model.ts` |
| Lo que se ve y se toca | un componente `.tsx` hermano (y su `.css` al lado) | `Scene`, `Inspector`, `Dialogs`, `Library`, `BrandKitGallery`, `AiSettingsDialog`, `LayerPanels`, `DesignFields`, `Retouch` |
| Guardar, leer, archivar, `.qroma`, IndexedDB o llamadas BYOK | el módulo de ese viaje | `storage.ts`, `database.ts`, `localDocuments.ts`, `brandKit.ts`, `chatHistory.ts`, `aiSettings.ts`, `aiProviders.ts`, `aiAgent.ts` |
| Un cálculo o catálogo que no pinta ni guarda | un `.ts` sin JSX | `fonts.ts`, `publicUrl.ts`, `safeArea.ts`, `graphics.ts`, `designs.ts`, `diagonals.ts`, `photoFrame.ts`, `retouchMask.ts`, los `*Presets.ts` |

### Archivos que ya pesan

Un archivo de código que ya pasa de **500 líneas** no crece. El tope se mira con `wc -l` antes de entregar. Si el cambio necesita una función nueva, un bloque de pantalla o una regla de estilo nueva, eso nace en un archivo hermano. El archivo largo solo puede quedar igual o más corto.

Una corrección de un bug dentro de una función que ya existe puede quedarse ahí, si no agrega otra función ni otra sección. No se reescribe un archivo entero solo para bajar el número; sale la zona que el cambio ya iba a tocar.

| Archivo | Líneas (última revisión) | Qué no se le agrega | A dónde sale lo siguiente |
| --- | --- | --- | --- |
| `Editor.tsx` | 1404 | Otra pantalla, otro viaje de guardado o otro bloque de JSX | Un `.tsx` o un `.ts` hermano (`LocalSaveBadge.tsx`, `GithubRepoLink.tsx`, `useUnsavedLeave.tsx`, `useScratchDraft.ts`, `usePublishTemplate.ts`, `useDiscardDraft.tsx`, `startupPlan.ts`) |
| `studio.css` | 1562 | El estilo de una sección que ya tiene componente | Un `.css` junto a ese componente, importado por él |
| `Scene.tsx` | 494 | Otro gesto o adorno del lienzo | Un hermano del lienzo (`sceneMotion.tsx`) |
| `recipeShape.ts` | 518 | Otra familia de la receta | El módulo de esa familia (`recipeDesignFields.ts`, `recipeMotionFields.ts`) |
| `compactCatalog.ts` | 558 | Otro sub-esquema o listado | `designSubSchemas.ts` o un módulo hermano |
| `AiChat.tsx` | 490 | Otro panel o proveedor del chat | Un hermano (`AiSettingsDialog.tsx`, `aiProviders.ts`, `aiModels.ts`, `aiAgent.ts`, `pendingResultPlan.ts`) |
| `Inspector.tsx` | 474 | Otro grupo de propiedades | Un panel hermano (`TypographyFields.tsx`, `BadgeFillFields.tsx`, `BrandColorChoices.tsx`, `MotionFields.tsx`) |

Los tests no entran en este tope.

```
❌ NUNCA subir el número de líneas de un archivo que ya pasó de 500, salvo un arreglo dentro de una función que ya existía
❌ NUNCA dejar el bloque nuevo en el archivo largo "porque partirlo entero no tocaba"
❌ NUNCA actualizar la tabla de líneas con un número inventado: se cuenta con wc -l en el mismo cambio
❌ NUNCA la regla de qué se puede guardar dentro de un componente: nace en model.ts
❌ NUNCA un cálculo, un catálogo o un viaje a IndexedDB dentro de index.astro
❌ NUNCA apilar en studio.css el estilo de una sección que ya tiene su componente
❌ NUNCA esconder Conversaciones dentro del modo IA ni volver a meter esa pantalla en Editor.tsx
❌ NUNCA hacer que el botón IA abra el lienzo o cree un anuncio: solo habilita el chat del anuncio ya abierto
✅ Pantalla nueva = componente .tsx nuevo y, si tiene estilo propio, un .css al lado
✅ Viaje a IndexedDB, ZIP o API externa BYOK = módulo de servicio dedicado
✅ Número, recorte, catálogo o traducción de fuente = archivo .ts sin JSX
✅ Conversaciones es un menú independiente (`Conversations.tsx`). Solo consulta: no crea un lienzo ni un chat nuevo.
✅ La única entrada de una plantilla nueva es Crear plantilla (o importar .qroma como borrador). Descartar cierra el Editor: un recargo no abre una muestra sola. Salir a otro menú pregunta solo si hay cambios sin guardar.
✅ Una acción visible nueva no se entrega si su plan de estado no tiene prueba en `tests/unit/planes.test.ts`.
```

### Frontend

- TypeScript estricto. Sin `any`.
- Texto que escribió una persona se muestra como texto. No lo interpoles en `innerHTML`.
- Versiones de npm fijadas sin `^` ni `~`. pnpm las respeta con `save-exact=true`.
- No subas el resultado de `pnpm build`. Quien clona ejecuta el build.

---

## 5. Referencia rápida

| Tarea | Comando |
| --- | --- |
| Editor local | `pnpm dev` |
| Compilar y comprobar tipos | `pnpm build` |
| Pruebas del lienzo y BYOK | `pnpm test:e2e` |
| Pruebas unitarias sin navegador | `pnpm test:rapido` |
| Instalar dependencias exactas | `pnpm install --frozen-lockfile` |
| Diagnóstico del MCP local | `pnpm qroma:diagnostico` |

---

**Actualizado**: diciembre 2026  
**Editor**: Qroma Studio 2.0.0 · Node 26.13.1 · pnpm 12.21.0
