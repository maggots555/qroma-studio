import { blank, layer, type TemplateDocument } from "./model";

/**
 * Plantillas base de «carta / álbum» (1080×1350) diseñadas para fotos reales compartidas.
 *
 * Demuestran en el catálogo inicial los recursos nativos de papelería, marcos tintables,
 * sellos de lacre con relieve, cintas washi con trama, película 35 mm numerada y anillo
 * tipográfico ovalado repetitivo, manteniendo las cajas de foto y texto editables.
 */

/** Portada cálida con Polaroid tintada, cinta washi rayada, sello de lacre y subrayado a mano. */
export function keepsakePolaroidCoverPreset(): TemplateDocument {
  const doc = blank("Carta · Portada Polaroid", 1080, 1350);
  return {
    ...doc,
    id: "carta-portada-polaroid",
    palette: {
      colors: ["#faf4eb", "#2a2124", "#6f5960", "#c93843", "#f7ece6", "#e8d5cc"],
      fonts: ["Fraunces", "Caveat", "Atkinson Hyperlegible Next"],
    },
    layers: [
      layer("background", "Fondo", { width: 1080, height: 1350, color: "#faf4eb", locked: true }),
      layer("graphic", "Halo cálido", {
        style: "circle", x: 540, y: 170, width: 520, height: 520,
        color: "#f4d8d4", opacity: 0.55, design: { blur: 90 }, locked: true,
      }),
      layer("graphic", "Textura papel", {
        style: "patPaperFiber", x: 0, y: 0, width: 1080, height: 1350,
        ink: "#b89f92", opacity: 0.22, locked: true,
      }),
      layer("text", "Antetítulo", {
        text: "una cartita en fotos", x: 86, y: 112, width: 908, height: 52,
        font: "Caveat", fontSize: 40, bold: true, align: "center", ink: "#c93843", editable: ["text"],
      }),
      layer("text", "Título", {
        text: "Diez momentos que\nme encantan contigo", x: 86, y: 170, width: 908, height: 168,
        font: "Fraunces", fontSize: 66, bold: true, align: "center", ink: "#2a2124",
        design: { leading: 1.06, textBalance: true }, editable: ["text"],
      }),
      layer("graphic", "Subrayado título", {
        style: "handUnderline", x: 240, y: 342, width: 600, height: 20, color: "#c93843", opacity: 0.85,
      }),
      layer("graphic", "Corazón lateral", {
        style: "handHeart", x: 96, y: 456, width: 76, height: 70, color: "#c93843", rotation: -12, opacity: 0.84,
      }),
      layer("photo", "Foto principal", {
        style: "photoPolaroid", x: 235, y: 388, width: 610, height: 730, rotation: -2,
        assetId: "studio-garabato-amor", fit: "cover", focusX: 0.5, focusY: 0.42,
        shapeShadow: 0.24,
        design: {
          trackColor: "#f7ece6",
          photoFilter: "warmFilm",
          shapeShadowColor: "#3e272b",
          badgeBorderWidth: 0,
        },
        editable: ["asset", "crop"],
      }),
      layer("graphic", "Cinta superior", {
        style: "washiTape", x: 428, y: 364, width: 224, height: 50, rotation: 3,
        color: "#e8d5cc", opacity: 0.88, shapeShadow: 0.12,
        design: { tapePattern: "stripes", shapeShadowColor: "#3e272b" },
      }),
      layer("text", "Pie polaroid", {
        text: "tú y yo, mi equipo favorito", x: 275, y: 988, width: 530, height: 60, rotation: -2,
        font: "Caveat", fontSize: 38, bold: true, align: "center", ink: "#4a393e", editable: ["text"],
      }),
      layer("graphic", "Sello lacre", {
        style: "waxSeal", x: 744, y: 1002, width: 136, height: 136, rotation: 10,
        color: "#b83743", shapeShadow: 0.42,
        design: {
          gradientFill: true, endColor: "#d65d67", angle: 135,
          badgeBorderWidth: 2, badgeBorderColor: "#6e1c24", shapeShadowColor: "#3e1d22",
        },
      }),
      layer("text", "Inicial sello", {
        text: "♥", x: 774, y: 1044.9, width: 62, height: 62, rotation: 10,
        font: "Fraunces", fontSize: 34, bold: true, align: "center", ink: "#faf4eb",
        design: { verticalAlign: "middle" }, editable: ["text"],
      }),
      layer("text", "Dedicatoria", {
        text: "Porque a veces un «te quiero» se queda corto sin contar el porqué.",
        x: 160, y: 1166, width: 760, height: 74,
        font: "Atkinson Hyperlegible Next", fontSize: 25, bold: false, align: "center", ink: "#564349",
        design: { leading: 1.3, textBalance: true }, editable: ["text"],
      }),
    ],
  };
}

