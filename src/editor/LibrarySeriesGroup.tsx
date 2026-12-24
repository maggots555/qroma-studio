import type { ReactNode } from "react";
import { Layers, Presentation } from "lucide-react";
import type { DocumentSeriesGroup } from "./documentSeries";
import type { TemplateDocument } from "./model";
import "./LibrarySeriesGroup.css";

/**
 * Agrupa visualmente las láminas que comparten un mismo `series.id` en la Biblioteca
 * y ofrece un acceso directo para exportar la serie completa como PDF o PowerPoint (`.pptx`).
 */
export function LibrarySeriesGroup({
  group,
  totalCount,
  busy,
  onExportSeries,
  children,
}: {
  group: DocumentSeriesGroup<TemplateDocument>;
  totalCount?: number;
  busy: boolean;
  onExportSeries: (group: DocumentSeriesGroup<TemplateDocument>) => void;
  children: ReactNode;
}) {
  const count = group.documents.length;
  const label = totalCount && totalCount > count
    ? `${count} de ${totalCount} láminas`
    : `${count} ${count === 1 ? "lámina" : "láminas"}`;
  return (
    <div className="library-series-block" data-series-id={group.id}>
      <div className="library-series-head">
        <div className="library-series-title">
          <span className="library-series-badge">
            <Layers size={12} aria-hidden="true" />
            Serie
          </span>
          <h3>{group.name}</h3>
          <span className="library-series-meta">{label}</span>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => onExportSeries(group)}
        >
          <Presentation size={15} aria-hidden="true" />
          Exportar PDF / PPTX
        </button>
      </div>
      {children}
    </div>
  );
}
