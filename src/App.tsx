import { useEffect, useRef } from "react";
import { MenuBar } from "./ui/MenuBar";
import { Toolbar } from "./ui/Toolbar";
import { TabBar } from "./ui/TabBar";
import { Sidebar } from "./ui/Sidebar";
import { EditorPane } from "./ui/EditorPane";
import { PreviewPane } from "./ui/PreviewPane";
import { StatusBar } from "./ui/StatusBar";
import { DialogHost, Splitter, Toasts, Tooltip } from "./ui/Common";
import { AboutDialog, CodeBlockDialog, LinkDialog, RecoveryDialog, SettingsDialog, ShortcutsDialog } from "./ui/Dialogs";
import { getApp, useApp } from "./state/store";
import { BLOCKED_KEYS, EDITOR_KEY_COMMANDS, GLOBAL_KEYS, eventCombo, runCommand } from "./app/commands";
import { updateSettings } from "./app/persist";
import { getView } from "./docs/runtime";

function isTextInput(el: Element | null): boolean {
  if (!el) return false;
  if (el.closest(".cm-editor")) return false;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable;
}

function modalOpen(): boolean {
  const s = getApp();
  return s.dialogs.length > 0 || s.settingsOpen || s.shortcutsOpen || s.aboutOpen || s.recoveryOpen || !!s.linkDialog || s.codeDialog;
}

/** Application-level keyboard routing (capture phase, before CodeMirror and WebView2). */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const combo = eventCombo(e);
      if (BLOCKED_KEYS.has(combo)) {
        e.preventDefault();
        return;
      }
      if (modalOpen()) return; // dialogs handle their own keys
      const target = document.activeElement;
      const inEditor = !!target?.closest(".cm-editor");
      const globalCmd = GLOBAL_KEYS[combo];
      if (globalCmd) {
        // Ctrl+Tab etc. work everywhere; text-editing inputs keep their own keys otherwise.
        if (isTextInput(target) && !combo.startsWith("Ctrl+Tab") && !combo.startsWith("Ctrl+Shift+Tab") && combo !== "Ctrl+S" && combo !== "Ctrl+W") return;
        e.preventDefault();
        e.stopPropagation();
        runCommand(globalCmd);
        return;
      }
      const editorCmd = EDITOR_KEY_COMMANDS[combo];
      if (editorCmd && !inEditor && !isTextInput(target)) {
        // Route editor shortcuts to the editor when focus is elsewhere (tree, preview, toolbar).
        if (combo === "Ctrl+C") return;
        e.preventDefault();
        runCommand(editorCmd);
      }
    };
    window.addEventListener("keydown", onKey, true);
    const onCtx = (e: MouseEvent) => {
      // No native WebView context menu; our own menus call preventDefault themselves.
      const t = e.target as HTMLElement;
      if (!isTextInput(t)) e.preventDefault();
    };
    window.addEventListener("contextmenu", onCtx);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("contextmenu", onCtx);
    };
  }, []);
}

export default function App() {
  const layout = useApp((s) => s.settings.layout);
  const drop = useApp((s) => s.dropActive);
  const areaRef = useRef<HTMLDivElement>(null);
  useShortcuts();

  const both = layout.editor && layout.preview;
  const editorStyle: React.CSSProperties = layout.editor ? { flex: both ? `${layout.editorRatio} 1 0` : "1 1 0" } : { display: "none" };
  const previewStyle: React.CSSProperties = layout.preview ? { flex: both ? `${1 - layout.editorRatio} 1 0` : "1 1 0" } : { display: "none" };

  return (
    <div className="app">
      <MenuBar />
      <Toolbar />
      <TabBar />
      <div className="workspace">
        {layout.sidebar && (
          <>
            <Sidebar />
            <Splitter onDrag={(_d, pt) => updateSettings((s) => ({ layout: { ...s.layout, sidebarWidth: Math.round(pt.x) } }))} />
          </>
        )}
        <div className="main-area" ref={areaRef}>
          <EditorPane style={editorStyle} />
          {both && (
            <Splitter
              onDrag={(_d, pt) => {
                const r = areaRef.current?.getBoundingClientRect();
                if (r) updateSettings((s) => ({ layout: { ...s.layout, editorRatio: (pt.x - r.left) / r.width } }));
              }}
              onEnd={() => getView()?.requestMeasure()}
            />
          )}
          <PreviewPane style={previewStyle} />
        </div>
      </div>
      <StatusBar />
      <LinkDialog key={useApp((s) => (s.linkDialog ? "open" : "closed"))} />
      <CodeBlockDialog key={useApp((s) => (s.codeDialog ? "c-open" : "c-closed"))} />
      <SettingsDialog />
      <ShortcutsDialog />
      <AboutDialog />
      <RecoveryDialog />
      <DialogHost />
      <Toasts />
      <Tooltip />
      {drop && <div className="drop-overlay">Upuść pliki lub foldery, aby je otworzyć</div>}
    </div>
  );
}