/** Retrato ovalado abrazado por un sello tipográfico elíptico repetitivo y sello de lacre lila. */
export function keepsakeOvalRingPreset(): TemplateDocument {
  const doc = blank("Carta · Óvalo con anillo", 1080, 1350);
  return {
    ...doc,
    id: "carta-ovalo-anillo",
    palette: {
      colors: ["#f4eef6", "#2a2124", "#6e4e7a", "#8f6a99", "#faf4eb", "#dfc9e6"],
      fonts: ["Fraunces", "Caveat", "Atkinson Hyperlegible Next"],
    },
    layers: [
      layer("background", "Fondo", { width: 1080, height: 1350, color: "#f4eef6", locked: true }),
      layer("graphic", "Textura papel", {
        style: "patPaperFiber", x: 0, y: 0, width: 1080, height: 1350,
        ink: "#a98db2", opacity: 0.22, locked: true,
      }),
      layer("graphic", "Halo lila", {
        style: "circle", x: 180, y: 170, width: 720, height: 720,
        color: "#dfc9e6", opacity: 0.65, design: { blur: 90 }, locked: true,
      }),
      layer("text", "Anillo ovalado", {
        style: "textRing", text: "PARA TI SIEMPRE",
        x: 204, y: 130, width: 672, height: 780,
        font: "Atkinson Hyperlegible Next", fontSize: 20, bold: true, ink: "#6e4e7a",
        design: {
          angle: 270, tracking: 2.5,
          textRingShape: "ellipse", textRingRepeat: true, textRingUprightBottom: true,
        },
        editable: ["text"],
      }),
      layer("photo", "Foto ovalada", {
        style: "photoOval", x: 320, y: 230, width: 440, height: 580,
        assetId: "studio-garabato-flor", fit: "cover", focusX: 0.5, focusY: 0.5,
        shapeShadow: 0.22,
        design: {
          badgeBorderWidth: 6, badgeBorderColor: "#faf4eb",
          photoFilter: "pastelInstant", shapeShadowColor: "#4e3659",
        },
        editable: ["asset", "crop"],
      }),
      layer("graphic", "Sello lila", {
        style: "waxSeal", x: 846, y: 742, width: 116, height: 116, rotation: -8,
        color: "#8f6a99", shapeShadow: 0.35,
        design: {
          gradientFill: true, endColor: "#b595bf", angle: 135,
          badgeBorderWidth: 2, badgeBorderColor: "#573b60", shapeShadowColor: "#3e2747",
        },
      }),
      layer("text", "Corazón sello", {
        text: "♥", x: 882.1, y: 769.2, width: 52, height: 52, rotation: -8,
        font: "Fraunces", fontSize: 28, bold: true, align: "center", ink: "#faf4eb",
        design: { verticalAlign: "middle" }, editable: ["text"],
      }),
      layer("text", "Etiqueta", {
        text: "los detalles pequeños", x: 140, y: 944, width: 800, height: 46,
        font: "Caveat", fontSize: 36, bold: true, align: "center", ink: "#6e4e7a", editable: ["text"],
      }),
      layer("text", "Título", {
        text: "Ningún detalle alcanza\npara decirte lo linda que eres.", x: 110, y: 996, width: 860, height: 124,
        font: "Fraunces", fontSize: 48, bold: true, align: "center", ink: "#2a2124",
        design: { leading: 1.08, textBalance: true }, editable: ["text"],
      }),
      layer("graphic", "Subrayado lila", {
        style: "handUnderline", x: 240, y: 1126, width: 600, height: 16, color: "#8f6a99", opacity: 0.82,
      }),
      layer("text", "Cuerpo", {
        text: "Cada vez que encuentro algo bonito pienso en tu calma, tu ternura y tus ganas de sonreír.",
        x: 150, y: 1158, width: 780, height: 84,
        font: "Atkinson Hyperlegible Next", fontSize: 25, bold: false, align: "center", ink: "#4c3b54",
        design: { leading: 1.32, textBalance: true }, editable: ["text"],
      }),
    ],
  };
}

