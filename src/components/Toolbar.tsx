import React, { useCallback, useState } from 'react';
import {
  ChevronDown,
  Code2,
  Download,
  Eraser,
  FileJson,
  Menu,
  MoonStar,
  Palette,
  Redo2,
  Sparkles,
  SunMedium,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useStore, WIRE_COLORS } from '../store';
import { serializeGraph, deserializeGraph } from '../model/serialization';
import { serializeNetlist, deserializeNetlist, isNetlistFormat } from '../model/netlist';
import { EXAMPLE_CIRCUIT } from '../model/example';
import { SimToolbar } from './SimToolbar';
import type { PanelMode } from './TimingDiagram';

interface Props {
  panelMode:       PanelMode;
  setPanelMode:    (m: PanelMode) => void;
  sidebarOpen:     boolean;
  onToggleSidebar: () => void;
  onOpenCodeModal: () => void;
}

export function Toolbar({ panelMode, setPanelMode, sidebarOpen, onToggleSidebar, onOpenCodeModal }: Props) {
  const { resetGraph, loadGraph, removeSelected, undo, redo, setWireColor, setTheme } = useStore(s => ({
    resetGraph:     s.resetGraph,
    loadGraph:      s.loadGraph,
    removeSelected: s.removeSelected,
    undo:           s.undo,
    redo:           s.redo,
    setWireColor:   s.setWireColor,
    setTheme:       s.setTheme,
  }));

  const graph        = useStore(s => s.graph);
  const canUndo      = useStore(s => s.canUndo);
  const canRedo      = useStore(s => s.canRedo);
  const selComps     = useStore(s => s.selection.selectedComponentIds);
  const selWires     = useStore(s => s.selection.selectedWireIds);
  const wireColor    = useStore(s => s.wireColor);
  const theme        = useStore(s => s.theme);
  const tool         = useStore(s => s.interaction.tool);
  const hasSelection = selComps.size > 0 || selWires.size > 0;

  const isDark    = theme === 'dark';
  const nextTheme = isDark ? 'light' : 'dark';

  const [showFileMenu, setShowFileMenu] = useState(false);
  const [showWireMenu, setShowWireMenu] = useState(false);

  // ── Export: human-readable netlist (.circuit) ─────────────────────────────

  const handleExport = useCallback(() => {
    const text = serializeNetlist(graph, 'circuit');
    const blob = new Blob([text], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'circuit.circuit'; a.click();
    URL.revokeObjectURL(url);
    setShowFileMenu(false);
  }, [graph]);

  // ── Export: full internal JSON (for exact roundtripping) ──────────────────

  const handleExportFull = useCallback(() => {
    const json = serializeGraph(graph, 'circuit');
    const blob = new Blob([json], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'circuit.json'; a.click();
    URL.revokeObjectURL(url);
    setShowFileMenu(false);
  }, [graph]);

  // ── Import: detects format automatically ─────────────────────────────────

  const handleImport = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.circuit';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const text = ev.target!.result as string;
          let g;
          if (isNetlistFormat(text)) {
            g = deserializeNetlist(text);
          } else {
            g = deserializeGraph(text);
          }
          loadGraph(g);
        } catch (err) {
          alert('Invalid circuit file: ' + err);
        }
      };
      reader.readAsText(file);
    };
    input.click();
    setShowFileMenu(false);
  }, [loadGraph]);

  const handleLoadExample = useCallback(() => {
    try {
      const g = deserializeGraph(JSON.stringify(EXAMPLE_CIRCUIT));
      loadGraph(g);
    } catch (err) {
      console.error(err);
    }
    setShowFileMenu(false);
  }, [loadGraph]);

  const toolLabel =
    tool === 'wire' ? 'Wire' :
    tool === 'pan'  ? 'Pan'  : 'Select';

  return (
    <header className="clay-panel mx-3 mt-3 mb-2 flex flex-wrap items-center justify-center min-h-[3.5rem] px-2 sm:px-3 gap-1.5 sm:gap-2.5 relative z-50 overflow-x-auto overflow-y-visible">

      {/* ── Hamburger (mobile only) ─────────────────────────────────────────── */}
      <button
        onClick={onToggleSidebar}
        title={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
        className="md:hidden clay-button px-3 py-2 h-10 w-10 justify-center"
      >
        {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
      </button>

      {/* ── Brand ─────────────────────────────────────────────────────────── */}
      <div className="absolute left-3 sm:left-5 flex items-center gap-2 pr-4">
        <span className="text-sm sm:text-base font-bold tracking-tight text-[var(--text)] select-none whitespace-nowrap flex-shrink-0">
          ◈ DELTA
        </span>
      </div>

      {/* ── File actions (desktop) ────────────────────────────────────────── */}
      <div className="hidden sm:flex gap-1.5 sm:gap-2 flex-shrink-0 min-w-0">
        <ToolbarBtn onClick={handleLoadExample} label="Example" icon={<Sparkles size={16} />} />
        <ToolbarBtn onClick={handleImport}      label="Import"  icon={<Upload size={16} />} />

        <ExportDropdown
          onExportNetlist={handleExport}
          onExportFull={handleExportFull}
        />

        <ToolbarBtn onClick={resetGraph} label="Clear" icon={<Trash2 size={16} />} danger />
      </div>

      {/* ── Mobile file menu ──────────────────────────────────────────────── */}
      <div className="relative sm:hidden flex-shrink-0">
        <ToolbarBtn
          onClick={() => setShowFileMenu(v => !v)}
          label="File"
          icon={<Palette size={16} />}
        />
        {showFileMenu && (
          <div
            className="absolute top-full left-0 mt-2 z-50 w-48 clay-panel p-1"
            onMouseLeave={() => setShowFileMenu(false)}
          >
            {[
              { label: 'Example',       fn: handleLoadExample, icon: <Sparkles size={14} /> },
              { label: 'Import',        fn: handleImport, icon: <Upload size={14} /> },
              { label: 'Export',        fn: handleExport, icon: <Download size={14} /> },
              { label: 'Export (Full)', fn: handleExportFull, icon: <FileJson size={14} /> },
            ].map(({ label, fn, icon }) => (
              <button
                key={label}
                onClick={fn}
                className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--panel-soft)] transition-colors"
              >
                {icon}
                {label}
              </button>
            ))}
            <div className="border-t border-[var(--border)] mt-1 pt-1">
              <button
                onClick={() => { resetGraph(); setShowFileMenu(false); }}
                className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-[12px] font-semibold text-[var(--danger)] hover:bg-[#ffe6ec] transition-colors"
              >
                <Trash2 size={14} />
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Edit actions ───────────────────────────────────────────────────── */}
      <div className="flex gap-1 flex-shrink-0">
        <ToolbarBtn onClick={undo}           label="Undo"   icon={<Undo2 size={15} />} title="Undo"   disabled={!canUndo} compact hideLabel />
        <ToolbarBtn onClick={redo}           label="Redo"   icon={<Redo2 size={15} />} title="Redo"   disabled={!canRedo} compact hideLabel />
        <ToolbarBtn onClick={removeSelected} label="Delete" icon={<Eraser size={15} />} title="Delete" danger disabled={!hasSelection} compact hideLabel />
      </div>

      {/* ── Code Editor ─────────────────────────────────────────────────────- */}
      <ToolbarBtn onClick={onOpenCodeModal} label="Code" icon={<Code2 size={15} />} title="Code Editor" compact hideLabel />

      {/* ── Wire colour picker ─────────────────────────────────────────────── */}
      <div className="hidden sm:flex items-center relative flex-shrink-0 ml-1 min-w-[120px]">
        <button
          onClick={() => setShowWireMenu(v => !v)}
          title="Wire colour"
          className="clay-button h-10 px-3 text-[12px] font-semibold min-w-[120px] justify-between"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Palette size={15} />
            <span className="text-[11px] font-semibold text-[var(--muted)] truncate">Wire</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-full border border-[var(--border)]" style={{ background: wireColor }} />
            <ChevronDown size={14} className={`transition-transform ${showWireMenu ? 'rotate-180' : ''}`} />
          </div>
        </button>

        {showWireMenu && (
          <div
            className="absolute top-full left-0 mt-2 z-50 w-56 clay-panel p-2"
            onMouseLeave={() => setShowWireMenu(false)}
          >
            <div className="px-2 pb-2 text-[11px] font-semibold text-[var(--muted)] uppercase tracking-wide flex items-center gap-2">
              <Palette size={13} /> Wire Colour
            </div>
            <div className="grid grid-cols-2 gap-2">
              {WIRE_COLORS.map(({ hex, label }) => {
                const active = wireColor === hex;
                return (
                  <button
                    key={hex}
                    title={label}
                    onClick={() => { setWireColor(hex); setShowWireMenu(false); }}
                    style={{ background: hex }}
                    className={`h-10 rounded-lg border border-[var(--border)] text-[11px] font-semibold flex items-center justify-between px-2 shadow-[var(--inset)] ${
                      active ? 'ring-2 ring-[var(--border-strong)] scale-[1.01]' : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    <span className="text-[var(--text)] drop-shadow-sm">{label}</span>
                    <span className="w-4 h-4 rounded-full border border-[var(--border)] bg-white/60 mix-blend-soft-light" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── Active tool badge ──────────────────────────────────────────────── */}
      <div className="hidden sm:flex items-center">
        <div className="clay-chip text-[11px] font-semibold" style={{ color: 'var(--accent)' }}>
          {toolLabel}
        </div>
      </div>

      {/* ── Selection badge ─────────────────────────────────────────────────- */}
      {hasSelection && (
        <div className="hidden sm:flex items-center">
          <div className="clay-chip text-[11px] font-semibold" style={{ color: 'var(--amber)' }}>
            {selComps.size > 0 ? `${selComps.size}c` : ''}{selComps.size > 0 && selWires.size > 0 ? '+' : ''}{selWires.size > 0 ? `${selWires.size}w` : ''} sel
          </div>
        </div>
      )}

      {/* ── Theme toggle ─────────────────────────────────────────────────---- */}
      <div className="hidden sm:flex items-center flex-shrink-0 ml-1 mr-1">
        <button
          onClick={() => setTheme(nextTheme)}
          title={`Switch to ${nextTheme} mode`}
          aria-pressed={isDark}
          className="clay-button px-3 py-2 h-10 min-w-[44px] justify-center"
        >
          {isDark ? <MoonStar size={16} /> : <SunMedium size={16} />}
        </button>
      </div>

      {/* ── Sim controls ─────────────────────────────────────────────────---- */}
      <SimToolbar panelMode={panelMode} setPanelMode={setPanelMode} />

    </header>
  );
}

// ─── Export dropdown ──────────────────────────────────────────────────────────

function ExportDropdown({
  onExportNetlist,
  onExportFull,
}: {
  onExportNetlist: () => void;
  onExportFull:    () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <ToolbarBtn
        onClick={() => setOpen(v => !v)}
        label="Export"
        icon={<Download size={16} />}
      />
      {open && (
        <div
          className="absolute top-full left-0 mt-2 z-50 w-56 clay-panel p-2"
          onMouseLeave={() => setOpen(false)}
        >
          <button
            onClick={() => { onExportNetlist(); setOpen(false); }}
            className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-[12px] font-semibold text-[var(--text)] hover:bg-[var(--panel-soft)] transition-colors"
          >
            <Download size={14} /> Netlist (.circuit)
          </button>
          <div className="px-3 pb-2 text-[11px] text-[var(--muted)]">Human readable — share & edit</div>
          <div className="border-t border-[var(--border)] my-1" />
          <button
            onClick={() => { onExportFull(); setOpen(false); }}
            className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-[12px] font-semibold text-[var(--text)] hover:bg-[var(--panel-soft)] transition-colors"
          >
            <FileJson size={14} /> Full JSON (.json)
          </button>
          <div className="px-3 pb-1 text-[11px] text-[var(--muted)]">Preserves exact positions</div>
        </div>
      )}
    </div>
  );
}

// ─── Toolbar button ───────────────────────────────────────────────────────────

function ToolbarBtn({
  onClick, label, icon, danger, disabled, title, compact, hideLabel,
}: {
  onClick: () => void; label: string; icon?: React.ReactNode;
  danger?: boolean; disabled?: boolean; title?: string; compact?: boolean; hideLabel?: boolean;
}) {
  const dangerStyle = danger ? 'text-[var(--danger)]' : '';
  const sizing = compact ? 'h-10 px-3 py-2 text-[12px]' : 'h-10 px-3 sm:px-4 text-[12px]';

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      aria-label={title ?? label}
      className={`clay-button whitespace-nowrap font-semibold ${sizing} ${dangerStyle} ${disabled ? 'opacity-45 cursor-not-allowed' : ''} min-w-[44px] justify-center`}
    >
      {icon}
      {!hideLabel && (
        <>
          <span className="hidden sm:inline">{label}</span>
          <span className="sm:hidden">{label}</span>
        </>
      )}
    </button>
  );
}
