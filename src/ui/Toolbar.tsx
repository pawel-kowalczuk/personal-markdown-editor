import {
  Bold,
  Code,
  FilePlus2,
  FileUp,
  FolderOpen,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Save,
  SquareCode,
  Strikethrough,
  Undo2,
  Columns2,
  PanelLeft,
  ArrowDownUp,
  TextSelect,
} from "lucide-react";
import { commands, runCommand } from "../app/commands";
import { useApp } from "../state/store";

function Tool({ id, icon, text, active }: { id: string; icon?: React.ReactNode; text?: string; active?: boolean }) {
  const c = commands[id];
  useApp((s) => s.activeId); // re-evaluate enabled state on tab change
  const enabled = c.enabled ? c.enabled() : true;
  return (
    <button
      className={`tool${active ? " active" : ""}`}
      data-tip={c.label}
      data-kbd={c.shortcut ?? ""}
      aria-label={c.label}
      aria-pressed={active}
      disabled={!enabled}
      // Keep the editor focus and selection: never take focus on mouse down.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => runCommand(id)}
    >
      {icon}
      {text && <span className="hlabel">{text}</span>}
    </button>
  );
}

const S = 16;

export function Toolbar() {
  const settings = useApp((s) => s.settings);
  useApp((s) => s.docs);
  const l = settings.layout;
  return (
    <div className="toolbar" role="toolbar" aria-label="Narzędzia formatowania" onContextMenu={(e) => e.preventDefault()}>
      <Tool id="file.new" icon={<FilePlus2 size={S} />} />
      <Tool id="file.open" icon={<FileUp size={S} />} />
      <Tool id="file.openFolder" icon={<FolderOpen size={S} />} />
      <Tool id="file.save" icon={<Save size={S} />} />
      <span className="tool-sep" />
      <Tool id="edit.undo" icon={<Undo2 size={S} />} />
      <Tool id="edit.redo" icon={<Redo2 size={S} />} />
      <span className="tool-sep" />
      <Tool id="fmt.bold" icon={<Bold size={S} />} />
      <Tool id="fmt.italic" icon={<Italic size={S} />} />
      <Tool id="fmt.strike" icon={<Strikethrough size={S} />} />
      <span className="tool-sep" />
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <Tool key={n} id={`fmt.h${n}`} text={`H${n}`} />
      ))}
      <span className="tool-sep" />
      <Tool id="fmt.ul" icon={<List size={S} />} />
      <Tool id="fmt.ol" icon={<ListOrdered size={S} />} />
      <Tool id="fmt.task" icon={<ListChecks size={S} />} />
      <span className="tool-sep" />
      <Tool id="fmt.quote" icon={<Quote size={S} />} />
      <Tool id="fmt.code" icon={<Code size={S} />} />
      <Tool id="fmt.codeblock" icon={<SquareCode size={S} />} />
      <Tool id="fmt.link" icon={<Link2 size={S} />} />
      <Tool id="fmt.hr" icon={<Minus size={S} />} />
      <span className="toolbar-spacer" />
      <Tool id="view.syncScroll" icon={<ArrowDownUp size={S} />} active={settings.sync.scroll} />
      <Tool id="view.syncSelection" icon={<TextSelect size={S} />} active={settings.sync.selection} />
      <span className="tool-sep" />
      <Tool id="view.sidebar" icon={<PanelLeft size={S} />} active={l.sidebar} />
      <Tool id="view.both" icon={<Columns2 size={S} />} active={l.editor && l.preview} />
    </div>
  );
}
