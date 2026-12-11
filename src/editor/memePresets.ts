import { bubbleContentBounds } from "./bubbleGeometry";
import { insetBox } from "./layerLayout";
import { blank, layer, type LayerData, type TemplateDocument } from "./model";

/**
 * Crea una capa de texto ya encajada y centrada dentro de la zona útil (`contentBox`) de un globo,
 * descontando la cola, los picos y un margen interior opcional.
 */
function textInBubble(
  bubble: LayerData,
  name: string,
  text: string,
  props: Partial<LayerData>,
  margin = 4,
): LayerData {
  const box = insetBox({ x: 0, y: 0, width: 100, height: 40, rotation: 0 }, bubbleContentBounds(bubble), margin);
  return layer("text", name, {
    text,
    ...box,
    font: "Bangers",
    align: "center",
    editable: ["text"],
    ...props,
    design: { verticalAlign: "middle", tracking: 2, leading: 1.06, ...props.design },
  });
}

/**
 * Plantilla estructural «Meme cara a cara» (1080×1080) para diálogos o interrogatorios entre dos personajes.
 * Usa espejo horizontal (`design.flip`), semitono cómic (`patHalftone`), sombra dura (`shadowStyle: "hard"`),
 * los tres tipos de globo con cola direccional y pastillas de resaltado por palabra en el remate.
 */
