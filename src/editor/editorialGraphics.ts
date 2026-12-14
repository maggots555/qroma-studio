/**
 * Catálogo de íconos vectoriales conceptuales y editoriales para carruseles educativos,
 * ensayos visuales, ciencia, filosofía, historia y divulgación.
 * Cada contorno se define en su propia caja SVG y se pinta con el color principal de la capa.
 * Los huecos internos se recorren en sentido contrario para recortar limpiamente en Konva y SVG.
 */

/** Claves de íconos editoriales conceptuales en el orden en que aparecen en la galería y el inspector. */
export const editorialGraphicStyles = [
  "compassIcon",
  "hourglassIcon",
  "scaleIcon",
  "eyeIcon",
  "lightbulbIcon",
  "brainIcon",
  "keyIcon",
] as const;

export type EditorialGraphicStyle = (typeof editorialGraphicStyles)[number];

/** Comprueba si el estilo corresponde a uno de los íconos editoriales conceptuales del catálogo. */
export function isEditorialGraphicStyle(style: string): style is EditorialGraphicStyle {
  return (editorialGraphicStyles as readonly string[]).includes(style);
}

type EditorialGraphic = {
  name: string;
  group: "Editorial";
  width: number;
  height: number;
  path: string;
};

/**
 * Definición vectorial de los íconos conceptuales editoriales.
 * La consumen graphics.ts, badgeBorder.ts, la galería de formas, el inspector, las recetas y el catálogo MCP.
 */
export const editorialGraphics: Record<EditorialGraphicStyle, EditorialGraphic> = {
  compassIcon: {
    name: "Brújula",
    group: "Editorial",
    width: 100,
    height: 100,
    // Aro circular exterior con hueco interior y aguja romboidal diagonal con pivote central perforado.
    path: "M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z M50 12A38 38 0 1 0 50 88A38 38 0 1 0 50 12Z M72 28L58 58L28 72L42 42Z M50 45A5 5 0 1 0 50 55A5 5 0 1 0 50 45Z",
  },
  hourglassIcon: {
    name: "Reloj de arena",
    group: "Editorial",
    width: 76,
    height: 100,
    // Tapas superior e inferior con silueta de reloj de arena y cámaras interiores perforadas.
    path: "M4 0H72V10H64V18C64 34 52 44 44 50C52 56 64 66 64 82V90H72V100H4V90H12V82C12 66 24 56 32 50C24 44 12 34 12 18V10H4Z M22 10V18C22 30 31 38 38 43C45 38 54 30 54 18V10Z M38 57C31 62 22 70 22 82V90H54V82C54 70 45 62 38 57Z M26 78H50L38 66Z",
  },
  scaleIcon: {
    name: "Balanza",
    group: "Editorial",
    width: 104,
    height: 92,
    // Columna central con base firme, brazo superior horizontal y dos platillos colgantes simétricos.
    path: "M48 6A4 4 0 1 1 56 6V16H94V24H84L98 54C98 64 89 70 78 70C67 70 58 64 58 54L72 24H56V82H76V92H28V82H48V24H32L46 54C46 64 37 70 26 70C15 70 6 64 6 54L20 24H10V16H48Z M26 30L16 52H36Z M78 30L68 52H88Z",
  },
  eyeIcon: {
    name: "Ojo",
    group: "Editorial",
    width: 108,
    height: 68,
    // Silueta almendrada con iris circular recortado y pupila central sólida.
    path: "M54 0C84 0 104 24 108 34C104 44 84 68 54 68C24 68 4 44 0 34C4 24 24 0 54 0Z M54 12A22 22 0 1 0 54 56A22 22 0 1 0 54 12Z M54 22A12 12 0 1 1 54 46A12 12 0 1 1 54 22Z",
  },
  lightbulbIcon: {
    name: "Bombilla",
    group: "Editorial",
    width: 76,
    height: 100,
    // Bulbo redondeado con hueco central en forma de filamento y casquillo inferior estriado.
    path: "M38 0C57 0 72 15 72 34C72 47 64 57 56 64C54 66 53 69 53 72H23C23 69 22 66 20 64C12 57 4 47 4 34C4 15 19 0 38 0Z M38 14C27 14 18 23 18 34C18 42 23 49 30 54L33 58H43L46 54C53 49 58 42 58 34C58 23 49 14 38 14Z M24 78H52V85H24Z M28 90H48V95Q48 100 38 100Q28 100 28 95Z",
  },
  brainIcon: {
    name: "Cerebro",
    group: "Editorial",
    width: 100,
    height: 92,
    // Dos hemisferios simétricos con lóbulos curvos y surcos interiores perforados en sentido opuesto al contorno.
    path: "M46 10C38 2 24 4 19 14C9 15 2 24 4 35C0 43 2 55 10 60C10 72 20 82 32 82C38 82 43 79 46 75Z M54 10C62 2 76 4 81 14C91 15 98 24 96 35C100 43 98 55 90 60C90 72 80 82 68 82C62 82 57 79 54 75Z M32 24V30C35 30 37 31 37 34C37 37 35 39 30 39V46C34 46 37 48 37 51C37 54 35 57 31 57V64C26 65 21 62 19 57C17 52 19 47 23 44C20 42 18 39 18 35C18 29 22 24 28 24Z M68 24V30C65 30 63 31 63 34C63 37 65 39 70 39V46C66 46 63 48 63 51C63 54 65 57 69 57V64C74 65 79 62 81 57C83 52 81 47 77 44C80 42 82 39 82 35C82 29 78 24 72 24Z",
  },
  keyIcon: {
    name: "Llave",
    group: "Editorial",
    width: 104,
    height: 52,
    // Cabeza circular con perforación interior y barra horizontal con dos dientes escalonados a la derecha.
    path: "M26 0A26 26 0 1 1 26 52A26 26 0 1 1 26 0Z M26 14A12 12 0 1 0 26 38A12 12 0 1 0 26 14Z M48 20H104V32H94V44H82V32H72V40H60V32H48Z",
  },
};
