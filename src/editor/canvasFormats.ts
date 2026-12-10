/**
 * Formatos base de anuncios y banners web.
 *
 * El chat y el formulario de creación usan estas medidas para abrir el lienzo.
 * El ancho y el alto están en píxeles del anuncio.
 */
export const canvasFormats = [
  { id: "skyscraper", name: "Skyscraper", width: 480, height: 1200 },
  { id: "cabecera", name: "Cabecera", width: 1360, height: 200 },
  { id: "medio", name: "Medio", width: 1360, height: 180 },
  { id: "footer", name: "Footer", width: 1360, height: 140 },
] as const;

/** Agrupa los tamaños que el formulario usa para llenar el ancho y el alto en píxeles. */
export const newDocumentFormatGroups = [
  { name: "Banners web", formats: canvasFormats },
  {
    name: "Carteles y eventos",
    // El mismo píxel que una red social, con el nombre del uso. El formulario marca los dos si coinciden.
    formats: [
      { id: "cartel-cuadrado", name: "Cartel cuadrado", width: 1080, height: 1080 },
      { id: "cita-vertical", name: "Invitación o cita vertical", width: 1080, height: 1350 },
      { id: "flyer-evento", name: "Flyer o cartel de evento", width: 1080, height: 1520 },
      { id: "miniatura", name: "Miniatura", width: 1280, height: 720 },
    ],
  },
  {
    name: "Redes sociales",
    formats: [
      { id: "post-cuadrado", name: "Post cuadrado", width: 1080, height: 1080 },
      { id: "instagram-vertical", name: "Post vertical para Instagram", width: 1080, height: 1350 },
      { id: "historia-tiktok", name: "Historias de Instagram y carruseles de TikTok", width: 1080, height: 1920 },
    ],
  },
  {
    name: "Correo electrónico",
    // Son puntos de partida editables según el espacio de la firma o del mensaje.
    formats: [
      { id: "firma-correo", name: "Firma gráfica", width: 400, height: 120 },
      { id: "banner-correo", name: "Banner para el cuerpo del correo", width: 600, height: 200 },
      { id: "adjunto-correo", name: "Arte promocional para adjuntar", width: 1200, height: 800 },
    ],
  },
  {
    name: "Publicidad web",
    formats: [
      { id: "linkedin-horizontal", name: "Anuncio horizontal para LinkedIn", width: 1200, height: 628 },
      { id: "display-rectangulo", name: "Rectángulo para Google Display", width: 300, height: 250 },
      { id: "display-banner", name: "Banner horizontal para Google Display", width: 728, height: 90 },
    ],
  },
] as const;
