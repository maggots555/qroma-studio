import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";
import { QR_MAX_BYTES } from "./qrEncoder";
import { defaultQrBackground, defaultQrCornerCut, defaultQrText, isQrCodeStyle, qrCornerLimits } from "./qrCodeGeometry";

/**
 * Controles del inspector para configurar un código QR vectorial (`style: "qrCode"`):
 * enlace o texto a codificar (`item.text`), color de fondo de la tarjeta (`design.trackColor`)
 * y redondeo proporcional de las esquinas exteriores (`design.frameCut`).
 */
export function QrCodeFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!isQrCodeStyle(item.style)) return null;
  const design = item.design;
  const background = design?.trackColor ?? defaultQrBackground;
  const rawCorner = design?.frameCut ?? defaultQrCornerCut;
  const corner = Math.max(qrCornerLimits.min, Math.min(qrCornerLimits.max, rawCorner));
  const byteCount = new TextEncoder().encode(item.text.trim() || defaultQrText).length;

  return (
    <>
      <label>
        Enlace o texto del QR
        <input
          type="text"
          aria-label="Enlace o texto del QR"
          placeholder={defaultQrText}
          value={item.text}
          onChange={(event) => change({ text: event.target.value })}
        />
      </label>
      {byteCount > QR_MAX_BYTES && (
        <p className="hint">
          El texto supera {QR_MAX_BYTES} bytes UTF-8 ({byteCount} bytes); el QR acortará el final.
        </p>
      )}
      <label className="color-line">
        Fondo del QR
        <input
          type="color"
          aria-label="Fondo del QR"
          value={background}
          onChange={(event) => change({ design: { ...design, trackColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices
        value={background}
        palette={palette}
        onPick={(trackColor) => change({ design: { ...design, trackColor } })}
      />
      <DesignRange
        label="Esquinas del QR"
        {...qrCornerLimits}
        value={corner}
        unit=" %"
        onChange={(frameCut) => {
          // 0 desactiva el redondeo eliminando frameCut si el usuario prefiere tarjeta recta.
          if (frameCut === 0) {
            const { frameCut: _removed, ...rest } = design ?? {};
            change({ design: Object.keys(rest).length ? rest : undefined });
            return;
          }
          change({ design: { ...design, frameCut } });
        }}
      />
    </>
  );
}
