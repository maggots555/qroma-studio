/**
 * Metadatos semánticos de emoción, tema y orientación visual para los 76 garabatos y los 16 memes del catálogo.
 *
 * Los consumen el filtro de búsqueda (`photoCatalogFilter.ts`), el catálogo compacto y de fichas
 * (`agentComposition.ts`, `agentRender.ts`, `compactCatalog.ts`) y el buscador de imágenes de muestra
 * del inspector (`PhotoSamplePicker.tsx`) para que la persona y la IA encuentren la misma pose por intención.
 */

/** Dirección hacia la que mira o se orienta visualmente un personaje del catálogo. */
export const photoFacings = ["left", "right", "front"] as const;
export type PhotoFacing = (typeof photoFacings)[number];

/** Metadatos semánticos asociados a un garabato instalado en el catálogo. */
export type PhotoSearchMeta = {
  /** Orientación visual principal del personaje (`left`, `right` o `front`). */
  facing: PhotoFacing;
  /** Emociones, actitudes y conceptos clave en español (sin acentos para normalización directa). */
  tags: readonly string[];
};

// Sinónimos reales de orientación usados al indexar búsquedas en español e inglés.
const facingSearchKeywords: Record<PhotoFacing, string> = {
  left: "izquierda left",
  right: "derecha right",
  front: "frente centro front",
};

/**
 * Fichas curadas por inspección visual de los 76 garabatos instalados en `photoCatalog.ts`
 * (42 de reacción, 17 de Garabato alto y 17 de Garabato con moñito).
 */