export function faceOffMemePreset(): TemplateDocument {
  const doc = blank("Meme cara a cara", 1080, 1080);
  const leftBubble = layer("graphic", "Globo izquierdo", {
    style: "speechBubble", x: 84, y: 192, width: 396, height: 222, color: "#fffbeb",
    shapeShadow: 0.9,
    design: { bubbleTailSide: "bottom", bubbleTailOffset: 38, badgeBorderWidth: 6, badgeBorderColor: "#1e1b4b", shapeShadowColor: "#f43f5e", shadowStyle: "hard" },
  });
  const thoughtBubble = layer("graphic", "Globo pensamiento", {
    style: "thoughtBubble", x: 520, y: 184, width: 476, height: 244, color: "#fffbeb",
    shapeShadow: 0.9,
    design: { bubbleTailSide: "bottom", bubbleTailOffset: 62, badgeBorderWidth: 6, badgeBorderColor: "#1e1b4b", shapeShadowColor: "#38bdf8", shadowStyle: "hard" },
  });
  const shoutBubble = layer("graphic", "Globo respuesta", {
    style: "shoutBubble", x: 368, y: 618, width: 344, height: 214, color: "#facc15",
    shapeShadow: 0.9,
    design: { bubbleTailSide: "right", bubbleTailOffset: 48, badgeBorderWidth: 6, badgeBorderColor: "#1e1b4b", shapeShadowColor: "#f43f5e", shadowStyle: "hard" },
  });
  const punchline = "ESTADO REAL: 0%  •  FE: 100%";

  return {
    ...doc,
    id: "meme-cara-a-cara",
    palette: {
      colors: ["#1e1b4b", "#fffbeb", "#facc15", "#f43f5e", "#38bdf8"],
      fonts: ["Anton", "Bangers"],
    },
    layers: [
      layer("background", "Fondo", {
        width: 1080, height: 1080, style: "gradientLinear", color: "#1e1b4b",
        design: { endColor: "#38bdf8", angle: 135 }, locked: true,
      }),
      layer("graphic", "Semitono", {
        style: "patHalftone", x: 0, y: 0, width: 1080, height: 1080,
        ink: "#fffbeb", opacity: 0.14, blend: "screen",
        design: { density: 28, stroke: 110, angle: 90 }, locked: true,
      }),
      layer("text", "Titular", {
        text: "CUANDO PREGUNTAN POR EL AVANCE", x: 60, y: 48, width: 960, height: 96,
        font: "Anton", fontSize: 64, align: "center", ink: "#1e1b4b",
        design: { textHighlightColor: "#facc15", textHighlightOpacity: 1, verticalAlign: "middle" },
        editable: ["text"],
      }),
      layer("graphic", "Tarjeta escena", {
        style: "plain", x: 52, y: 162, width: 976, height: 730, color: "#1e1b4b",
        shapeShadow: 0.9,
        design: { frameCut: 8, badgeBorderWidth: 7, badgeBorderColor: "#fffbeb", shapeShadowColor: "#1e1b4b", shadowStyle: "hard" },
        locked: true,
      }),
      layer("photo", "Personaje izquierdo", {
        assetId: "studio-perrito-mirada-lateral", x: 76, y: 422, width: 396, height: 396,
        fit: "contain", contactShadow: 0.35,
        design: { photoStickerWidth: 14, photoStickerColor: "#fffbeb", photoFilter: "contrast" },
        editable: ["asset", "crop"],
      }),
      layer("photo", "Personaje derecho", {
        assetId: "studio-hamster-dramatico", x: 606, y: 420, width: 390, height: 396,
        fit: "contain", contactShadow: 0.35,
        design: { flip: true, photoStickerWidth: 14, photoStickerColor: "#fffbeb", photoFilter: "warm" },
        editable: ["asset", "crop"],
      }),
      layer("graphic", "Interrogación", {
        style: "questionMark", x: 430, y: 426, width: 66, height: 94, color: "#facc15", rotation: 10,
        design: { badgeBorderWidth: 5, badgeBorderColor: "#fffbeb" },
      }),
      layer("graphic", "Gota estrés", {
        style: "sweatDrop", x: 932, y: 444, width: 56, height: 82, color: "#38bdf8", rotation: 16,
        design: { badgeBorderWidth: 5, badgeBorderColor: "#fffbeb" },
      }),
      leftBubble,
      textInBubble(leftBubble, "Pregunta", "¿Y SÍ QUEDA\nHOY MISMO?", { fontSize: 42, ink: "#1e1b4b" }),
      thoughtBubble,
      textInBubble(thoughtBubble, "Pensamiento", "NO HE ABIERTO\nNI EL ARCHIVO", { fontSize: 34, ink: "#1e1b4b" }),
      shoutBubble,
      textInBubble(shoutBubble, "Respuesta", "¡YA CASI,\nAL 99 %!", { fontSize: 36, ink: "#1e1b4b" }),
      layer("badge", "Etiqueta izquierda", {
        style: "badgeCut", text: "EL CLIENTE", x: 154, y: 818, width: 240, height: 52,
        color: "#f43f5e", ink: "#fffbeb", font: "Anton", fontSize: 28, align: "center",
        design: { badgeBorderWidth: 4, badgeBorderColor: "#fffbeb" }, editable: ["text"],
      }),
      layer("badge", "Etiqueta derecha", {
        style: "badgeCut", text: "YO", x: 716, y: 818, width: 170, height: 52,
        color: "#38bdf8", ink: "#1e1b4b", font: "Anton", fontSize: 28, align: "center",
        design: { badgeBorderWidth: 4, badgeBorderColor: "#fffbeb" }, editable: ["text"],
      }),
      layer("text", "Remate", {
        text: punchline, x: 60, y: 920, width: 960, height: 102,
        font: "Anton", fontSize: 58, align: "center", ink: "#1e1b4b",
        design: { textShadowOpacity: 0.35, textShadowColor: "#fffbeb", shadowStyle: "hard", tracking: 2, verticalAlign: "middle" },
        wordStyles: {
          text: punchline,
          words: [
            { index: 2, ink: "#fffbeb", highlight: "#f43f5e" },
            { index: 5, ink: "#1e1b4b", highlight: "#facc15" },
          ],
        },
        editable: ["text"],
      }),
    ],
  };
}

/**
 * Plantilla estructural «Meme antes y después» (1080×1080) en dos viñetas horizontales con puente intermedio.
 * Combina sombra dura estilo cómic, globos orientados, borde sticker en recortes y stickers de reacción.
 */
