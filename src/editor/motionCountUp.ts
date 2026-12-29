/**
 * Motor puro de conteo animado para cifras KPI (`layer.motion.countUp`).
 *
 * Detecta todos los valores numéricos dentro de una cadena (enteros, decimales, miles con coma,
 * precios como `"$400 M"`, rangos como `"$200 M – $400 M"` o porcentajes como `"82.5 %"`) y los
 * interpola desde `0` hasta su valor real respetando exactamente prefijos, sufijos, separadores
 * de miles y número de decimales. Cuando `progress >= 1`, devuelve la cadena original intacta.
 */

// Captura números con separador de miles (p. ej. "458,709" o "1,250.50") o números simples ("400", "82.5").
const countableNumberPattern = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;

/** Acota una fracción al rango cerrado `[0, 1]`. */
function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** Formatea un número con separador de miles `,`, relleno opcional de ceros a la izquierda y decimales fijos. */
function formatNumberLikeToken(value: number, decimals: number, useThousands: boolean, padWidth: number): string {
  const fixed = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  const [integerPart, fractionalPart] = fixed.split(".");
  const paddedInt = padWidth > 0 ? integerPart.padStart(padWidth, "0") : integerPart;
  const grouped = useThousands ? paddedInt.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : paddedInt;
  return fractionalPart !== undefined ? `${grouped}.${fractionalPart}` : grouped;
}

/** Indica si el texto contiene al menos una cifra numérica susceptible de animarse con `countUp`. */
export function hasCountableNumber(text: string): boolean {
  countableNumberPattern.lastIndex = 0;
  return countableNumberPattern.test(text);
}

/**
 * Devuelve el texto con todas sus cifras numéricas interpoladas desde `0` según `progress` (`0..1`).
 * Conserva signos, monedas, unidades, espacios, ceros a la izquierda y formato exacto de miles/decimales.
 */
export function formatCountUpText(text: string, progress: number): string {
  const t = clamp01(progress);
  // Al 100 % devuelve siempre el texto literal original sin tocar un solo carácter.
  if (t >= 1 || !text) return text;
  countableNumberPattern.lastIndex = 0;
  return text.replace(countableNumberPattern, (token) => {
    const useThousands = token.includes(",");
    const dotIndex = token.indexOf(".");
    const decimals = dotIndex >= 0 ? token.length - dotIndex - 1 : 0;
    const rawInt = dotIndex >= 0 ? token.slice(0, dotIndex) : token;
    const padWidth = !useThousands && rawInt.length > 1 && rawInt.startsWith("0") ? rawInt.length : 0;
    const target = Number(token.replace(/,/g, ""));
    if (!Number.isFinite(target)) return token;
    const current = target * t;
    return formatNumberLikeToken(current, decimals, useThousands, padWidth);
  });
}
