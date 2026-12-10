import { blank, layer, type TemplateDocument } from "./model";

/**
 * Arma la plantilla de muestra «Invitación de evento» en formato vertical (1080×1350).
 * Declara un acuerdo de cuatro colores y dos fuentes, y deja editables los textos del evento.
 */
export function eventInvitation(): TemplateDocument {
  const doc = blank("Invitación de evento", 1080, 1350);
  return {
    ...doc,
    id: "invitacion-evento",
    palette: {
      colors: ["#f6f1e7", "#1f2933", "#c45c26", "#eadbc8"],
      fonts: ["Fraunces", "Montserrat"],
    },
    layers: [
      layer("background", "Fondo", { width: 1080, height: 1350, color: "#f6f1e7", locked: true }),
      layer("graphic", "Trama editorial", {
        style: "patNotebook", x: 0, y: 0, width: 1080, height: 1350,
        ink: "#eadbc8", opacity: 0.7, locked: true,
      }),
      layer("graphic", "Marco", {
        style: "frame", x: 64, y: 76, width: 952, height: 1198,
        color: "#c45c26", design: { stroke: 45 }, locked: true,
      }),
      layer("graphic", "Destello", {
        style: "star4", x: 500, y: 128, width: 80, height: 80, color: "#c45c26",
      }),
      layer("text", "Encabezado", {
        text: "TE INVITAMOS A", x: 120, y: 235, width: 840, height: 48,
        font: "Montserrat", fontSize: 28, bold: true, align: "center", ink: "#c45c26",
        design: { tracking: 8 }, editable: ["text"],
      }),
      layer("text", "Título", {
        text: "Noche de\nMúsica y Café", x: 120, y: 310, width: 840, height: 300,
        font: "Fraunces", fontSize: 96, bold: true, align: "center", ink: "#1f2933",
        design: { leading: 1.08 }, editable: ["text"],
      }),
      layer("graphic", "Separador", {
        style: "divider", x: 340, y: 650, width: 400, height: 22, color: "#c45c26",
      }),
      layer("text", "Descripción", {
        text: "Encuentro abierto con música acústica,\ncharlas breves y mesa de libros.",
        x: 140, y: 710, width: 800, height: 130,
        font: "Montserrat", fontSize: 32, bold: false, align: "center", ink: "#1f2933",
        design: { leading: 1.32 }, editable: ["text"],
      }),
      layer("graphic", "Icono fecha", {
        style: "calendarIcon", x: 205, y: 895, width: 46, height: 48, color: "#c45c26",
      }),
      layer("text", "Fecha y hora", {
        text: "SÁBADO 24 DE OCTUBRE · 19:00 H", x: 270, y: 902, width: 630, height: 44,
        font: "Montserrat", fontSize: 28, bold: true, align: "left", ink: "#1f2933",
        editable: ["text"],
      }),
      layer("graphic", "Icono lugar", {
        style: "pinIcon", x: 210, y: 970, width: 36, height: 48, color: "#c45c26",
      }),
      layer("text", "Lugar", {
        text: "Casa Cultural del Parque · Sala Norte", x: 270, y: 978, width: 630, height: 44,
        font: "Montserrat", fontSize: 28, bold: false, align: "left", ink: "#1f2933",
        editable: ["text"],
      }),
      layer("badge", "Entrada", {
        style: "plain", text: "ENTRADA LIBRE · CUPO LIMITADO",
        x: 220, y: 1105, width: 640, height: 76,
        color: "#1f2933", ink: "#f6f1e7", font: "Montserrat", fontSize: 26, bold: true, align: "center",
        editable: ["text"],
      }),
    ],
  };
}

/**
 * Arma la plantilla de muestra «Cartel de evento» en formato flyer (1080×1520).
 * Combina degradado, trama diagonal con mezcla screen, halo radial y distintivo con borde.
 */