/** Interludio nocturno con tira de película 35 mm tintada, etiqueta de negativo y sello cálido. */
export function keepsakeFilmNightPreset(): TemplateDocument {
  const doc = blank("Carta · Interludio 35 mm", 1080, 1350);
  return {
    ...doc,
    id: "carta-noche-pelicula",
    palette: {
      colors: ["#1f1b2e", "#faf4eb", "#f3a683", "#8f382e", "#352432", "#d4c3be"],
      fonts: ["Fraunces", "Caveat", "Atkinson Hyperlegible Next"],
    },
    layers: [
      layer("background", "Fondo", {
        style: "backgroundAurora", width: 1080, height: 1350, color: "#1f1b2e",
        design: { middleColor: "#3c2638", endColor: "#5b322c", angle: 135, balance: 58 }, locked: true,
      }),
      layer("graphic", "Grano fino", {
        style: "patGrain", x: 0, y: 0, width: 1080, height: 1350,
        ink: "#faf4eb", opacity: 0.08, locked: true,
      }),
      layer("photo", "Fotograma 35 mm", {
        style: "photoFilm", x: 86, y: 176, width: 500, height: 890, rotation: -1.5,
        assetId: "studio-garabato-alto-abrazo", fit: "contain", focusX: 0.5, focusY: 0.5,
        shapeShadow: 0.35,
        design: {
          trackColor: "#352432",
          filmLabel: "05A",
          photoFilter: "editorialMatte",
          shapeShadowColor: "#0c0914",
        },
        editable: ["asset", "crop"],
      }),
      layer("graphic", "Sello nocturno", {
        style: "waxSeal", x: 486, y: 954, width: 110, height: 110, rotation: -10,
        color: "#8f382e", shapeShadow: 0.44,
        design: {
          gradientFill: true, endColor: "#b5523f", angle: 135,
          badgeBorderWidth: 2, badgeBorderColor: "#4e1d18", shapeShadowColor: "#0c0914",
        },
      }),
      layer("text", "Corazón nocturno", {
        text: "♥", x: 520.8, y: 978.3, width: 50, height: 50, rotation: -10,
        font: "Fraunces", fontSize: 28, bold: true, align: "center", ink: "#faf4eb",
        design: { verticalAlign: "middle" }, editable: ["text"],
      }),
      layer("graphic", "Destellos", {
        style: "handSparkles", x: 924, y: 184, width: 72, height: 72, color: "#f3a683", opacity: 0.9,
      }),
      layer("text", "Etiqueta", {
        text: "nuestra calma", x: 622, y: 220, width: 374, height: 48,
        font: "Caveat", fontSize: 36, bold: true, align: "left", ink: "#f3a683", editable: ["text"],
      }),
      layer("text", "Título", {
        text: "Nuestras pláticas\nsin reloj.", x: 622, y: 286, width: 374, height: 220,
        font: "Fraunces", fontSize: 56, bold: true, align: "left", ink: "#faf4eb",
        design: { leading: 1.06, textBalance: true }, editable: ["text"],
      }),
      layer("graphic", "Subrayado durazno", {
        style: "handUnderline", x: 622, y: 506, width: 340, height: 18, color: "#f3a683", opacity: 0.85,
      }),
      layer("text", "Cuerpo", {
        text: "Horas tranquilas que se nos van en un suspiro hablando de todo y de nada, guardando un abrazo siempre listo.",
        x: 622, y: 552, width: 374, height: 240,
        font: "Atkinson Hyperlegible Next", fontSize: 25, bold: false, align: "left", ink: "#faf4eb",
        design: { leading: 1.36, textBalance: true }, editable: ["text"],
      }),
      layer("text", "Nota al pie", {
        text: "siempre hay un abrazo aquí\u00a0♥", x: 616, y: 1084, width: 382, height: 64,
        font: "Caveat", fontSize: 32, bold: true, align: "center", ink: "#f3a683",
        design: { leading: 1.08, textBalance: true }, editable: ["text"],
      }),
    ],
  };
}

