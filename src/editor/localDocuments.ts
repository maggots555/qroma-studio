import { transact } from "./database";
import { documentSchema, type TemplateDocument } from "./model";
import { archiveErrors, deleteConfirmation, type DocumentArchiveAction, type TemplateCatalog } from "./documentArchive";

type ArchiveRecord = { id: string; state: "archived" | "deleted" };

// Se leen juntas al listar o guardar para que otra pestaña no cambie el estado a mitad de una operación.
const stores = ["documents", "templateArchive"];

/** Lee los documentos compatibles y separa los archivados del catálogo activo. */
function list() {
  return transact<TemplateCatalog>(stores, "readonly", (tx, done) => {
    const docs = tx.objectStore("documents").getAll();
    const archive = tx.objectStore("templateArchive").getAll();
    archive.onsuccess = () => {
      const records: ArchiveRecord[] = archive.result;
      const states = new Map(records.map(({ id, state }) => [id, state]));
      const catalog: TemplateCatalog = {
        items: [], archived: [], skipped: 0,
        deleted: records.filter(({ state }) => state === "deleted").map(({ id }) => id),
      };
      for (const row of docs.result) {
        const parsed = documentSchema.safeParse(row);
        if (!parsed.success) catalog.skipped++;
        else if (states.get(parsed.data.id) === "archived") catalog.archived.push(parsed.data);
        else catalog.items.push(parsed.data);
      }
      done(catalog);
    };
  });
}

/** Guarda con la revisión vigente y comprueba en la misma transacción el archivo del documento y de su origen. */
function save(doc: TemplateDocument) {
  return transact<TemplateDocument>(stores, "readwrite", (tx, done, fail) => {
    const docs = tx.objectStore("documents");
    const archive = tx.objectStore("templateArchive");
    const current = docs.get(doc.id);
    const state = archive.get(doc.id);
    // Solo al crear una pieza se exige que su plantilla esté activa. La pieza conserva su vínculo al restaurarla.
    const source = doc.source && doc.revision === 0 ? archive.get(doc.source.id) : undefined;
    const last = source ?? state;
    last.onsuccess = () => {
      if (state.result) return fail(Error(archiveErrors[`${doc.type}_unavailable`]));
      if (source?.result) return fail(Error(archiveErrors.template_unavailable));
      if ((current.result?.revision ?? 0) !== doc.revision) return fail();
      const next = { ...doc, revision: doc.revision + 1 };
      // La primera vez que se guarda queda la fecha. Un documento viejo sin fecha no se vuelve "recién creado" al editarlo.
      if (!current.result && !next.createdAt) next.createdAt = new Date().toISOString();
      else if (current.result?.createdAt) next.createdAt = current.result.createdAt;
      docs.put(next);
      done(next);
    };
  });
}

/** Archiva, restaura o borra un documento local tras comprobar revisión, confirmación y referencias. */
function manage(doc: TemplateDocument, command: DocumentArchiveAction) {
  return transact<TemplateDocument | null>(stores, "readwrite", (tx, done, fail) => {
    const docs = tx.objectStore("documents");
    const archive = tx.objectStore("templateArchive");
    const current = docs.get(doc.id);
    const state = archive.get(doc.id);
    state.onsuccess = () => {
      const saved: TemplateDocument | undefined = current.result;
      const archived = state.result?.state === "archived";
      if (saved?.type !== doc.type || saved.revision !== doc.revision || archived !== (command.action !== "archive")) {
        return fail();
      }
      if (command.action === "delete") {
        if (command.confirmation !== deleteConfirmation) return fail(Error("Escribe ELIMINAR para confirmar."));
        /** Borra el documento y conserva su clave para rechazar guardados pendientes de otras pestañas. */
        function remove() {
          const marker: ArchiveRecord = { id: doc.id, state: "deleted" };
          archive.put(marker);
          docs.delete(doc.id);
          done(null);
        }
        if (saved.type === "template") {
          // Contar piezas activas y archivadas dentro de la transacción protege la plantilla hasta que se borre la última.
          const pieces = docs.index("templateSource").count(doc.id);
          pieces.onsuccess = () => {
            if (pieces.result) return fail(Error(archiveErrors.template_in_use));
            remove();
          };
        } else {
          remove();
        }
        return;
      }
      if (command.action === "archive") {
        const marker: ArchiveRecord = { id: doc.id, state: "archived" };
        archive.put(marker);
      } else {
        archive.delete(doc.id);
      }
      // El cambio de estado invalida las revisiones que siguen abiertas en otra pestaña.
      const next = { ...saved, revision: saved.revision + 1 };
      docs.put(next);
      done(next);
    };
  });
}

export const localDocuments = { list, save, manage };
