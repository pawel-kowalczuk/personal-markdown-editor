import { useEffect, useRef } from "react";
import { attachView, detachView, getView, onActivate, onDocChange, onSelectionChange, setEditorHooks, shownDocId } from "../docs/runtime";
import { getApp, setApp, useApp, type DocMeta } from "../state/store";
import { conflictKeepLocal, conflictOverwrite, conflictReload, conflictSaveAs, closeDoc, saveDoc, patchNotice } from "../docs/documents";
import { openCodeDialog, openLinkDialog, runCommand } from "../app/commands";
import { useContextMenu } from "./Menu";

function countWords(text: string): number {
  const m = text.match(/[\p{L}\p{N}_'’-]+/gu);
  return m ? m.length : 0;
}

let statsTimer: number | undefined;
export function updateStats(full: boolean): void {
  const v = getView();
  if (!v || !shownDocId()) {
    setApp({ stats: { line: 1, col: 1, words: 0, chars: 0, selChars: 0, selWords: 0 } });
    return;
  }
  const st = v.state;
  const head = st.selection.main.head;
  const line = st.doc.lineAt(head);
  const selText = st.selection.ranges.map((r) => st.sliceDoc(r.from, r.to)).join("\n");
  const prev = getApp().stats;
  setApp({ stats: { ...prev, line: line.number, col: head - line.from + 1, selChars: selText.length, selWords: selText ? countWords(selText) : 0 } });
  if (full) {
    clearTimeout(statsTimer);
    const delay = st.doc.length > 200_000 ? 900 : 250;
    statsTimer = window.setTimeout(() => {
      const v2 = getView();
      if (!v2) return;
      const text = v2.state.doc.toString();
      setApp((s) => ({ stats: { ...s.stats, words: countWords(text), chars: text.length } }));
    }, delay);
  }
}

function Banner({ doc }: { doc: DocMeta }) {
  const c = doc.conflict;
  if (c?.kind === "modified") {
    return (
      <div className="banner warn" role="alert">
        <span className="msg">Plik „{doc.name}” został zmieniony na dysku przez inny program, a w edytorze są niezapisane zmiany.</span>
        <button className="btn" onClick={() => conflictReload(doc.id)}>
          Wczytaj z dysku
        </button>
        <button className="btn" onClick={() => conflictKeepLocal(doc.id)}>
          Zachowaj moje zmiany
        </button>
        <button className="btn" onClick={() => conflictSaveAs(doc.id)}>
          Zapisz jako…
        </button>
        <button className="btn danger" onClick={() => conflictOverwrite(doc.id)}>
          Nadpisz plik
        </button>
      </div>
    );
  }
  if (c?.kind === "deleted") {
    return (
      <div className="banner error" role="alert">
        <span className="msg">Plik „{doc.name}” został usunięty lub przeniesiony poza aplikacją. Zawartość pozostaje otwarta w edytorze.</span>
        <button className="btn" onClick={() => saveDoc(doc.id)}>
          Zapisz ponownie
        </button>
        <button className="btn" onClick={() => conflictSaveAs(doc.id)}>
          Zapisz jako…
        </button>
        <button className="btn" onClick={() => closeDoc(doc.id)}>
          Zamknij
        </button>
      </div>
    );
  }
  if (c?.kind === "recovered") {
    return (
      <div className="banner info" role="status">
        <span className="msg">
          Przywrócono niezapisaną kopię roboczą.
          {c.missing ? " Oryginalny plik nie istnieje już na dysku." : c.diskChanged ? " Uwaga: plik na dysku zmienił się od czasu utworzenia kopii – zapis zgłosi konflikt." : ""}
        </span>
        <button className="btn" onClick={() => patchNotice(doc.id)}>
          OK
        </button>
      </div>
    );
  }
  if (doc.notice) {
    return (
      <div className="banner info" role="status">
        <span className="msg">{doc.notice}</span>
        <button className="btn" onClick={() => patchNotice(doc.id)}>
          OK
        </button>
      </div>
    );
  }
  return null;
}

export function EditorPane({ style }: { style: React.CSSProperties }) {
  const host = useRef<HTMLDivElement>(null);
  const active = useApp((s) => s.docs.find((d) => d.id === s.activeId));
  const ctx = useContextMenu();

  useEffect(() => {
    if (!host.current) return;
    attachView(host.current);
    setEditorHooks({ onLink: openLinkDialog, onCodeBlock: openCodeDialog });
    const off1 = onSelectionChange(() => updateStats(false));
    const off2 = onActivate(() => updateStats(true));
    const off3 = onDocChange(() => updateStats(true));
    return () => {
      off1();
      off2();
      off3();
      detachView();
    };
  }, []);

  return (
    <div className="editor-pane" style={style}>
      {active && <Banner doc={active} />}
      <div
        className="editor-host"
        ref={host}
        style={{ display: active ? undefined : "none" }}
        onContextMenu={(e) =>
          ctx.open(e, [
            { type: "cmd", id: "edit.undo" },
            { type: "cmd", id: "edit.redo" },
            { type: "sep" },
            { type: "cmd", id: "edit.cut" },
            { type: "cmd", id: "edit.copy" },
            { type: "cmd", id: "edit.paste" },
            { type: "cmd", id: "edit.selectAll" },
            { type: "sep" },
            { type: "cmd", id: "fmt.bold" },
            { type: "cmd", id: "fmt.italic" },
            { type: "cmd", id: "fmt.link" },
          ])
        }
      />
      {!active && (
        <div className="empty-state">
          <div>Brak otwartych dokumentów</div>
          <div className="actions">
            <button className="btn" onClick={() => runCommand("file.new")}>
              Nowy dokument
            </button>
            <button className="btn" onClick={() => runCommand("file.open")}>
              Otwórz plik…
            </button>
            <button className="btn" onClick={() => runCommand("file.openFolder")}>
              Otwórz folder…
            </button>
          </div>
        </div>
      )}
      {ctx.node}
    </div>
  );
}

