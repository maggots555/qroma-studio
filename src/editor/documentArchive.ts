import type { TemplateDocument } from "./model";

export const deleteConfirmation = "ELIMINAR";

export type DocumentArchiveAction =
  | { action: "archive" | "restore" }
  | { action: "delete"; confirmation: string };

export type TemplateCatalog = {
  items: TemplateDocument[];
  archived: TemplateDocument[];
  deleted: string[];
  skipped: number;
};

export const archiveErrors = {
  template_in_use: "Esta plantilla ya se usó para crear piezas y debe conservarse en el archivo.",
  template_unavailable: "La plantilla está archivada o se eliminó. Vuelve a abrir la Biblioteca.",
  piece_unavailable: "La pieza está archivada o se eliminó. Vuelve a abrir la Biblioteca.",
};
