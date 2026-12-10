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
