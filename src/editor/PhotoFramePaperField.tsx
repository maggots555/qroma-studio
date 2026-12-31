import { BrandColorChoices } from "./BrandColorChoices";
import type { LayerData, PaletteAgreement } from "./model";
import { isDecorativePhotoFrame } from "./photoDecorativeFrames";
import {
  acceptsPhotoFramePaper,
  acceptsPhotoWindowColor,
  defaultColorForPhotoFrame,
  defaultPhotoWindowColor,
  photoFramePaperColor,
  photoWindowColor,
} from "./photoFramePaper";
import { filmLabelMaxLength } from "./stationeryPatterns";

/**
 * Control del inspector para activar y elegir el color de fondo de papel (`design.trackColor`)
 * dentro de un marco fotográfico recortado (estampilla, arco, papel rasgado, mancha, círculo, etc.).
 * Permite que los recortes transparentes del catálogo conserven visible toda la forma del marco.
 */
export function PhotoFramePaperField({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!acceptsPhotoFramePaper(item)) return null;
  const current = photoFramePaperColor(item);
  const enabled = current !== null;
  const decorative = isDecorativePhotoFrame(item.style);
  const pickerValue = current ?? defaultColorForPhotoFrame(item.style);
  const supportsWindowColor = acceptsPhotoWindowColor(item);
  const currentWindow = photoWindowColor(item);
  const windowEnabled = currentWindow !== null;
  const windowPickerValue = currentWindow ?? defaultPhotoWindowColor;

  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => {
            if (event.target.checked) {
              change({ design: { ...item.design, trackColor: pickerValue } });
              return;
            }
            const { trackColor: _drop, ...rest } = item.design ?? {};
            change({ design: Object.keys(rest).length ? rest : undefined });
          }}
        />
        {decorative ? "Color personalizado del marco" : "Fondo de papel del marco"}
      </label>
      {enabled && (
        <>
          <label className="color-line">
            {decorative ? "Color del marco" : "Color del papel"}
            <input
              type="color"
              aria-label={decorative ? "Color del marco" : "Color del papel"}
              value={pickerValue}
              onChange={(event) => change({ design: { ...item.design, trackColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={pickerValue}
            palette={palette}
            onPick={(trackColor) => change({ design: { ...item.design, trackColor } })}
          />
        </>
      )}
      {supportsWindowColor && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={windowEnabled}
              onChange={(event) => {
                if (event.target.checked) {
                  change({ design: { ...item.design, photoWindowColor: windowPickerValue } });
                  return;
                }
                const { photoWindowColor: _drop, ...rest } = item.design ?? {};
                change({ design: Object.keys(rest).length ? rest : undefined });
              }}
            />
            Fondo interior de la ventana
          </label>
          {windowEnabled && (
            <>
              <label className="color-line">
                Color de ventana
                <input
                  type="color"
                  aria-label="Color de ventana"
                  value={windowPickerValue}
                  onChange={(event) => change({ design: { ...item.design, photoWindowColor: event.target.value } })}
                />
              </label>
              <BrandColorChoices
                value={windowPickerValue}
                palette={palette}
                onPick={(nextColor) => change({ design: { ...item.design, photoWindowColor: nextColor } })}
              />
            </>
          )}
        </>
      )}
      {item.style === "photoFilm" && (
        <label>
          Número o etiqueta de película
          <input
            type="text"
            aria-label="Etiqueta de película"
            placeholder="Ej. 05A o VERANO 400"
            maxLength={filmLabelMaxLength}
            value={item.design?.filmLabel ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              if (!value.trim()) {
                const { filmLabel: _drop, ...rest } = item.design ?? {};
                change({ design: Object.keys(rest).length ? rest : undefined });
                return;
              }
              change({ design: { ...item.design, filmLabel: value } });
            }}
          />
        </label>
      )}
    </>
  );
}
