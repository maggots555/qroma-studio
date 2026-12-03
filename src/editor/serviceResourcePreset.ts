import { blank, layer } from "./model";
import { graphics, type GraphicStyle } from "./graphics";

type ServiceResource = {
  id: string;
  name: string;
  text: string;
  icon: GraphicStyle;
  detail?: GraphicStyle;
  accent?: string;
};

// Cada entrada se convierte en un grupo que Diseño puede copiar a otra plantilla.
// Los símbolos de venta y servicio se reutilizan y los niveles conservan su nombre como texto editable.
const services: ServiceResource[] = [
  { id: "resguardo", name: "Almacenamiento de equipo", text: "Almacenamiento\nde equipo", icon: "packageIcon", detail: "clockIcon" },
  { id: "anticipo", name: "Anticipo", text: "Anticipo", icon: "receiptIcon" },
  { id: "diagnostico", name: "Diagnóstico", text: "Diagnóstico", icon: "wrenchIcon", detail: "laptopIcon" },
  { id: "envio", name: "Envío", text: "Envío", icon: "shippingIcon" },
  { id: "instalacion", name: "Instalación de partes", text: "Instalación\nde partes", icon: "ssdIcon", detail: "wrenchIcon" },
  { id: "regreso-clases", name: "Paquete regreso a clases", text: "Paquete\nregreso a clases", icon: "laptopIcon", detail: "packageIcon" },
  { id: "sistema-operativo", name: "Reinstalación de sistema operativo", text: "Reinstalación de\nsistema operativo", icon: "monitorIcon", detail: "arc" },
  { id: "reparacion", name: "Reparación por componente", text: "Reparación\npor componente", icon: "ramIcon", detail: "wrenchIcon" },
  { id: "respaldo", name: "Respaldo de información", text: "Respaldo\nde información", icon: "ssdIcon", detail: "arrow" },
  { id: "servicio", name: "Servicio", text: "Servicio", icon: "serviceChat" },
  { id: "oro", name: "Solución Oro 2025", text: "Solución Oro\n2025", icon: "shield", accent: "#976617" },
  { id: "plata", name: "Solución Plata 2025", text: "Solución Plata\n2025", icon: "shield", accent: "#5C6E85" },
  { id: "premium", name: "Solución Premium", text: "Solución\nPremium", icon: "shield", detail: "sparkle", accent: "#604CC2" },
];

/** Centra el símbolo en una caja cuadrada en píxeles y conserva la proporción de su trazado. */
function serviceSymbol(name: string, style: GraphicStyle, x: number, y: number, size: number, color: string) {
  const graphic = graphics[style];
  // La misma escala en ambos ejes evita deformar símbolos anchos como el camión o el SSD.
  const scale = size / Math.max(graphic.width, graphic.height);
  const width = graphic.width * scale;
  const height = graphic.height * scale;
  return layer("graphic", name, {
    x: x + (size - width) / 2, y: y + (size - height) / 2, width, height, style, color,
    ...(style === "arc" && { design: { arcStart: 25, arcSweep: 280, arcThickness: 20, arcArrowheads: "end" } }),
  });
}

/** Arma un muestrario de servicios con grupos editables y listos para copiar a otros anuncios. */
export function serviceResourcePreset() {
  const doc = blank("Recursos · Servicios", 1200, 1010);
  const dark = "#152843";
  // El fondo y el encabezado quedan fuera de los grupos para copiar solo la ficha elegida.
  // El fondo del muestrario permanece fijo al seleccionar o copiar sus grupos.
  Object.assign(doc.layers[0], { color: "#E8EFF8", locked: true });
  doc.layers.push(
    layer("text", "Encabezado", {
      x: 45, y: 34, width: 1110, height: 58, text: "Recursos de servicio",
      font: "Bricolage Grotesque", fontSize: 48, bold: true, ink: dark,
    }),
    layer("text", "Instrucción", {
      x: 47, y: 94, width: 1110, height: 30, text: "Copia un grupo y úsalo en otro diseño de Qroma.",
      font: "Atkinson Hyperlegible Next", fontSize: 22, ink: "#415A79",
    }),
  );
  doc.id = "recursos-servicios";
  doc.groups = [];

  // Cada ficha usa una caja de 358 × 148 px. La última queda centrada en su fila.
  for (const [index, service] of services.entries()) {
    const x = index === services.length - 1 ? 421 : 45 + (index % 3) * 376;
    const y = 146 + Math.floor(index / 3) * 169;
    const accent = service.accent ?? "#205EAA";
    const name = service.name;
    const box = [
      layer("graphic", `${name} · fondo`, { x, y, width: 358, height: 148, color: "#F9FBFF" }),
      layer("graphic", `${name} · acento`, { x, y, width: 4, height: 148, color: accent }),
      layer("graphic", `${name} · disco`, { x: x + 20, y: y + 29, width: 90, height: 90, style: "circle", color: "#E7EEF8" }),
      serviceSymbol(`${name} · símbolo`, service.icon, x + 38, y + 47, 54, accent),
      layer("text", `${name} · título`, {
        x: x + 124, y: y + (service.text.includes("\n") ? 45 : 58), width: 220, height: 63,
        text: service.text, font: "Atkinson Hyperlegible Next", fontSize: 24, ink: dark, bold: true,
        editable: ["text"], design: { leading: 1.06 },
      }),
    ];
    if (service.detail) {
      // La segunda forma ocupa una insignia blanca para distinguirse del símbolo principal.
      box.push(
        layer("graphic", `${name} · fondo de detalle`, { x: x + 77, y: y + 84, width: 31, height: 31, style: "circle", color: "#F9FBFF" }),
        serviceSymbol(`${name} · detalle`, service.detail, x + 83, y + 90, 19, accent),
      );
    }
    doc.layers.push(...box);
    doc.groups.push({ id: `recursos-${service.id}`, name, layerIds: box.map(({ id }) => id) });
  }
  return doc;
}
