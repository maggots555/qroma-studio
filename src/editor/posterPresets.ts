import { blank, layer, type TemplateDocument } from "./model";

/**
 * Arma la cita de muestra. Tres colores y dos fuentes, los mismos que declara el acuerdo.
 */
export function quotePoster(): TemplateDocument {
  const doc = blank("Cita en voz baja", 1080, 1350);
  return {
    ...doc,
    id: "cita-voz-baja",
    palette: {
      colors: ["#f6f1e7", "#1f2933", "#c45c26"],
      fonts: ["Fraunces", "Bricolage Grotesque"],
    },
    layers: [
      layer("background", "Fondo", { width: 1080, height: 1350, color: "#f6f1e7", locked: true }),
      layer("graphic", "Acento", {
        x: 96, y: 180, width: 88, height: 8, color: "#c45c26", locked: true,
      }),
      layer("text", "Cita", {
        text: "El silencio también diseña.",
        x: 96, y: 240, width: 888, height: 420,
        font: "Fraunces", fontSize: 84, ink: "#1f2933", align: "left",
        editable: ["text"],
      }),
      layer("text", "Firma", {
        text: "Una nota al margen",
        x: 96, y: 720, width: 700, height: 64,
        font: "Bricolage Grotesque", fontSize: 32, ink: "#c45c26",
        editable: ["text"],
      }),
    ],
  };
}

/**
 * Arma el meme de muestra. Cuatro colores y una fuente, para que el acuerdo alcance a todo lo que se ve.
 */
export function memePoster(): TemplateDocument {
  const doc = blank("Meme del cable", 1080, 1080);
  return {
    ...doc,
    id: "meme-del-cable",
    palette: {
      colors: ["#10141c", "#f8fafc", "#22d3ee", "#f43f5e"],
      fonts: ["Barlow Condensed"],
    },
    layers: [
      layer("background", "Fondo", { width: 1080, height: 1080, color: "#10141c", locked: true }),
      layer("photo", "Teclado", {
        assetId: "studio-keyboard", x: 90, y: 150, width: 900, height: 420,
        fit: "contain", focusX: 0.52, focusY: 0.5, photoZoom: 1.1,
      }),
      layer("graphic", "Retícula", {
        style: "techHex", x: 0, y: 40, width: 1080, height: 560,
        ink: "#22d3ee", opacity: 0.35, blend: "overlay", locked: true,
      }),
      layer("graphic", "Globo", {
        style: "speechBubble", x: 96, y: 560, width: 560, height: 220, color: "#f8fafc",
        shapeShadow: 0.5, design: { shapeShadowColor: "#22d3ee" },
      }),
      layer("text", "Pregunta", {
        text: "¿Y el cable?",
        x: 150, y: 600, width: 450, height: 90,
        font: "Barlow Condensed", fontSize: 48, bold: true, align: "center", ink: "#10141c",
        editable: ["text"],
      }),
      layer("text", "Pie", {
        text: "OTRA VEZ",
        x: 70, y: 840, width: 940, height: 150,
        font: "Barlow Condensed", fontSize: 108, bold: true, align: "center", ink: "#f8fafc",
        design: { textOutlineWidth: 18, textOutlineColor: "#10141c", textShadowOpacity: 0.85, textShadowColor: "#22d3ee" },
        editable: ["text"],
      }),
      layer("badge", "Etiqueta", {
        style: "badgeSquare", text: "MEME", x: 72, y: 64, width: 180, height: 56,
        color: "#f43f5e", ink: "#f8fafc", font: "Barlow Condensed", fontSize: 32, bold: true, align: "center",
        shapeShadow: 0.55, design: { shapeShadowColor: "#22d3ee" },
      }),
    ],
  };
}

/**
 * Arma el meme de muestra «Meme con viñeta» (1080×1080), listo para cualquier tema.
 * Combina trama de lunares, tarjeta redondeada con borde, foto con contraste y velo,
 * cinta adhesiva, conector con codo a 45° enlazado a la foto, globo centrado verticalmente
 * y pie en cursiva auténtica con estilo por palabra.
 */
