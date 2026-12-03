import { blank, layer, type LayerData, type TemplateDocument } from "./model";

type TextBox = Pick<LayerData, "x" | "y" | "width" | "height" | "fontSize" | "ink">
  & Partial<Pick<LayerData, "bold" | "font" | "design">>;

/** Crea texto que se puede sustituir en una pieza. La caja y el tamaño se miden en píxeles. */
function editableText(name: string, text: string, box: TextBox) {
  return layer("text", name, { font: "Inter Variable", bold: true, text, editable: ["text"], ...box });
}

/** Arma un anuncio cuadrado para una laptop, con foto, ficha breve y precio editables. */
export function laptopPromotion(): TemplateDocument {
  const doc = blank("Promoción · Laptop", 1080, 1080);
  const paper = "#f6efdf", dark = "#162a33", blue = "#2448be", lime = "#def47a";
  return {
    ...doc,
    id: "promocion-laptop",
    layers: [
      // El fondo fijo conserva el papel claro que enmarca la franja azul, el título y la ficha.
      { ...doc.layers[0], color: paper, locked: true },
      layer("graphic", "Franja de producto", { x: 56, y: 324, width: 968, height: 534, color: blue, locked: true }),
      layer("graphic", "Retícula de la foto", {
        x: 56, y: 324, width: 968, height: 534, style: "techGrid", ink: "#c4d3ff", opacity: 0.22,
        design: { density: 21 }, locked: true,
      }),
      layer("photo", "Foto del equipo", {
        x: 151, y: 336, width: 778, height: 503, assetId: "studio-laptop", editable: ["asset", "crop"],
      }),
      layer("logo", "Marca", { x: 56, y: 44, width: 380, height: 50, font: "Inter Variable", fontSize: 28,
        style: "brandBolt", ink: dark, text: "Estación Digital", bold: true, editable: ["text"] }),
      editableText("Encabezado", "Laptop de 15.6″", { x: 56, y: 132, width: 968, height: 112, fontSize: 92, ink: dark }),
      editableText("Descripción", "Para trabajo y estudio", {
        x: 59, y: 251, width: 960, height: 45, fontSize: 36, bold: false, ink: dark,
      }),
      // El precio y las especificaciones son capas separadas para actualizarlos en Producción.
      layer("badge", "Precio", { x: 56, y: 900, width: 344, height: 113, style: "badgePennant", color: lime,
        ink: dark, font: "Inter Variable", fontSize: 57, bold: true, align: "center", text: "$12,499", editable: ["text"] }),
      editableText("Especificaciones", "16 GB RAM · SSD 512 GB\nWi-Fi · USB-C", {
        x: 453, y: 917, width: 575, height: 93, font: "Courier New", fontSize: 35, ink: dark, design: { leading: 1.15 },
      }),
    ],
  };
}

/** Arma un banner horizontal de servicio con un mensaje y un llamado a la acción editables. */
export function repairBanner(): TemplateDocument {
  const doc = blank("Servicio · Diagnóstico", 1200, 450);
  const dark = "#103139", mint = "#a4eadc", offWhite = "#f5f4e7";
  return {
    ...doc,
    id: "servicio-diagnostico",
    layers: [
      // El corte bicolor queda fijo para conservar las zonas de contraste del texto y el símbolo.
      { ...doc.layers[0], style: "backgroundSplit", color: dark, locked: true, design: { angle: 0, balance: 66, endColor: mint } },
      layer("graphic", "Disco de servicio", { x: 854, y: 78, width: 287, height: 287,
        style: "circle", color: "#d3f4ea", locked: true }),
      layer("graphic", "Llave de reparación", { x: 920, y: 144, width: 154, height: 154,
        style: "wrenchIcon", color: dark, locked: true }),
      editableText("Encabezado", "Diagnóstico\ny reparación", {
        x: 56, y: 59, width: 696, height: 159, fontSize: 72, ink: offWhite,
      }),
      editableText("Tipos de equipo", "Laptops y equipos de escritorio", {
        x: 58, y: 242, width: 694, height: 51, fontSize: 32, ink: offWhite, bold: false,
      }),
      layer("badge", "Llamado a la acción", { x: 56, y: 332, width: 374, height: 61, style: "badgeFold", color: mint,
        ink: dark, font: "Inter Variable", fontSize: 27, bold: true, align: "center", text: "Solicita una revisión", editable: ["text"] }),
    ],
  };
}