export const garabatoMetadata: Readonly<Record<string, PhotoSearchMeta>> = {
  // Garabatos de reacción (42)
  "studio-garabato-ok": { facing: "front", tags: ["acuerdo", "aprobacion", "alegria", "positivo", "listo"] },
  "studio-garabato-llanto": { facing: "front", tags: ["tristeza", "decepcion", "llorar", "melancolia", "dolor"] },
  "studio-garabato-amor": { facing: "front", tags: ["amor", "carino", "afecto", "ilusion", "gratitud"] },
  "studio-garabato-orgullo": { facing: "front", tags: ["orgullo", "confianza", "logro", "seguridad", "exito"] },
  "studio-garabato-flor": { facing: "front", tags: ["detalle", "carino", "ternura", "amabilidad", "regalo"] },
  "studio-garabato-angelito": { facing: "front", tags: ["inocencia", "calma", "paz", "bondad", "paciencia"] },
  "studio-garabato-carcajada": { facing: "front", tags: ["risa", "humor", "alegria", "diversion", "burla"] },
  "studio-garabato-susto": { facing: "front", tags: ["susto", "sorpresa", "impacto", "asombro", "alerta"] },
  "studio-garabato-confundido": { facing: "front", tags: ["duda", "confusion", "pregunta", "incertidumbre", "pensar"] },
  "studio-garabato-festejo": { facing: "front", tags: ["celebracion", "alegria", "exito", "logro", "entusiasmo"] },
  "studio-garabato-cafecito": { facing: "front", tags: ["pausa", "calma", "descanso", "rutina", "cafe"] },
  "studio-garabato-sueno": { facing: "right", tags: ["sueno", "cansancio", "descanso", "flojera", "noche"] },
  "studio-garabato-silencio": { facing: "right", tags: ["silencio", "secreto", "calma", "discrecion", "pausa"] },
  "studio-garabato-pena": { facing: "front", tags: ["pena", "verguenza", "decepcion", "arrepentimiento", "error"] },
  "studio-garabato-enojo": { facing: "front", tags: ["enojo", "frustracion", "molestia", "ira", "queja"] },
  "studio-garabato-palomitas": { facing: "right", tags: ["curiosidad", "expectativa", "espectador", "chisme", "entretenimiento"] },
  "studio-garabato-lupa": { facing: "front", tags: ["observacion", "claridad", "analisis", "verdad", "busqueda"] },
  "studio-garabato-trabajo": { facing: "right", tags: ["trabajo", "enfoque", "productividad", "esfuerzo", "computadora"] },
  "studio-garabato-espera": { facing: "right", tags: ["espera", "paciencia", "tiempo", "impaciencia", "expectativa"] },
  "studio-garabato-negativa": { facing: "front", tags: ["rechazo", "limite", "negativa", "freno", "error"] },
  "studio-garabato-audifonos": { facing: "front", tags: ["musica", "calma", "enfoque", "disfrute", "desconexion"] },
  "studio-garabato-carrera": { facing: "right", tags: ["prisa", "urgencia", "accion", "velocidad", "escape"] },
  "studio-garabato-idea": { facing: "right", tags: ["idea", "creatividad", "inspiracion", "solucion", "descubrimiento"] },
  "studio-garabato-lluvia": { facing: "left", tags: ["decepcion", "melancolia", "realidad", "resiliencia", "clima"] },
  "studio-garabato-frio": { facing: "front", tags: ["frio", "incomodidad", "temblor", "vulnerabilidad", "invierno"] },
  "studio-garabato-foto": { facing: "front", tags: ["recuerdo", "captura", "evidencia", "fotografia", "atencion"] },
  "studio-garabato-rendicion": { facing: "right", tags: ["rendicion", "aceptacion", "soltar", "pausa", "paz"] },
  "studio-garabato-lectura": { facing: "front", tags: ["aprendizaje", "estudio", "lectura", "conocimiento", "calma"] },
  "studio-garabato-magia": { facing: "right", tags: ["fantasia", "magia", "ilusion", "creatividad", "imaginacion"] },
  "studio-garabato-cocina": { facing: "front", tags: ["preparacion", "proceso", "creatividad", "cocina", "receta"] },
  "studio-garabato-agua": { facing: "right", tags: ["salud", "autocuidado", "pausa", "bienestar", "hidratacion"] },
  "studio-garabato-alcancia": { facing: "front", tags: ["ahorro", "finanzas", "dinero", "meta", "cuidado"] },
  "studio-garabato-calculadora": { facing: "front", tags: ["calculo", "finanzas", "analisis", "cuentas", "estrategia"] },
  "studio-garabato-cepillo": { facing: "front", tags: ["habito", "rutina", "autocuidado", "higiene", "manana"] },
  "studio-garabato-choque": { facing: "front", tags: ["acuerdo", "amistad", "colaboracion", "celebracion", "equipo"] },
  "studio-garabato-equipo": { facing: "front", tags: ["equipo", "colaboracion", "apoyo", "union", "proyecto"] },
  "studio-garabato-lista": { facing: "front", tags: ["organizacion", "plan", "tareas", "disciplina", "control"] },
  "studio-garabato-matraz": { facing: "front", tags: ["experimento", "ciencia", "prueba", "curiosidad", "descubrimiento"] },
  "studio-garabato-notas": { facing: "front", tags: ["ideas", "organizacion", "estudio", "apuntes", "recordatorio"] },
  "studio-garabato-telescopio": { facing: "right", tags: ["vision", "futuro", "expectativa", "idealizacion", "meta"] },
  "studio-garabato-senalando-derecha": { facing: "right", tags: ["senalar", "indicacion", "atencion", "guia", "destacar"] },
  "studio-garabato-presentando": { facing: "right", tags: ["presentacion", "mostrar", "oferta", "bienvenida", "destacar"] },

  // Garabato alto (17)
  "studio-garabato-alto-letrero": { facing: "front", tags: ["aviso", "mensaje", "anuncio", "presentacion", "titulo"] },
  "studio-garabato-alto-megafono": { facing: "right", tags: ["anuncio", "comunicacion", "alerta", "voz", "difusion"] },
  "studio-garabato-alto-asomando": { facing: "left", tags: ["curiosidad", "timidez", "observacion", "sorpresa", "detalle"] },
  "studio-garabato-alto-equilibrio": { facing: "front", tags: ["equilibrio", "balance", "calma", "tension", "control"] },
  "studio-garabato-alto-abrazo": { facing: "front", tags: ["abrazo", "empatia", "apoyo", "consuelo", "bienvenida"] },
  "studio-garabato-alto-reverencia": { facing: "right", tags: ["gratitud", "respeto", "cortesia", "disculpa", "cierre"] },
  "studio-garabato-alto-estornudo": { facing: "right", tags: ["malestar", "salud", "alergia", "incomodidad", "cuidado"] },
  "studio-garabato-alto-cajas": { facing: "left", tags: ["sobrecarga", "esfuerzo", "trabajo", "cansancio", "peso"] },
  "studio-garabato-alto-linterna": { facing: "right", tags: ["busqueda", "claridad", "verdad", "exploracion", "guia"] },
  "studio-garabato-alto-baile": { facing: "right", tags: ["alegria", "celebracion", "energia", "musica", "libertad"] },
  "studio-garabato-alto-calendario": { facing: "front", tags: ["fecha", "tiempo", "planificacion", "evento", "constancia"] },
  "studio-garabato-alto-carpeta": { facing: "front", tags: ["orden", "documento", "archivo", "proyecto", "trabajo"] },
  "studio-garabato-alto-estiramiento": { facing: "front", tags: ["alivio", "descanso", "pausa", "energia", "bienestar"] },
  "studio-garabato-alto-grafica": { facing: "front", tags: ["progreso", "datos", "crecimiento", "resultado", "analisis"] },
  "studio-garabato-alto-microscopio": { facing: "left", tags: ["analisis", "detalle", "ciencia", "observacion", "precision"] },
  "studio-garabato-alto-senalando-arriba": { facing: "front", tags: ["senalar", "arriba", "titulo", "atencion", "destacar"] },
  "studio-garabato-alto-corazon": { facing: "right", tags: ["amor", "carino", "gratitud", "ofrecer", "detalle"] },

  // Garabato con moñito (17)
  "studio-garabato-monito-audio": { facing: "right", tags: ["comunicacion", "mensaje", "historia", "voz", "charla"] },
  "studio-garabato-monito-chicle": { facing: "front", tags: ["despreocupacion", "calma", "actitud", "pausa", "juego"] },
  "studio-garabato-monito-avioncito": { facing: "right", tags: ["ilusion", "fantasia", "impulso", "envio", "libertad"] },
  "studio-garabato-monito-rompecabezas": { facing: "front", tags: ["solucion", "esfuerzo", "encajar", "analisis", "persistencia"] },
  "studio-garabato-monito-pintando": { facing: "front", tags: ["creatividad", "arte", "imaginacion", "diseno", "inventar"] },
  "studio-garabato-monito-plantita": { facing: "right", tags: ["crecimiento", "cuidado", "paciencia", "proceso", "habito"] },
  "studio-garabato-monito-meditando": { facing: "front", tags: ["calma", "equilibrio", "paz", "atencion", "respirar"] },
  "studio-garabato-monito-helado": { facing: "right", tags: ["decepcion", "frustracion", "imprevisto", "perdida", "realidad"] },
  "studio-garabato-monito-estrellas": { facing: "front", tags: ["asombro", "ilusion", "idealizacion", "entusiasmo", "admiracion"] },
  "studio-garabato-monito-maleta": { facing: "right", tags: ["viaje", "cambio", "aventura", "inicio", "libertad"] },
  "studio-garabato-monito-cartera": { facing: "front", tags: ["dinero", "gasto", "finanzas", "presupuesto", "compra"] },
  "studio-garabato-monito-manzana": { facing: "front", tags: ["salud", "habito", "bienestar", "educacion", "energia"] },
  "studio-garabato-monito-plan": { facing: "front", tags: ["plan", "acuerdo", "estrategia", "colaboracion", "proyecto"] },
  "studio-garabato-monito-probeta": { facing: "front", tags: ["experimento", "ciencia", "curiosidad", "prueba", "descubrimiento"] },
  "studio-garabato-monito-temporizador": { facing: "front", tags: ["tiempo", "enfoque", "limite", "productividad", "ritmo"] },
  "studio-garabato-monito-senalando": { facing: "right", tags: ["senalar", "indicacion", "guia", "atencion", "destacar"] },
  "studio-garabato-monito-regalo": { facing: "front", tags: ["regalo", "sorpresa", "promocion", "celebracion", "detalle"] },
};

