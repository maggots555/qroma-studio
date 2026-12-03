import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { equipmentSaleFields, equipmentSaleKeys, type EquipmentSaleDetails, type EquipmentSalePhoto } from "./equipmentSale";
import { photoSampleGroups } from "./photoCatalog";
import { storePhoto } from "./storage";

/** Captura la ficha de venta y permite elegir la foto del catálogo o cargar un archivo propio. */
export function AiEquipmentSaleFields({ details, photo, uploading, disabled, onChange, onUpload, onUploading }: {
  details: EquipmentSaleDetails;
  photo: EquipmentSalePhoto | null;
  uploading: boolean;
  disabled: boolean;
  onChange: (key: keyof EquipmentSaleDetails, value: string) => void;
  onUpload: (photo: EquipmentSalePhoto | null) => void;
  onUploading: (uploading: boolean) => void;
}) {
  const activeUpload = useRef<File | null>(null);
  const [error, setError] = useState("");

  useEffect(() => () => {
    // Al salir del formulario, una carga tardía ya no puede elegir la foto.
    if (activeUpload.current) {
      activeUpload.current = null;
      onUploading(false);
    }
  }, [onUploading]);

  /** Valida y guarda la foto con el mismo almacén que usa el inspector del editor. */
  async function uploadPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    activeUpload.current = file;
    onUploading(true);
    setError("");
    try {
      // El reemplazo solo toma el lugar de la foto anterior cuando la validación y el guardado terminan.
      const id = await storePhoto(file);
      if (activeUpload.current === file) onUpload({ id, name: file.name });
    } catch (failure) {
      if (activeUpload.current === file) setError(failure instanceof Error ? failure.message : "No se pudo cargar la foto.");
    } finally {
      if (activeUpload.current === file) {
        activeUpload.current = null;
        onUploading(false);
      }
    }
  }

  return (
    <>
      <fieldset>
        <legend>Ficha del equipo</legend>
        {equipmentSaleKeys.map((key) => {
          const { label, maxLength } = equipmentSaleFields[key];
          // El modelo identifica el equipo y el precio encabeza la venta. Cada especificación puede omitirse.
          return (
            <label key={key}>
              {label}
              <input value={details[key] ?? ""} maxLength={maxLength} required={key === "modelo" || key === "precio"}
                disabled={disabled} onChange={(event) => onChange(key, event.target.value)} />
            </label>
          );
        })}
      </fieldset>
      <fieldset>
        <legend>Foto</legend>
        <label>
          <span id="equipment-photo-source">Origen de la foto</span>
          <select aria-labelledby="equipment-photo-source" value={details.foto ?? ""} disabled={disabled || uploading}
            onChange={(event) => onChange("foto", event.target.value)}>
            <option value="">Subir foto propia</option>
            {photoSampleGroups.map(({ label, photos }) => (
              <optgroup key={label} label={label}>
                {photos.map(({ id, label: name }) => <option key={id} value={id}>{name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        {!details.foto && (
          <>
            <label>
              Foto del equipo
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled || uploading} onChange={uploadPhoto} />
            </label>
            {uploading && <p className="ai-revision-note" role="status">Cargando foto…</p>}
            {error && <p className="ai-revision-note" role="alert">{error}</p>}
            {photo && <p className="ai-revision-note" role="status">{photo.name}</p>}
          </>
        )}
      </fieldset>
    </>
  );
}