export function concertPoster(): TemplateDocument {
  const doc = blank("Cartel de evento", 1080, 1520);
  return {
    ...doc,
    id: "cartel-evento",
    palette: {
      colors: ["#141326", "#f8fafc", "#f59e0b", "#7c3aed"],
      fonts: ["Bricolage Grotesque", "IBM Plex Mono"],
    },
    layers: [
      layer("background", "Fondo", {
        width: 1080, height: 1520, style: "gradientLinear", color: "#141326",
        design: { endColor: "#7c3aed", angle: 215 }, locked: true,
      }),
      layer("graphic", "Trama diagonal", {
        style: "patStripes", x: 0, y: 0, width: 1080, height: 1520,
        ink: "#f8fafc", opacity: 0.08, blend: "screen", locked: true,
      }),
      layer("graphic", "Halo superior", {
        style: "spotlight", x: 520, y: 60, width: 520, height: 520,
        color: "#f59e0b", opacity: 0.28, blend: "screen", design: { balance: 45 }, locked: true,
      }),
      layer("badge", "Etiqueta", {
        style: "badgeSquare", text: "FESTIVAL DE OTOÑO",
        x: 84, y: 96, width: 390, height: 60,
        color: "#f59e0b", ink: "#141326", font: "IBM Plex Mono", fontSize: 24, bold: true, align: "center",
        editable: ["text"],
      }),
      layer("graphic", "Icono música", {
        style: "musicNote", x: 896, y: 94, width: 76, height: 92, color: "#f59e0b",
      }),
      layer("text", "Titular", {
        text: "SONIDOS\nEN VIVO", x: 84, y: 230, width: 912, height: 390,
        font: "Bricolage Grotesque", fontSize: 156, bold: true, align: "left", ink: "#f8fafc",
        design: { leading: 0.96, textShadowOpacity: 0.5, textShadowColor: "#141326" },
        editable: ["text"],
      }),
      layer("graphic", "Acento", {
        style: "steppedAccentLine", x: 84, y: 660, width: 520, height: 22, color: "#f59e0b",
      }),
      layer("text", "Cartelera", {
        text: "TRÍO HORIZONTE · LUNA ELÉCTRICA\nBANDA DEL SUR · INVITADOS ESPECIALES",
        x: 84, y: 740, width: 912, height: 170,
        font: "IBM Plex Mono", fontSize: 30, bold: true, align: "left", ink: "#f8fafc",
        design: { leading: 1.45 }, editable: ["text"],
      }),
      layer("text", "Detalles", {
        text: "VIERNES 14 DE NOVIEMBRE · 20:30 H\nFORO CENTRAL · AV. DEL PARQUE 420",
        x: 84, y: 1030, width: 912, height: 130,
        font: "IBM Plex Mono", fontSize: 28, bold: false, align: "left", ink: "#f59e0b",
        design: { leading: 1.45 }, editable: ["text"],
      }),
      layer("badge", "Boletos", {
        style: "badgeCut", text: "REGISTRO EN LÍNEA · ACCESO 19:30 H",
        x: 84, y: 1270, width: 912, height: 92,
        color: "#141326", ink: "#f8fafc", font: "Bricolage Grotesque", fontSize: 30, bold: true, align: "center",
        design: { badgeBorderWidth: 3, badgeBorderColor: "#f59e0b" },
        editable: ["text"],
      }),
    ],
  };
}

/**
 * Arma la plantilla de muestra «Historia de evento» en formato vertical 9:16 (1080×1920).
 * Reserva aire alrededor de los bordes para que el texto y las placas queden dentro de la zona segura.
 */
export function eventStory(): TemplateDocument {
  const doc = blank("Historia de evento", 1080, 1920);
  return {
    ...doc,
    id: "historia-evento",
    palette: {
      colors: ["#14332a", "#f7eed8", "#f59e0b", "#1f4f42"],
      fonts: ["Fraunces", "Inter Variable"],
    },
    layers: [
      layer("background", "Fondo", {
        width: 1080, height: 1920, style: "gradientLinear", color: "#14332a",
        design: { endColor: "#1f4f42", angle: 165 }, locked: true,
      }),
      layer("graphic", "Trama cruces", {
        style: "patCrosses", x: 0, y: 0, width: 1080, height: 1920,
        ink: "#f7eed8", opacity: 0.08, locked: true,
      }),
      layer("badge", "Aviso", {
        style: "plain", text: "ESTE FIN DE SEMANA",
        x: 280, y: 180, width: 520, height: 68,
        color: "#f59e0b", ink: "#14332a", font: "Inter Variable", fontSize: 28, bold: true, align: "center",
        editable: ["text"],
      }),
      layer("graphic", "Comillas", {
        style: "quoteMarks", x: 470, y: 360, width: 140, height: 106, color: "#f59e0b",
      }),
      layer("text", "Titular", {
        text: "Taller abierto\nde diseño\ny serigrafía", x: 96, y: 520, width: 888, height: 520,
        font: "Fraunces", fontSize: 104, bold: true, align: "center", ink: "#f7eed8",
        design: { leading: 1.12 }, editable: ["text"],
      }),
      layer("graphic", "Separador", {
        style: "divider", x: 340, y: 1110, width: 400, height: 22, color: "#f59e0b",
      }),
      layer("text", "Datos", {
        text: "DOMINGO 18 · 11:00 A 15:00 H\nTALLER COMUNITARIO · PATIO SUR",
        x: 96, y: 1200, width: 888, height: 160,
        font: "Inter Variable", fontSize: 34, bold: true, align: "center", ink: "#f7eed8",
        design: { leading: 1.45 }, editable: ["text"],
      }),
      layer("badge", "Acción", {
        style: "badgeOutline", text: "APARTA TU LUGAR",
        x: 240, y: 1560, width: 600, height: 96,
        color: "#f59e0b", ink: "#f7eed8", font: "Inter Variable", fontSize: 34, bold: true, align: "center",
        editable: ["text"],
      }),
    ],
  };
}