/**
 * Fichas curadas por inspección visual de los 16 recortes de `Memes y reacciones` en `photoCatalog.ts`.
 */
export const memeMetadata: Readonly<Record<string, PhotoSearchMeta>> = {
  "studio-gato-sorprendido": { facing: "front", tags: ["sorpresa", "asombro", "impacto", "susto", "reaccion"] },
  "studio-perrito-mirada-lateral": { facing: "right", tags: ["sospecha", "desconfianza", "reojo", "duda", "ironia"] },
  "studio-hamster-dramatico": { facing: "right", tags: ["drama", "sorpresa", "susto", "impacto", "reaccion"] },
  "studio-gato-gritando": { facing: "front", tags: ["enojo", "grito", "estres", "caos", "reclamo"] },
  "studio-zarigueya-en-panico": { facing: "front", tags: ["panico", "estres", "susto", "caos", "desesperacion"] },
  "studio-rana-confundida": { facing: "front", tags: ["confusion", "duda", "curiosidad", "sorpresa", "pregunta"] },
  "studio-mapache-sospechoso": { facing: "right", tags: ["sospecha", "travesura", "plan", "desconfianza", "malicia"] },
  "studio-capibara-tranquilo": { facing: "front", tags: ["calma", "paz", "tranquilidad", "relajacion", "paciencia"] },
  "studio-gato-habia-ponido": { facing: "front", tags: ["confusion", "reclamo", "perdida", "sorpresa", "incredulidad"] },
  "studio-gato-ensalada": { facing: "front", tags: ["incomodidad", "confusion", "reclamo", "defensa", "sarcasmo"] },
  "studio-gato-grunon": { facing: "front", tags: ["enojo", "molestia", "desagrado", "decepcion", "sarcasmo"] },
  "studio-gato-platano": { facing: "front", tags: ["tristeza", "llorar", "decepcion", "ternura", "drama"] },
  "studio-shiba-apenado": { facing: "left", tags: ["pena", "culpa", "verguenza", "arrepentimiento", "timidez"] },
  "studio-foca-incomoda": { facing: "right", tags: ["incomodidad", "silencio", "pena", "tension", "verguenza"] },
  "studio-bull-terrier-mirada": { facing: "front", tags: ["seriedad", "juicio", "silencio", "incomodidad", "observacion"] },
  "studio-cabra-trabalenguas": { facing: "right", tags: ["burla", "humor", "risa", "caos", "energia"] },
};

// Índice unificado de todos los personajes expresivos (garabatos + memes) para consultas en O(1).
const expressivePhotoMetadata: Readonly<Record<string, PhotoSearchMeta>> = {
  ...garabatoMetadata,
  ...memeMetadata,
};

/** Devuelve los metadatos semánticos (`facing` y `tags`) de una imagen instalada, o `undefined` si no tiene. */
export function photoMetadataOf(id: string): PhotoSearchMeta | undefined {
  return expressivePhotoMetadata[id];
}

/**
 * Construye el texto adicional de búsqueda para un recurso del catálogo (etiquetas de emoción/tema y
 * sinónimos de orientación visual en español e inglés) para indexarlo en `filterCatalogImagesByQuery`.
 */
export function photoSearchMetadataText(id: string): string {
  const meta = expressivePhotoMetadata[id];
  if (!meta) return "";
  return `${meta.tags.join(" ")} ${facingSearchKeywords[meta.facing]}`;
}
