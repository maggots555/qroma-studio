import { useState } from "react";
import { Download, Film, Presentation } from "lucide-react";
import {
  exportFormatMeta,
  exportFormats,
  exportQualityLimits,
  type ExportFormat,
} from "./exportFormat";
import { downloadExportImage } from "./exportImage";
import type { TemplateDocument } from "./model";
import "./ExportImageControls.css";

/**
 * Permite elegir formato de descarga (PNG, JPG o WebP) y calidad desde el diálogo de Vista previa,
 * sin amontonar botones adicionales en la barra superior del editor.
 */
export function ExportImageControls({
  doc,
  disabled,
  primary = false,
  onExportPng,
  onExportDeck,
  onExportMotion,
}: {
  doc: TemplateDocument;
  disabled: boolean;
  primary?: boolean;
  onExportPng?: () => void;
  onExportDeck?: () => void;
  onExportMotion?: () => void;
}) {
  const [format, setFormat] = useState<ExportFormat>("png");
  const [quality, setQuality] = useState<number>(exportQualityLimits.default);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const meta = exportFormatMeta[format];

  /** Ejecuta la exportación en el formato seleccionado, usando el flujo estándar para PNG si se pasó callback. */
  async function handleDownload() {
    if (disabled || busy) return;
    if (format === "png" && onExportPng) {
      onExportPng();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await downloadExportImage(doc, format, quality);
    } catch (err) {
      setError(err instanceof Error ? err.message : `No se pudo generar el archivo ${meta.label}.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="export-controls">
      <div className="export-controls-row">
        <div className="segments" role="group" aria-label="Formato de imagen">
          {exportFormats.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={format === option}
              onClick={() => {
                setFormat(option);
                setError("");
              }}
            >
              {exportFormatMeta[option].label}
            </button>
          ))}
        </div>
        {meta.supportsQuality && (
          <label className="export-quality">
            <span>Calidad {quality} %</span>
            <input
              type="range"
              aria-label="Calidad de exportación"
              min={exportQualityLimits.min}
              max={exportQualityLimits.max}
              value={quality}
              onChange={(event) => setQuality(event.target.valueAsNumber)}
            />
          </label>
        )}
        <button
          type="button"
          className={primary ? "primary" : undefined}
          disabled={disabled || busy}
          onClick={() => void handleDownload()}
        >
          <Download />
          {busy ? `Generando ${meta.label}…` : `Descargar ${meta.label}`}
        </button>
        {onExportDeck && (
          <button
            type="button"
            disabled={disabled || busy}
            onClick={onExportDeck}
          >
            <Presentation />
            PDF / PPTX
          </button>
        )}
        {onExportMotion && (
          <button
            type="button"
            disabled={disabled || busy}
            onClick={onExportMotion}
          >
            <Film />
            Video / GIF
          </button>
        )}
      </div>
      {error && <p className="export-error" role="alert">{error}</p>}
    </div>
  );
}
