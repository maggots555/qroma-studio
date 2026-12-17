import { fontNames, paletteColorLimits, type PaletteAgreement, type TemplateDocument } from "./model";
import { paletteFromBrandColors, paletteWarnings, suggestPalette } from "./paletteAgreement";
import { PaletteNotice } from "./PaletteNotice";
import { useBrandKit } from "./useBrandKit";

/**
 * Muestra el acuerdo de colores y fuentes del diseño.
 * Si no hay acuerdo, lo arma con lo que el lienzo ya pinta. Quitarlo deja el documento como antes.
 */
export function PaletteFields({
  doc, onChange,
}: {
  doc: TemplateDocument;
  onChange: (palette: PaletteAgreement | null) => void;
}) {
  const palette = doc.palette;
  const warnings = palette ? paletteWarnings(doc) : [];
  const kit = useBrandKit();
  // Las fuentes se conservan: el kit guarda colores, no tipografías. Si no hay letras, queda Arial.
  const fromKit = paletteFromBrandColors(kit.colors.map((color) => color.hex), palette?.fonts ?? suggestPalette(doc).fonts);
  const warningLabel = warnings.length > 0 ? ` · ${warnings.length} ${warnings.length === 1 ? "aviso" : "avisos"}` : "";
  return (
    <details className="section">
      <summary>
        Acuerdo visual
        <span>{palette ? `${palette.colors.length} colores · ${palette.fonts.length} ${palette.fonts.length === 1 ? "fuente" : "fuentes"}${warningLabel}` : "Sin acuerdo"}</span>
      </summary>
      <div className="section-body">
        <p>Estos colores (y sus tintes o sombras cercanos) y estas fuentes. La medición avisa si una capa se sale.</p>
        <PaletteNotice doc={doc} />
        {palette ? (
          <>
            {palette.colors.map((color, index) => (
              <label className="color-line" key={`${color}-${index}`}>
                Color {index + 1}
                <input type="color" aria-label={`Color ${index + 1} del acuerdo`} value={color.toLowerCase()}
                  onChange={(event) => onChange(replaceColor(palette, index, event.target.value))} />
              </label>
            ))}
            <div className="fields">
              {palette.colors.length < paletteColorLimits.max && (
                <button type="button" onClick={() => onChange(addColor(palette))}>Agregar color</button>
              )}
              {palette.colors.length > paletteColorLimits.min && (
                <button type="button" onClick={() => onChange({ ...palette, colors: palette.colors.slice(0, -1) })}>Quitar color</button>
              )}
            </div>
            <label>
              Primera fuente
              <select aria-label="Primera fuente del acuerdo" value={palette.fonts[0]}
                onChange={(event) => onChange(replaceFont(palette, 0, event.target.value))}>
                {fontNames.map((font) => <option key={font} value={font}>{font}</option>)}
              </select>
            </label>
            <label>
              Segunda fuente
              <select aria-label="Segunda fuente del acuerdo" value={palette.fonts[1] ?? ""}
                onChange={(event) => onChange(setSecondFont(palette, event.target.value))}>
                <option value="">Ninguna</option>
                {fontNames.map((font) => <option key={font} value={font}>{font}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => onChange(null)}>Quitar acuerdo</button>
          </>
        ) : (
          <button type="button" onClick={() => onChange(suggestPalette(doc))}>Crear acuerdo con lo que ya está</button>
        )}
        {fromKit && (
          <button type="button" onClick={() => onChange(fromKit)}>Crear acuerdo con el kit</button>
        )}
      </div>
    </details>
  );
}

/** Cambia un color sin repetir el que ya está en otro puesto. Si choca, deja el acuerdo como estaba. */
function replaceColor(palette: PaletteAgreement, index: number, color: string): PaletteAgreement {
  const next = color.toLowerCase();
  if (palette.colors.some((item, itemIndex) => itemIndex !== index && item.toLowerCase() === next)) return palette;
  return { ...palette, colors: palette.colors.map((item, itemIndex) => itemIndex === index ? next : item) };
}

/** Agrega un color que todavía no está, hasta el tope de ocho (con 9 respaldos para garantizar siempre uno libre). */
function addColor(palette: PaletteAgreement): PaletteAgreement {
  const spare = [
    "#111111", "#ffffff", "#c45c26", "#1d4ed8", "#15803d", "#eab308", "#7c3aed", "#e2e8f0", "#f43f5e",
  ].find((color) => !palette.colors.some((item) => item.toLowerCase() === color));
  if (!spare || palette.colors.length >= paletteColorLimits.max) return palette;
  return { ...palette, colors: [...palette.colors, spare] };
}

/** Cambia una fuente. Si la segunda es la misma que la primera, no la guarda dos veces. */
function replaceFont(palette: PaletteAgreement, index: number, font: string): PaletteAgreement {
  if (!isFont(font)) return palette;
  const fonts = [...palette.fonts];
  fonts[index] = font;
  if (fonts[1] && fonts[0] === fonts[1]) fonts.pop();
  return { ...palette, fonts };
}

/** La opción vacía deja una sola fuente. Una fuente repetida tampoco se guarda. */
function setSecondFont(palette: PaletteAgreement, font: string): PaletteAgreement {
  if (!font) return { ...palette, fonts: [palette.fonts[0]] };
  if (!isFont(font) || font === palette.fonts[0]) return palette;
  return { ...palette, fonts: [palette.fonts[0], font] };
}

/** Comprueba que el valor del selector sea una fuente que el documento puede guardar. */
function isFont(font: string): font is PaletteAgreement["fonts"][number] {
  return (fontNames as readonly string[]).includes(font);
}
