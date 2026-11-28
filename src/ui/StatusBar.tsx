import { PanelLeft, SquarePen, Eye, ListTree } from "lucide-react";
import { useApp } from "../state/store";
import { runCommand } from "../app/commands";

const ENC: Record<string, string> = {
  utf8: "UTF-8",
  "utf8-bom": "UTF-8 z BOM",
  utf16le: "UTF-16 LE",
  utf16be: "UTF-16 BE",
  windows1250: "Windows-1250",
};

export function StatusBar() {
  const doc = useApp((s) => s.docs.find((d) => d.id === s.activeId));
  const stats = useApp((s) => s.stats);
  const layout = useApp((s) => s.settings.layout);
  let status: { text: string; cls: string } | null = null;
  if (doc) {
    if (doc.saving) status = { text: "Zapisywanie…", cls: "" };
    else if (doc.conflict?.kind === "modified") status = { text: "Konflikt z wersją na dysku", cls: "err" };
    else if (doc.conflict?.kind === "deleted") status = { text: "Plik usunięty z dysku", cls: "err" };
    else if (doc.dirty) status = { text: doc.path ? "Niezapisane zmiany" : "Nowy dokument (niezapisany)", cls: "dirty" };
    else status = { text: "Zapisano", cls: "ok" };
  }
  return (
    <div className="statusbar" role="status" onContextMenu={(e) => e.preventDefault()}>
      {status && <span className={`status-item ${status.cls}`}>{status.text}</span>}
      {doc?.readOnlyFile && <span className="status-item err">Tylko do odczytu</span>}
      <span className="status-spacer" />
      {doc && (
        <>
          <span className="status-item">
            Wiersz {stats.line}, kolumna {stats.col}
          </span>
          {stats.selChars > 0 && <span className="status-item">Zaznaczono: {stats.selChars} zn., {stats.selWords} sł.</span>}
          <span className="status-item">
            {stats.words.toLocaleString("pl-PL")} słów · {stats.chars.toLocaleString("pl-PL")} znaków
          </span>
          <span className="status-item">{ENC[doc.encoding] ?? doc.encoding}</span>
          <span className="status-item">{doc.lineEnding === "crlf" ? "CRLF" : "LF"}</span>
        </>
      )}
      <button className={`status-btn${layout.sidebar ? " on" : ""}`} data-tip="Panel boczny" data-kbd="Ctrl+\" aria-label="Panel boczny" onClick={() => runCommand("view.sidebar")}>
        <PanelLeft size={14} />
      </button>
      <button className={`status-btn${layout.outline ? " on" : ""}`} data-tip="Struktura dokumentu" aria-label="Struktura dokumentu" onClick={() => runCommand("view.outline")}>
        <ListTree size={14} />
      </button>
      <button className={`status-btn${layout.editor ? " on" : ""}`} data-tip="Edytor" aria-label="Edytor" onClick={() => runCommand("view.editor")}>
        <SquarePen size={14} />
      </button>
      <button className={`status-btn${layout.preview ? " on" : ""}`} data-tip="Podgląd" aria-label="Podgląd" onClick={() => runCommand("view.preview")}>
        <Eye size={14} />
      </button>
    </div>
  );
}