export function beforeAfterMemePreset(): TemplateDocument {
  const doc = blank("Meme antes y después", 1080, 1080);
  const topBubble = layer("graphic", "Globo antes", {
    style: "thoughtBubble", x: 428, y: 248, width: 574, height: 284, color: "#f8fafc",
    shapeShadow: 0.85,
    design: { bubbleTailSide: "left", bubbleTailOffset: 60, badgeBorderWidth: 6, badgeBorderColor: "#0f172a", shapeShadowColor: "#22d3ee", shadowStyle: "hard" },
  });
  const bottomBubble = layer("graphic", "Globo después", {
    style: "shoutBubble", x: 78, y: 668, width: 544, height: 326, color: "#facc15",
    shapeShadow: 0.9,
    design: { bubbleTailSide: "right", bubbleTailOffset: 52, badgeBorderWidth: 6, badgeBorderColor: "#0f172a", shapeShadowColor: "#f43f5e", shadowStyle: "hard" },
  });

  return {
    ...doc,
    id: "meme-antes-despues",
    palette: {
      colors: ["#0f172a", "#f8fafc", "#facc15", "#f43f5e", "#22d3ee"],
      fonts: ["Anton", "Bangers"],
    },
    layers: [
      layer("background", "Fondo", { width: 1080, height: 1080, color: "#0f172a", locked: true }),
      layer("graphic", "Trama semitono", {
        style: "patHalftone", x: 0, y: 0, width: 1080, height: 1080,
        ink: "#f8fafc", opacity: 0.12, blend: "screen",
        design: { density: 26, stroke: 95, angle: 90 }, locked: true,
      }),
      layer("text", "Titular", {
        text: "PLAN PERFECTO EN VIERNES", x: 64, y: 48, width: 952, height: 96,
        font: "Anton", fontSize: 70, align: "center", ink: "#0f172a",
        design: { textHighlightColor: "#facc15", textHighlightOpacity: 1, verticalAlign: "middle" },
        editable: ["text"],
      }),
      layer("graphic", "Viñeta superior", {
        style: "plain", x: 56, y: 168, width: 968, height: 378, color: "#0f172a",
        shapeShadow: 0.85,
        design: { frameCut: 10, badgeBorderWidth: 6, badgeBorderColor: "#22d3ee", shapeShadowColor: "#22d3ee", shadowStyle: "hard" },
        locked: true,
      }),
      layer("photo", "Foto antes", {
        assetId: "studio-mapache-sospechoso", x: 76, y: 192, width: 352, height: 342,
        fit: "contain",
        design: { photoStickerWidth: 10, photoStickerColor: "#f8fafc", photoFilter: "cool" },
        editable: ["asset", "crop"],
      }),
      layer("badge", "Hora antes", {
        style: "badgeCut", text: "4:58 PM", x: 452, y: 192, width: 192, height: 54,
        color: "#22d3ee", ink: "#0f172a", font: "Anton", fontSize: 30, align: "center",
        design: { badgeBorderWidth: 4, badgeBorderColor: "#0f172a" }, editable: ["text"],
      }),
      topBubble,
      textInBubble(topBubble, "Texto antes", "ES UN CAMBIO CHICO,\nNO PASA NADA", { fontSize: 36, ink: "#0f172a" }),
      layer("graphic", "Viñeta inferior", {
        style: "plain", x: 56, y: 586, width: 968, height: 438, color: "#0f172a",
        shapeShadow: 0.85,
        design: { frameCut: 10, badgeBorderWidth: 6, badgeBorderColor: "#f43f5e", shapeShadowColor: "#f43f5e", shadowStyle: "hard" },
        locked: true,
      }),
      layer("graphic", "Rayos pánico", {
        style: "speedLines", x: 580, y: 600, width: 430, height: 410,
        color: "#f43f5e", opacity: 0.25, blend: "screen",
        design: { density: 28, balance: 46, angle: 0 }, locked: true,
      }),
      layer("graphic", "Fuego", {
        style: "fireIcon", x: 616, y: 618, width: 66, height: 80, color: "#f43f5e", rotation: -14,
        design: { badgeBorderWidth: 5, badgeBorderColor: "#f8fafc" },
      }),
      layer("graphic", "Rayo", {
        style: "boltComic", x: 928, y: 616, width: 60, height: 86, color: "#facc15", rotation: 16,
        design: { badgeBorderWidth: 5, badgeBorderColor: "#0f172a" },
      }),
      layer("photo", "Foto después", {
        assetId: "studio-zarigueya-en-panico", x: 632, y: 628, width: 356, height: 374,
        fit: "contain",
        design: { photoStickerWidth: 14, photoStickerColor: "#f8fafc", photoFilter: "contrast" },
        editable: ["asset", "crop"],
      }),
      layer("badge", "Hora después", {
        style: "badgeCut", text: "5:00 PM", x: 84, y: 614, width: 192, height: 54,
        color: "#f43f5e", ink: "#f8fafc", font: "Anton", fontSize: 30, align: "center",
        design: { badgeBorderWidth: 4, badgeBorderColor: "#facc15" }, editable: ["text"],
      }),
      bottomBubble,
      textInBubble(bottomBubble, "Texto después", "¡ALGO SE\nROMPIÓ!", { fontSize: 54, ink: "#0f172a" }),
      layer("badge", "Puente", {
        style: "badgeSquare", text: "2 MINUTOS DESPUÉS...", x: 340, y: 540, width: 400, height: 54,
        color: "#facc15", ink: "#0f172a", font: "Anton", fontSize: 28, align: "center", rotation: -2,
        shapeShadow: 0.9,
        design: { badgeBorderWidth: 4, badgeBorderColor: "#0f172a", shapeShadowColor: "#0f172a", shadowStyle: "hard" },
        editable: ["text"],
      }),
    ],
  };
}

