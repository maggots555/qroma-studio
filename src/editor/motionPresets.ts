import { blank, layer, type TemplateDocument } from "./model";

/**
 * Plantillas de muestra ya coreografiadas con el motor de animación de Qroma Studio (Fases 1–7.2).
 * Se muestran en la Biblioteca con la insignia «Animada» listas para reproducir y exportar a MP4/GIF.
 */

/**
 * Plantilla vertical (1080×1350) para lanzamiento de producto con aurora viva (`flow`),
 * banda `textMarquee` en cinta continua, titular `maskUp` + `blurIn`, foto `wipeUp` + `zoomPan`
 * y botón CTA con `zoomIn` + `nudge`.
 */
export function motionLaunchPreset(): TemplateDocument {
  const doc = blank("Lanzamiento Motion", 1080, 1350);
  return {
    ...doc,
    id: "lanzamiento-motion",
    motion: { speed: 0.9, holdSeconds: 2.2, ambientBackground: "flow" },
    layers: [
      layer("background", "Fondo aurora", {
        width: 1080,
        height: 1350,
        style: "backgroundAurora",
        color: "#0b1120",
        design: { middleColor: "#1d4ed8", endColor: "#e11d48", angle: 45, balance: 55 },
        locked: true,
      }),
      layer("text", "Banda superior", {
        x: 0,
        y: 66,
        width: 1080,
        height: 54,
        style: "textMarquee",
        font: "IBM Plex Mono",
        fontSize: 26,
        bold: true,
        ink: "#38bdf8",
        text: "NUEVA COLECCIÓN · EDICIÓN LIMITADA · ENVÍO HOY · ",
        editable: ["text"],
        motion: { idle: "marquee" },
      }),
      layer("text", "Titular lanzamiento", {
        x: 72,
        y: 170,
        width: 936,
        height: 220,
        font: "Bricolage Grotesque",
        fontSize: 80,
        bold: true,
        ink: "#f8fafc",
        design: { leading: 1.06 },
        text: "Potencia ligera\npara crear hoy",
        editable: ["text"],
        motion: { entrance: "blurIn", textReveal: "maskUp", exit: "blurOut", step: 0 },
      }),
      layer("photo", "Producto principal", {
        x: 72,
        y: 430,
        width: 936,
        height: 520,
        assetId: "studio-laptop",
        fit: "cover",
        style: "photoRounded",
        design: { cornerRadius: 28 },
        editable: ["asset", "crop"],
        motion: { entrance: "wipeUp", camera: "zoomPan", exit: "zoomOut", step: 2 },
      }),
      layer("text", "Subtítulo oferta", {
        x: 72,
        y: 996,
        width: 936,
        height: 92,
        font: "Inter Variable",
        fontSize: 32,
        ink: "#cbd5e1",
        design: { leading: 1.35 },
        text: "Diseño silencioso, batería de 18 horas y pantalla calibrada de fábrica.",
        editable: ["text"],
        motion: { entrance: "fadeUp", exit: "fade", step: 3 },
      }),
      layer("badge", "Botón CTA", {
        x: 240,
        y: 1140,
        width: 600,
        height: 86,
        color: "#fbbf24",
        ink: "#0b1120",
        font: "Bricolage Grotesque",
        fontSize: 32,
        bold: true,
        text: "Conoce la nueva serie",
        design: { cornerRadius: 400 },
        editable: ["text"],
        motion: { entrance: "zoomIn", idle: "nudge", exit: "zoomOut", step: 4 },
      }),
    ],
  };
}

/**
 * Plantilla cuadrada (1080×1080) para datos y KPI con fondo `backgroundHalo` en `breathe`,
 * anillo `progressRing` con `dataReveal`, cifra `countUp`, texto `typewriter` y CTA `bounceIn`.
 */
export function motionKpiPreset(): TemplateDocument {
  const doc = blank("Reporte KPI Vivo", 1080, 1080);
  return {
    ...doc,
    id: "reporte-kpi-vivo",
    motion: { speed: 0.9, holdSeconds: 2.2, ambientBackground: "breathe" },
    layers: [
      layer("background", "Fondo halo", {
        width: 1080,
        height: 1080,
        style: "backgroundHalo",
        color: "#162033",
        design: { endColor: "#0b1120" },
        locked: true,
      }),
      layer("text", "Etiqueta trimestre", {
        x: 72,
        y: 72,
        width: 560,
        height: 36,
        font: "IBM Plex Mono",
        fontSize: 22,
        bold: true,
        ink: "#38bdf8",
        text: "RESULTADOS Q4 · CRECIMIENTO",
        editable: ["text"],
        motion: { entrance: "fadeDown", step: 0 },
      }),
      layer("text", "Titular KPI", {
        x: 72,
        y: 124,
        width: 936,
        height: 150,
        font: "Bricolage Grotesque",
        fontSize: 64,
        bold: true,
        ink: "#f8fafc",
        design: { leading: 1.08 },
        text: "Adopción récord\nen clientes activos",
        editable: ["text"],
        motion: { entrance: "blurIn", textReveal: "lines", step: 1 },
      }),
      layer("graphic", "Anillo meta", {
        x: 72,
        y: 330,
        width: 360,
        height: 360,
        style: "progressRing",
        color: "#1e293b",
        ink: "#38bdf8",
        text: "Meta anual",
        design: { progress: 88, stroke: 24 },
        motion: { entrance: "fadeUp", dataReveal: true, step: 2 },
      }),
      layer("text", "Cifra principal", {
        x: 480,
        y: 370,
        width: 528,
        height: 120,
        font: "Bricolage Grotesque",
        fontSize: 96,
        bold: true,
        ink: "#fbbf24",
        text: "+42.5 %",
        editable: ["text"],
        motion: { entrance: "fadeUp", countUp: true, step: 2 },
      }),
      layer("text", "Detalle KPI", {
        x: 480,
        y: 500,
        width: 528,
        height: 160,
        font: "IBM Plex Mono",
        fontSize: 28,
        bold: true,
        ink: "#cbd5e1",
        design: { leading: 1.38 },
        text: "Retención mensual en máximos históricos ★",
        editable: ["text"],
        motion: { textReveal: "typewriter", step: 3 },
      }),
      layer("badge", "Resumen cierre", {
        x: 72,
        y: 860,
        width: 936,
        height: 88,
        color: "#1d4ed8",
        ink: "#f8fafc",
        font: "Inter Variable",
        fontSize: 30,
        bold: true,
        text: "Listo para exportar en MP4, GIF o PowerPoint",
        design: { cornerRadius: 400 },
        editable: ["text"],
        motion: { entrance: "bounceIn", idle: "shimmer", step: 4 },
      }),
    ],
  };
}
