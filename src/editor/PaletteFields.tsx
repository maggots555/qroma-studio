import { useState } from "react";
import { photoCard } from "./assetCard";
import { fontNames, paletteColorLimits, paletteFontLimits, type PaletteAgreement, type TemplateDocument } from "./model";
import { paletteFromBrandColors, paletteWarnings, suggestPalette } from "./paletteAgreement";
import { buildHarmonyPaletteFromColors, planPhotoPalette } from "./photoPalette";
import { PaletteNotice } from "./PaletteNotice";
import { useBrandKit } from "./useBrandKit";

/**
 * Muestra el acuerdo de colores y fuentes del diseño.
 * Permite crearlo desde el lienzo, desde el Kit de diseño o extrayendo colores armónicos de las fotos.
 */
export function PaletteFields({
  doc, onChange,
}: {
  doc: TemplateDocument;
  onChange: (palette: PaletteAgreement | null) => void;
}) {
  const [extracting, setExtracting] = useState(false);
  const palette = doc.palette;
  const warnings = palette ? paletteWarnings(doc) : [];
  const kit = useBrandKit();
  // Las fuentes se conservan: el kit y las fotos proponen colores, no tipografías. Si no hay letras, queda Arial.
  const currentFonts = palette?.fonts ?? suggestPalette(doc).fonts;
  const fromKit = paletteFromBrandColors(kit.colors.map((color) => color.hex), currentFonts);
  const photoPlan = planPhotoPalette(doc);
  const warningLabel = warnings.length > 0 ? ` · ${warnings.length} ${warnings.length === 1 ? "aviso" : "avisos"}` : "";

  /** Analiza las fotos visibles del lienzo en OKLab y aplica una paleta armónica con alto contraste. */
  async function applyFromPhotos() {
    if (!photoPlan.visible || extracting) return;
    setExtracting(true);
    try {
      const cards = await Promise.all(photoPlan.photoAssetIds.map((assetId) => photoCard(assetId).catch(() => null)));
      const extracted = cards.flatMap((card) => card?.dominantColors ?? []);
      const suggested = buildHarmonyPaletteFromColors(extracted, currentFonts);
      if (suggested) onChange(suggested);
    } finally {
      setExtracting(false);
    }
  }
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
                onChange={(event) => onChange(setOptionalFont(palette, 1, event.target.value))}>
                <option value="">Ninguna</option>
                {fontNames.map((font) => <option key={font} value={font}>{font}</option>)}
              </select>
            </label>
            {palette.fonts.slice(2).map((font, offset) => {
              const slot = offset + 2;
              const label = extraFontLabels[slot] ?? `Fuente ${slot + 1}`;
              return (
                <label key={`palette-font-${slot}`}>
                  {label}
                  <select aria-label={`${label} del acuerdo`} value={font}
                    onChange={(event) => onChange(setOptionalFont(palette, slot, event.target.value))}>
                    <option value="">Ninguna</option>
                    {fontNames.map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                </label>
              );
            })}
            {palette.fonts.length >= 2 && palette.fonts.length < paletteFontLimits.max && (
              <button type="button" onClick={() => onChange(addFont(palette))}>Agregar fuente</button>
            )}
            <button type="button" onClick={() => onChange(null)}>Quitar acuerdo</button>
          </>
        ) : (
          <button type="button" onClick={() => onChange(suggestPalette(doc))}>Crear acuerdo con lo que ya está</button>
        )}
        {photoPlan.visible && (
          <button type="button" disabled={extracting} onClick={() => void applyFromPhotos()}>
            {extracting ? "Analizando fotos…" : "Sugerir paleta desde fotos"}
          </button>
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

// Etiquetas legibles para los puestos adicionales del acuerdo tipográfico (hasta `paletteFontLimits.max`).
const extraFontLabels: Record<number, string> = { 2: "Tercera fuente", 3: "Cuarta fuente" };

/** Cambia una fuente sin permitir duplicados en el acuerdo. Si ya existía en otro puesto, conserva la lista única. */
function replaceFont(palette: PaletteAgreement, index: number, font: string): PaletteAgreement {
  if (!isFont(font)) return palette;
  const fonts = palette.fonts.map((item, itemIndex) => itemIndex === index ? font : item);
  return { ...palette, fonts: fonts.filter((item, itemIndex) => fonts.indexOf(item) === itemIndex) };
}

/**
 * Cambia o elimina una fuente opcional (desde el puesto 2 en adelante) sin borrar las fuentes posteriores.
 * Elegir la opción vacía quita únicamente ese puesto y compacta la lista.
 */
function setOptionalFont(palette: PaletteAgreement, index: number, font: string): PaletteAgreement {
  if (!font) {
    const remaining = palette.fonts.filter((_item, itemIndex) => itemIndex !== index);
    return { ...palette, fonts: remaining.length ? remaining : [palette.fonts[0]] };
  }
  if (!isFont(font) || palette.fonts.some((item, itemIndex) => itemIndex !== index && item === font)) return palette;
  const fonts = [...palette.fonts];
  fonts[index] = font;
  return { ...palette, fonts };
}

/** Agrega una nueva fuente del catálogo que aún no esté en el acuerdo, hasta el tope `paletteFontLimits.max`. */
function addFont(palette: PaletteAgreement): PaletteAgreement {
  if (palette.fonts.length >= paletteFontLimits.max) return palette;
  const spare = fontNames.find((font) => !palette.fonts.includes(font));
  if (!spare) return palette;
  return { ...palette, fonts: [...palette.fonts, spare] };
}

/** Comprueba que el valor del selector sea una fuente que el documento puede guardar. */
function isFont(font: string): font is PaletteAgreement["fonts"][number] {
  return (fontNames as readonly string[]).includes(font);
}
