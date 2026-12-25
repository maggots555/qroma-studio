import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";
import { qrMaxBytesForLevel } from "./qrEncoder";
import {
  defaultQrBackground,
  defaultQrCornerCut,
  defaultQrLogoSize,
  defaultQrText,
  isQrCodeStyle,
  qrCornerLimits,
  qrDotStyleLabels,
  qrDotStyles,
  qrLogoFitLabels,
  qrLogoFits,
  qrLogoSafeMaxPercent,
  qrLogoShapeLabels,
  qrLogoShapes,
  qrLogoSizeLimits,
  type QrDotStyle,
  type QrLogoFit,
  type QrLogoShape,
} from "./qrCodeGeometry";
import { storePhoto } from "./storage";
import { useBrandKit } from "./useBrandKit";

/**
 * Controles del inspector para configurar un código QR vectorial (`style: "qrCode"`):
 * enlace o texto (`item.text`), estilo de módulos/ojos (`qrDotStyle`), color de fondo (`trackColor`),
 * redondeo exterior (`frameCut`) y logo central (`qrLogoAssetId`, `qrLogoShape`, `qrLogoFit`, `qrLogoSize`)
 * con activación automática de corrección de errores nivel H (30 %).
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
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState("");
  const kit = useBrandKit();

  if (!isQrCodeStyle(item.style)) return null;
  const design = item.design;
  const background = design?.trackColor ?? defaultQrBackground;
  const rawCorner = design?.frameCut ?? defaultQrCornerCut;
  const corner = Math.max(qrCornerLimits.min, Math.min(qrCornerLimits.max, rawCorner));
  const dotStyle: QrDotStyle = design?.qrDotStyle ?? "square";
  const logoAssetId = design?.qrLogoAssetId;
  const logoShape: QrLogoShape = design?.qrLogoShape ?? "rounded";
  const logoFit: QrLogoFit = design?.qrLogoFit ?? "contain";
  const logoSize = Math.max(
    qrLogoSizeLimits.min,
    Math.min(qrLogoSizeLimits.max, design?.qrLogoSize ?? defaultQrLogoSize),
  );
  const ecLevel = logoAssetId ? "H" : "M";
  const maxBytes = qrMaxBytesForLevel(ecLevel);
  const byteCount = new TextEncoder().encode(item.text.trim() || defaultQrText).length;
  const kitAssets = [...kit.logos, ...kit.photos];

  /** Valida e importa un archivo de imagen local en IndexedDB para incrustarlo como logo central del QR. */
  async function handleLogoUpload(file: File | undefined) {
    if (!file) return;
    setUploadError("");
    try {
      const id = await storePhoto(file);
      change({ design: { ...design, qrLogoAssetId: id } });
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "No se pudo cargar el logo del QR.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  /** Quita el logo central y limpia su tamaño, forma y encaje para volver al nivel de corrección M. */
  function clearLogo() {
    const { qrLogoAssetId: _a, qrLogoSize: _s, qrLogoShape: _sh, qrLogoFit: _f, ...rest } = design ?? {};
    change({ design: Object.keys(rest).length ? rest : undefined });
  }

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
      {!item.text.trim() && (
        <p className="hint">
          Sin enlace propio: el QR codifica el ejemplo ({defaultQrText}). Escribe tu URL o texto antes de exportar.
        </p>
      )}
      {byteCount > maxBytes && (
        <p className="hint">
          El texto supera {maxBytes} bytes UTF-8 para nivel {ecLevel} ({byteCount} bytes); el QR acortará el final.
        </p>
      )}
      <label>
        Estilo de módulos
        <select
          aria-label="Estilo de módulos"
          value={dotStyle}
          onChange={(event) => {
            const next = event.target.value as QrDotStyle;
            if (next === "square") {
              const { qrDotStyle: _removed, ...rest } = design ?? {};
              change({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            change({ design: { ...design, qrDotStyle: next } });
          }}
        >
          {qrDotStyles.map((option) => (
            <option key={option} value={option}>{qrDotStyleLabels[option]}</option>
          ))}
        </select>
      </label>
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
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        aria-label="Subir logo para QR"
        onChange={(event) => { void handleLogoUpload(event.target.files?.[0]); }}
      />
      <button
        type="button"
        className="full"
        onClick={() => fileRef.current?.click()}
      >
        <ImagePlus size={15} />
        {logoAssetId ? "Cambiar logo central" : "Agregar logo central"}
      </button>
      {kitAssets.length > 0 && (
        <label>
          Logo desde mi Kit
          <select
            aria-label="Logo desde mi Kit"
            value={kitAssets.some((entry) => entry.id === logoAssetId) ? logoAssetId : ""}
            onChange={(event) => {
              const chosen = event.target.value;
              if (chosen) change({ design: { ...design, qrLogoAssetId: chosen } });
            }}
          >
            <option value="" disabled>Elegir del Kit de diseño</option>
            {kitAssets.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.label}</option>
            ))}
          </select>
        </label>
      )}
      {uploadError && <p className="hint">{uploadError}</p>}
      {logoAssetId && (
        <>
          <p className="hint">
            Corrección de errores nivel H (30 %) activa automáticamente para mantener el QR escaneable.
          </p>
          <label>
            Forma de la ventana del logo
            <select
              aria-label="Forma de la ventana del logo"
              value={logoShape}
              onChange={(event) => {
                change({ design: { ...design, qrLogoShape: event.target.value as QrLogoShape } });
              }}
            >
              {qrLogoShapes.map((option) => (
                <option key={option} value={option}>{qrLogoShapeLabels[option]}</option>
              ))}
            </select>
          </label>
          <label>
            Encaje del logo
            <select
              aria-label="Encaje del logo en QR"
              value={logoFit}
              onChange={(event) => {
                change({ design: { ...design, qrLogoFit: event.target.value as QrLogoFit } });
              }}
            >
              {qrLogoFits.map((option) => (
                <option key={option} value={option}>{qrLogoFitLabels[option]}</option>
              ))}
            </select>
          </label>
          <DesignRange
            label="Tamaño del logo"
            {...qrLogoSizeLimits}
            value={logoSize}
            unit=" %"
            onChange={(qrLogoSize) => change({ design: { ...design, qrLogoSize } })}
          />
          {logoSize > qrLogoSafeMaxPercent && (
            <p className="hint">
              Más de {qrLogoSafeMaxPercent} % puede dificultar la lectura en algunos celulares.
            </p>
          )}
          <button type="button" className="full" onClick={clearLogo}>
            <Trash2 size={15} />
            Quitar logo central
          </button>
        </>
      )}
    </>
  );
}