/** Tira fotomatón vertical de 3 fotos con cintas washi con trama (lunares y fibra) y columna de texto. */
export function keepsakePhotoboothStripPreset(): TemplateDocument {
  const doc = blank("Carta · Tira fotomatón", 1080, 1350);
  return {
    ...doc,
    id: "carta-tira-fotomaton",
    palette: {
      colors: ["#faf3e6", "#2a2124", "#6f5960", "#d96b43", "#f3eadb", "#e6ccb2"],
      fonts: ["Fraunces", "Caveat", "Atkinson Hyperlegible Next"],
    },
    layers: [
      layer("background", "Fondo", { width: 1080, height: 1350, color: "#faf3e6", locked: true }),
      layer("graphic", "Trama cruces", {
        style: "patCrosses", x: 0, y: 0, width: 1080, height: 1350,
        ink: "#ccb89d", opacity: 0.28, design: { density: 16 }, locked: true,
      }),
      layer("graphic", "Base tira", {
        style: "plain", x: 96, y: 120, width: 372, height: 1090, rotation: -2,
        color: "#f3eadb", shapeShadow: 0.24,
        design: {
          frameCut: 3, badgeBorderWidth: 2, badgeBorderColor: "#d9c8b4", shapeShadowColor: "#3e2e1d",
        },
        locked: true,
      }),
      layer("photo", "Foto 1", {
        style: "photoRounded", x: 124, y: 152, width: 316, height: 286, rotation: -2,
        assetId: "studio-garabato-amor", fit: "cover",
        design: { cornerRadius: 8, photoFilter: "warmFilm" }, editable: ["asset", "crop"],
      }),
      layer("photo", "Foto 2", {
        style: "photoRounded", x: 134, y: 460, width: 316, height: 286, rotation: -2,
        assetId: "studio-garabato-carcajada", fit: "cover",
        design: { cornerRadius: 8, photoFilter: "warmFilm" }, editable: ["asset", "crop"],
      }),
      layer("photo", "Foto 3", {
        style: "photoRounded", x: 145, y: 768, width: 316, height: 286, rotation: -2,
        assetId: "studio-garabato-flor", fit: "cover",
        design: { cornerRadius: 8, photoFilter: "warmFilm" }, editable: ["asset", "crop"],
      }),
      layer("text", "Pie tira", {
        text: "MOMENTOS · 01–03", x: 152, y: 1096, width: 316, height: 42, rotation: -2,
        font: "Atkinson Hyperlegible Next", fontSize: 17, bold: true, align: "center", ink: "#6f5960",
        design: { tracking: 2.5 }, editable: ["text"],
      }),
      layer("graphic", "Cinta superior", {
        style: "washiTape", x: 182, y: 98, width: 204, height: 48, rotation: -6,
        color: "#e6ccb2", opacity: 0.9, shapeShadow: 0.12,
        design: { tapePattern: "polka", shapeShadowColor: "#3e2e1d" },
      }),
      layer("graphic", "Cinta inferior", {
        style: "washiTape", x: 222, y: 1172, width: 210, height: 46, rotation: 5,
        color: "#ebd0cb", opacity: 0.88, shapeShadow: 0.12,
        design: { tapePattern: "grain", shapeShadowColor: "#3e2e1d" },
      }),
      layer("text", "Etiqueta", {
        text: "tres instantes favoritos", x: 540, y: 248, width: 454, height: 48,
        font: "Caveat", fontSize: 38, bold: true, align: "left", ink: "#d96b43", editable: ["text"],
      }),
      layer("text", "Título", {
        text: "Colecciono\nrisa por risa\ncontigo.", x: 540, y: 312, width: 454, height: 280,
        font: "Fraunces", fontSize: 64, bold: true, align: "left", ink: "#2a2124",
        design: { leading: 1.06 }, editable: ["text"],
      }),
      layer("graphic", "Subrayado", {
        style: "handUnderline", x: 540, y: 598, width: 320, height: 18, color: "#d96b43", opacity: 0.85,
      }),
      layer("text", "Cuerpo", {
        text: "Reemplaza estas tres fotos por tus capturas favoritas para armar una tira tipo fotomatón lista para compartir.",
        x: 540, y: 652, width: 444, height: 180,
        font: "Atkinson Hyperlegible Next", fontSize: 26, bold: false, align: "left", ink: "#564349",
        design: { leading: 1.36 }, editable: ["text"],
      }),
      layer("graphic", "Corazón", {
        style: "handHeart", x: 544, y: 890, width: 82, height: 76, color: "#d96b43", rotation: -8, opacity: 0.88,
      }),
      layer("graphic", "Sello estrella", {
        style: "waxSeal", x: 862, y: 874, width: 112, height: 112, rotation: 10,
        color: "#d96b43", shapeShadow: 0.4,
        design: {
          badgeBorderWidth: 2, badgeBorderColor: "#7e371f", shadowStyle: "hard", shapeShadowColor: "#3e2e1d",
        },
      }),
      layer("text", "Estrella sello", {
        text: "★", x: 886.3, y: 908.8, width: 52, height: 52, rotation: 10,
        font: "Fraunces", fontSize: 28, bold: true, align: "center", ink: "#faf3e6",
        design: { verticalAlign: "middle" }, editable: ["text"],
      }),
    ],
  };
}