/**
 * Plantilla estructural «Expectativa vs. Realidad» (1080×1080) en dos columnas comparativas.
 * Combina pastilla por palabra en el titular, `speedLines` en la columna de caos, stickers
 * `checkMark` / `crossMark` con borde cómic y sombra dura en ambas tarjetas.
 */
export function expectationRealityMemePreset(): TemplateDocument {
  const doc = blank("Meme expectativa vs realidad", 1080, 1080);
  const titleText = "MI SEMANA: PLAN VS CAOS";
  return {
    ...doc,
    id: "meme-expectativa-realidad",
    palette: {
      colors: ["#fefce8", "#18181b", "#10b981", "#f43f5e", "#facc15"],
      fonts: ["Anton", "Bangers"],
    },
    layers: [
      layer("background", "Fondo", { width: 1080, height: 1080, color: "#fefce8", locked: true }),
      layer("graphic", "Semitono papel", {
        style: "patHalftone", x: 0, y: 0, width: 1080, height: 1080,
        ink: "#18181b", opacity: 0.08,
        design: { density: 30, stroke: 95, angle: 90 }, locked: true,
      }),
      layer("text", "Titular", {
        text: titleText, x: 56, y: 52, width: 968, height: 104,
        font: "Anton", fontSize: 66, align: "center", ink: "#18181b",
        design: { verticalAlign: "middle", tracking: 2 },
        wordStyles: {
          text: titleText,
          words: [
            { index: 2, ink: "#18181b", highlight: "#10b981" },
            { index: 4, ink: "#fefce8", highlight: "#f43f5e" },
          ],
        },
        editable: ["text"],
      }),
      // Columna izquierda: expectativa zen.
      layer("graphic", "Tarjeta expectativa", {
        style: "plain", x: 56, y: 184, width: 464, height: 734, color: "#18181b",
        shapeShadow: 0.9,
        design: { frameCut: 8, badgeBorderWidth: 6, badgeBorderColor: "#10b981", shapeShadowColor: "#10b981", shadowStyle: "hard" },
        locked: true,
      }),
      layer("badge", "Etiqueta expectativa", {
        style: "badgeSquare", text: "EXPECTATIVA", x: 112, y: 214, width: 352, height: 60,
        color: "#10b981", ink: "#18181b", font: "Anton", fontSize: 34, align: "center",
        shapeShadow: 0.85,
        design: { badgeBorderWidth: 4, badgeBorderColor: "#fefce8", shapeShadowColor: "#18181b", shadowStyle: "hard" },
        editable: ["text"],
      }),
      layer("graphic", "Palomita", {
        style: "checkMark", x: 408, y: 294, width: 78, height: 62, color: "#10b981", rotation: 10,
        design: { badgeBorderWidth: 5, badgeBorderColor: "#fefce8" },
      }),
      layer("photo", "Foto expectativa", {
        assetId: "studio-capibara-tranquilo", x: 96, y: 314, width: 384, height: 420,
        fit: "contain",
        design: { photoStickerWidth: 14, photoStickerColor: "#fefce8", photoFilter: "warm" },
        editable: ["asset", "crop"],
      }),
      layer("text", "Pie expectativa", {
        text: "PRODUCTIVO Y\nEN PAZ TOTAL", x: 88, y: 760, width: 400, height: 124,
        font: "Bangers", fontSize: 42, align: "center", ink: "#fefce8",
        design: { verticalAlign: "middle", tracking: 2, leading: 1.08 },
        editable: ["text"],
      }),
      // Columna derecha: realidad en llamas.
      layer("graphic", "Tarjeta realidad", {
        style: "plain", x: 560, y: 184, width: 464, height: 734, color: "#18181b",
        shapeShadow: 0.9,
        design: { frameCut: 8, badgeBorderWidth: 6, badgeBorderColor: "#f43f5e", shapeShadowColor: "#f43f5e", shadowStyle: "hard" },
        locked: true,
      }),
      layer("graphic", "Rayos realidad", {
        style: "speedLines", x: 568, y: 192, width: 448, height: 718,
        color: "#f43f5e", opacity: 0.24, blend: "screen",
        design: { density: 26, balance: 48, angle: 0 }, locked: true,
      }),
      layer("badge", "Etiqueta realidad", {
        style: "badgeSquare", text: "REALIDAD", x: 616, y: 214, width: 352, height: 60,
        color: "#f43f5e", ink: "#fefce8", font: "Anton", fontSize: 34, align: "center",
        shapeShadow: 0.85,
        design: { badgeBorderWidth: 4, badgeBorderColor: "#facc15", shapeShadowColor: "#18181b", shadowStyle: "hard" },
        editable: ["text"],
      }),
      layer("graphic", "Tache", {
        style: "crossMark", x: 924, y: 292, width: 68, height: 68, color: "#f43f5e", rotation: -10,
        design: { badgeBorderWidth: 5, badgeBorderColor: "#fefce8" },
      }),
      layer("photo", "Foto realidad", {
        assetId: "studio-gato-gritando", x: 600, y: 314, width: 384, height: 420,
        fit: "contain",
        design: { photoStickerWidth: 14, photoStickerColor: "#fefce8", photoFilter: "contrast" },
        editable: ["asset", "crop"],
      }),
      layer("text", "Pie realidad", {
        text: "OTRO CAFÉ Y\nQUE SEA LO QUE SEA", x: 592, y: 760, width: 400, height: 124,
        font: "Bangers", fontSize: 42, align: "center", ink: "#facc15",
        design: { verticalAlign: "middle", tracking: 2, leading: 1.08 },
        editable: ["text"],
      }),
      layer("text", "Firma", {
        text: "PLANTILLA EDITABLE EN QROMA STUDIO", x: 80, y: 948, width: 920, height: 64,
        font: "Anton", fontSize: 30, align: "center", ink: "#18181b",
        design: { verticalAlign: "middle", tracking: 3 },
        editable: ["text"],
      }),
    ],
  };
}
