import { equipmentSale, equipmentSaleFields, type EquipmentSaleField } from "./equipmentSale";
import { blank, layer, type LayerData, type TemplateDocument } from "./model";

type TextAppearance = Pick<LayerData, "x" | "y" | "width" | "height" | "fontSize" | "ink">
  & Partial<Pick<LayerData, "bold" | "font">>;

/** Coloca un campo de muestra con la misma capa que actualiza la receta de venta. */
function saleText(field: EquipmentSaleField, text: string, appearance: TextAppearance) {
  return layer("text", equipmentSaleFields[field].layer, {
    text, font: "Inter Variable", bold: true, editable: ["text"], ...appearance,
  });
}

/** Arma la plantilla vertical de venta con foto amplia, precio y ficha técnica editables. */
export function equipmentSalePreset(): TemplateDocument {
  const { id, label, width, height, photoLayer } = equipmentSale;
  const mint = "#86ebdc", white = "#f4fafc", muted = "#c9dce5", rule = "#38515d";
  const infoStart = 247;
  return {
    ...blank(label, width, height),
    id,
    layers: [
      // El fondo claro separa la silueta del producto y el fondo oscuro da contraste a la ficha.
      layer("background", "Fondo del producto", {
        width, height: infoStart, style: "gradientLinear", color: "#f9fcfc", design: { endColor: "#c8dee0", angle: 67 },
      }),
      layer("background", "Fondo de información", {
        y: infoStart, width, height: height - infoStart, style: "gradientLinear", color: "#122635",
        design: { endColor: "#0d1b2a", angle: 110 },
      }),
      layer("graphic", "Aro del producto", {
        x: 115, y: 21, width: 179, height: 179, style: "ring", color: "#a5c6c9", design: { arcThickness: 2 },
      }),
      layer("graphic", "Punto del aro", {
        x: 229, y: 21, width: 5, height: 5, style: "circle", color: "#508c91",
      }),
      layer("graphic", "Trazo lateral corto", { x: 24, y: 222, width: 15, height: 1, color: "#648e93" }),
      layer("graphic", "Trazo lateral largo", { x: 43, y: 222, width: 15, height: 1, color: "#a5c6c9" }),
      // El encuadre admite equipos de distintos tamaños sin cortar la imagen de muestra o su reemplazo.
      layer("photo", photoLayer, {
        x: 22, y: 14, width: 279, height: 222, assetId: equipmentSale.samplePhoto, fit: "contain", contactShadow: 0.34,
        editable: ["asset", "crop"],
      }),
      layer("graphic", "Acento de transición", { x: 22, y: 245, width: 42, height: 3, color: "#71e3d5" }),
      saleText("modelo", "Laptop de muestra", {
        x: 22, y: 266, width: 279, height: 37, font: "Bricolage Grotesque", fontSize: 28, ink: white,
      }),
      saleText("precio", "$9,366.00", {
        x: 22, y: 305, width: 279, height: 53, font: "Bricolage Grotesque", fontSize: 44, ink: mint,
      }),
      layer("graphic", "División del precio", { x: 22, y: 367, width: 279, height: 1, color: rule }),
      saleText("procesador", "Intel Core i7", { x: 22, y: 381, width: 279, height: 23, fontSize: 16.5, ink: white }),
      saleText("pantalla", "Pantalla 14″ FHD", { x: 22, y: 409, width: 279, height: 21, fontSize: 14.5, ink: muted, bold: false }),
      // Cada tarjeta conserva su icono, su fondo y su texto como capas separadas.
      layer("graphic", "Tarjeta de memoria", { x: 22, y: 444, width: 135, height: 42, color: "#203b48" }),
      layer("graphic", "Tarjeta de almacenamiento", { x: 166, y: 444, width: 135, height: 42, color: "#203b48" }),
      layer("graphic", "Icono de memoria", { x: 33, y: 460, width: 18, height: 10, style: "ramIcon", color: mint }),
      layer("graphic", "Icono de almacenamiento", { x: 177, y: 459, width: 17, height: 12, style: "ssdIcon", color: mint }),
      saleText("memoria", "16 GB RAM", { x: 59, y: 454, width: 91, height: 25, fontSize: 15.5, ink: white }),
      saleText("almacenamiento", "256 GB SSD", { x: 202, y: 454, width: 96, height: 25, fontSize: 15.5, ink: white }),
      saleText("graficos", "Gráficos integrados", { x: 22, y: 503, width: 139, height: 22, fontSize: 13.7, ink: "#e7f1f5" }),
      saleText("sistema", "Windows 11 Pro", { x: 170, y: 503, width: 132, height: 22, fontSize: 13.7, ink: "#e7f1f5" }),
      layer("graphic", "División inferior", { x: 22, y: 532, width: 279, height: 1, color: rule }),
      saleText("color", "Color plata", { x: 22, y: 545, width: 132, height: 21, fontSize: 13.5, ink: muted, bold: false }),
      saleText("accesorios", "Incluye cargador", { x: 170, y: 545, width: 132, height: 21, fontSize: 13.5, ink: muted, bold: false }),
    ],
  };
}