export function comicMemePoster(): TemplateDocument {
  const doc = blank("Meme con viñeta", 1080, 1080);
  const mainPhoto = layer("photo", "Foto principal", {
    assetId: "studio-capibara-tranquilo", x: 96, y: 187, width: 486, height: 426,
    fit: "cover", focusX: 0.5, focusY: 0.25, photoZoom: 1, style: "photoRounded",
    design: { frameCut: 8, photoFilter: "warm", photoOverlayColor: "#f43f5e", photoOverlayOpacity: 0.08 },
    editable: ["asset", "crop"],
  });
  const calloutTag = layer("badge", "Etiqueta señalada", {
    style: "badgeCut", text: "MODO SIN SEÑAL", x: 648, y: 198, width: 348, height: 62,
    color: "#111827", ink: "#facc15", font: "Barlow Condensed", fontSize: 30, bold: true, align: "center",
    design: { badgeBorderWidth: 3, badgeBorderColor: "#facc15" },
    editable: ["text"],
  });
  const captionText = "\"EN CINCO MINUTOS\nEMPIEZO EN SERIO\"";
  return {
    ...doc,
    id: "meme-con-vineta",
    palette: {
      colors: ["#111827", "#f8fafc", "#facc15", "#f43f5e"],
      fonts: ["Barlow Condensed", "Bricolage Grotesque"],
    },
    layers: [
      layer("background", "Fondo", { width: 1080, height: 1080, color: "#111827", locked: true }),
      layer("graphic", "Trama lunares", {
        style: "patPolka", x: 0, y: 0, width: 1080, height: 1080,
        ink: "#f8fafc", opacity: 0.08, blend: "screen", design: { density: 16, stroke: 75 }, locked: true,
      }),
      layer("graphic", "Halo meme", {
        style: "spotlight", x: 60, y: 115, width: 580, height: 580,
        color: "#facc15", opacity: 0.24, blend: "screen", design: { balance: 48 }, locked: true,
      }),
      layer("badge", "Etiqueta superior", {
        style: "badgeSquare", text: "YO CADA LUNES", x: 84, y: 66, width: 320, height: 60,
        color: "#f43f5e", ink: "#f8fafc", font: "Barlow Condensed", fontSize: 34, bold: true, align: "center",
        shapeShadow: 0.6, design: { badgeBorderWidth: 3, badgeBorderColor: "#facc15", shapeShadowColor: "#facc15" },
        editable: ["text"],
      }),
      layer("graphic", "Destello meme", {
        style: "star4", x: 920, y: 66, width: 62, height: 62, color: "#facc15",
      }),
      layer("graphic", "Tarjeta foto", {
        style: "plain", x: 84, y: 175, width: 510, height: 450, color: "#111827",
        shapeShadow: 0.7, design: { frameCut: 10, badgeBorderWidth: 5, badgeBorderColor: "#f8fafc", shapeShadowColor: "#f43f5e" },
      }),
      mainPhoto,
      layer("graphic", "Cinta adhesiva", {
        style: "tapeStrip", x: 54, y: 172, width: 144, height: 36, rotation: -14, color: "#facc15", opacity: 0.9,
      }),
      calloutTag,
      layer("graphic", "Flecha detalle", {
        style: "connector", color: "#facc15",
        connector: {
          start: { x: 0, y: 0.5, layerId: calloutTag.id },
          end: { x: 0.63, y: 0.2, layerId: mainPhoto.id },
          thickness: 6, startCap: "dot", endCap: "arrow", route: "chamfer", bend: 0.35,
        },
      }),
      layer("graphic", "Globo diálogo", {
        style: "speechBubble", x: 642, y: 375, width: 356, height: 225, color: "#f8fafc",
        shapeShadow: 0.65, design: { shapeShadowColor: "#facc15" },
      }),
      layer("text", "Diálogo", {
        text: "— ¿Tienes un minuto?\n— Ando en modo avión", x: 662, y: 390, width: 316, height: 150,
        font: "Bricolage Grotesque", fontSize: 27, bold: true, align: "center", ink: "#111827",
        design: { leading: 1.24, verticalAlign: "middle" },
        editable: ["text"],
      }),
      layer("text", "Pie meme", {
        text: captionText, x: 72, y: 720, width: 936, height: 270,
        font: "Barlow Condensed", fontSize: 108, bold: true, italic: true, align: "center", ink: "#f8fafc",
        wordStyles: { text: captionText, words: [{ index: 3, ink: "#facc15" }] },
        design: {
          leading: 0.94, verticalAlign: "bottom",
          textOutlineWidth: 16, textOutlineColor: "#111827",
          textShadowOpacity: 0.92, textShadowColor: "#f43f5e",
        },
        editable: ["text"],
      }),
    ],
  };
}
