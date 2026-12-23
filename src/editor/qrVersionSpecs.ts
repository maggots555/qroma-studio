/**
 * Tablas oficiales ISO/IEC 18004 de capacidad y bloques Reed-Solomon para los niveles
 * de corrección de errores M (~15 %) y H (~30 %) en versiones 1 a 10.
 *
 * Se mantienen en un módulo aparte para dejar `qrEncoder.ts` enfocado en la lógica de
 * codificación GF(256), máscaras y armado de la matriz.
 */

/** Niveles de corrección de errores soportados por el codificador nativo de Qroma. */
export type QrErrorCorrectionLevel = "M" | "H";

/** Especificación ISO/IEC 18004 para una versión y nivel de corrección concretos. */
export type VersionSpec = {
  version: number;
  ecPerBlock: number;
  g1Blocks: number;
  g1Data: number;
  g2Blocks: number;
  g2Data: number;
  align: readonly number[];
  remBits: number;
};

/** Bloques Reed-Solomon de nivel M (15 % de recuperación), versiones 1 a 10. */
export const VERSION_SPECS_M: readonly VersionSpec[] = [
  { version: 1, ecPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, align: [], remBits: 0 },
  { version: 2, ecPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, align: [6, 18], remBits: 7 },
  { version: 3, ecPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, align: [6, 22], remBits: 7 },
  { version: 4, ecPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, align: [6, 26], remBits: 7 },
  { version: 5, ecPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, align: [6, 30], remBits: 7 },
  { version: 6, ecPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, align: [6, 34], remBits: 7 },
  { version: 7, ecPerBlock: 18, g1Blocks: 4, g1Data: 31, g2Blocks: 0, g2Data: 0, align: [6, 22, 38], remBits: 0 },
  { version: 8, ecPerBlock: 22, g1Blocks: 2, g1Data: 38, g2Blocks: 2, g2Data: 39, align: [6, 24, 42], remBits: 0 },
  { version: 9, ecPerBlock: 22, g1Blocks: 3, g1Data: 36, g2Blocks: 2, g2Data: 37, align: [6, 26, 46], remBits: 0 },
  { version: 10, ecPerBlock: 26, g1Blocks: 4, g1Data: 43, g2Blocks: 1, g2Data: 44, align: [6, 28, 50], remBits: 0 },
];

/** Bloques Reed-Solomon de nivel H (30 % de recuperación), versiones 1 a 10. Se usa cuando hay logo central. */
export const VERSION_SPECS_H: readonly VersionSpec[] = [
  { version: 1, ecPerBlock: 17, g1Blocks: 1, g1Data: 9, g2Blocks: 0, g2Data: 0, align: [], remBits: 0 },
  { version: 2, ecPerBlock: 28, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, align: [6, 18], remBits: 7 },
  { version: 3, ecPerBlock: 22, g1Blocks: 2, g1Data: 13, g2Blocks: 0, g2Data: 0, align: [6, 22], remBits: 7 },
  { version: 4, ecPerBlock: 16, g1Blocks: 4, g1Data: 9, g2Blocks: 0, g2Data: 0, align: [6, 26], remBits: 7 },
  { version: 5, ecPerBlock: 22, g1Blocks: 2, g1Data: 11, g2Blocks: 2, g2Data: 12, align: [6, 30], remBits: 7 },
  { version: 6, ecPerBlock: 28, g1Blocks: 4, g1Data: 15, g2Blocks: 0, g2Data: 0, align: [6, 34], remBits: 7 },
  { version: 7, ecPerBlock: 26, g1Blocks: 4, g1Data: 13, g2Blocks: 1, g2Data: 14, align: [6, 22, 38], remBits: 0 },
  { version: 8, ecPerBlock: 26, g1Blocks: 4, g1Data: 14, g2Blocks: 2, g2Data: 15, align: [6, 24, 42], remBits: 0 },
  { version: 9, ecPerBlock: 24, g1Blocks: 4, g1Data: 12, g2Blocks: 4, g2Data: 13, align: [6, 26, 46], remBits: 0 },
  { version: 10, ecPerBlock: 28, g1Blocks: 6, g1Data: 15, g2Blocks: 2, g2Data: 16, align: [6, 28, 50], remBits: 0 },
];

/** Máximo de bytes UTF-8 admitidos en versión 10, nivel M (15 % de recuperación). */
export const QR_MAX_BYTES = 213;

/** Máximo de bytes UTF-8 admitidos en versión 10, nivel H (30 % de recuperación, usado con logo central). */
export const QR_MAX_BYTES_H = 119;
