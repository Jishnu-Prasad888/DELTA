import React, { useCallback, useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Code2,
  Download,
  Eraser,
  FileJson,
  Menu,
  MoonStar,
  Palette,
  Search,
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
import { AddComponentModal } from './AddComponentModal';

interface Props {
  panelMode:       PanelMode;
  setPanelMode:    (m: PanelMode) => void;
  panelTab:        'timing' | 'inputs';
  setPanelTab:     (t: 'timing' | 'inputs') => void;
  sidebarOpen:     boolean;
  onToggleSidebar: () => void;
  onOpenCodeModal: () => void;
}

export function Toolbar({ panelMode, setPanelMode, panelTab, setPanelTab, sidebarOpen, onToggleSidebar, onOpenCodeModal }: Props) {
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
  const [showEditMenu, setShowEditMenu] = useState(false);
  const [showViewMenu, setShowViewMenu] = useState(false);
  const [showWireMenu, setShowWireMenu] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showAddComponent, setShowAddComponent] = useState(false);
  const menuRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const targets = menuRefs.current.filter(Boolean) as HTMLElement[];
      const clickedInside = targets.some(el => el.contains(e.target as Node));
      if (clickedInside) return;
      setShowFileMenu(false); setShowEditMenu(false); setShowViewMenu(false); setShowWireMenu(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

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
    <header className="clay-panel mx-3 mt-3 mb-2 flex flex-wrap items-center justify-center min-h-[3.5rem] px-2 sm:px-3 gap-1.5 sm:gap-2.5 relative z-50 overflow-visible">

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

      {/* ── Menubar (File / Edit / View) ───────────────────────────────────── */}
      <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0 min-w-0" ref={el => menuRefs.current[3] = el}>
        <MenuButton label="File" open={showFileMenu} menuRef={el => menuRefs.current[0] = el} onToggle={() => { setShowFileMenu(v => !v); setShowEditMenu(false); setShowViewMenu(false); setShowShortcuts(false); }}>
          <MenuItem icon={<Sparkles size={14} />} label="Example" onClick={handleLoadExample} />
          <MenuItem icon={<Upload size={14} />} label="Import" onClick={handleImport} />
          <MenuItem icon={<Download size={14} />} label="Export">
            <MenuSubItem label="Netlist (.circuit)" onClick={handleExport} />
            <MenuSubItem label="Full JSON (.json)" onClick={handleExportFull} />
          </MenuItem>
          <MenuDivider />
          <MenuItem icon={<Code2 size={14} />} label="Shortcuts" onClick={() => { setShowShortcuts(true); setShowFileMenu(false); }} />
          <MenuItem icon={<Sparkles size={14} />} label="New">
            <MenuSubItem label="File" onClick={handleLoadExample} />
            <MenuSubItem label="Component" onClick={() => { setShowAddComponent(true); setShowFileMenu(false); }} />
          </MenuItem>
          <MenuItem icon={<Search size={14} />} label="Find (Ctrl+F)" onClick={() => { onOpenCodeModal(); }} />
          <MenuItem icon={<Search size={14} />} label="Find + Replace (Ctrl+Shift+F)" onClick={() => { onOpenCodeModal(); }} />
        </MenuButton>

        <MenuButton label="Edit" open={showEditMenu} menuRef={el => menuRefs.current[1] = el} onToggle={() => { setShowEditMenu(v => !v); setShowFileMenu(false); setShowViewMenu(false); setShowShortcuts(false); }}>
          <MenuItem icon={<Undo2 size={14} />} label="Undo" onClick={undo} disabled={!canUndo} />
          <MenuItem icon={<Redo2 size={14} />} label="Redo" onClick={redo} disabled={!canRedo} />
          <MenuItem icon={<Eraser size={14} />} label="Delete" onClick={removeSelected} disabled={!hasSelection} />
          <MenuItem icon={<Trash2 size={14} />} label="Clear" onClick={resetGraph} danger />
        </MenuButton>

        <MenuButton label="View" open={showViewMenu} menuRef={el => menuRefs.current[2] = el} onToggle={() => { setShowViewMenu(v => !v); setShowFileMenu(false); setShowEditMenu(false); setShowShortcuts(false); }}>
          <MenuItem icon={<Palette size={14} />} label="Theme">
            <MenuSubItem label="Light" onClick={() => { setTheme('light'); setShowViewMenu(false); }} />
            <MenuSubItem label="Dark" onClick={() => { setTheme('dark'); setShowViewMenu(false); }} />
          </MenuItem>
        </MenuButton>
      </div>

      {/* Inline quick actions */}
      <div className="flex gap-1 flex-shrink-0">
        <ToolbarBtn onClick={undo}           label="Undo"   icon={<Undo2 size={15} />} title="Undo"   disabled={!canUndo} compact hideLabel />
        <ToolbarBtn onClick={redo}           label="Redo"   icon={<Redo2 size={15} />} title="Redo"   disabled={!canRedo} compact hideLabel />
        <ToolbarBtn onClick={onOpenCodeModal} label="Code" icon={<Code2 size={15} />} title="Code Editor" compact hideLabel />
      </div>

      <div className="hidden sm:flex items-center relative flex-shrink-0 ml-1 min-w-[120px]" ref={el => menuRefs.current[4] = el}>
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

      {/* ── Sim controls ─────────────────────────────────────────────────---- */}
      <SimToolbar panelMode={panelMode} setPanelMode={setPanelMode} panelTab={panelTab} setPanelTab={setPanelTab} />

      {showAddComponent && (
        <AddComponentModal onClose={() => setShowAddComponent(false)} />
      )}

      {showShortcuts && (
        <ShortcutsModal onClose={() => setShowShortcuts(false)} />
      )}

    </header>
  );
}

// ─── Export dropdown ──────────────────────────────────────────────────────────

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

function MenuButton({ label, children, open, onToggle, menuRef }: { label: string; children: React.ReactNode; open: boolean; onToggle: () => void; menuRef?: (el: HTMLDivElement | null) => void }) {
  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={onToggle}
        className={`clay-button px-3 py-2 h-10 text-[12px] font-semibold ${open ? 'ring-2 ring-[var(--border-strong)]' : ''}`}
        title={label}
      >
        {label}
        <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-2 z-50 w-56 clay-panel p-1 space-y-1">
          {children}
        </div>
      )}
    </div>
  );
}

function MenuItem({ label, icon, onClick, disabled, danger, children }: { label: string; icon?: React.ReactNode; onClick?: () => void; disabled?: boolean; danger?: boolean; children?: React.ReactNode }) {
  return (
    <div className="relative group">
      <button
        onClick={onClick}
        disabled={disabled}
        className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-[12px] font-semibold transition-colors ${danger ? 'text-[var(--danger)]' : 'text-[var(--text)]'} ${disabled ? 'opacity-45 cursor-not-allowed' : 'hover:bg-[var(--panel-soft)]'}`}
      >
        {icon}
        <span className="flex-1">{label}</span>
        {children && <ChevronDown size={12} className="opacity-60" />}
      </button>
      {children && (
        <div className="absolute top-0 left-full ml-1 mt-0 z-50 clay-panel p-1 w-48 hidden group-hover:block">
          {children}
        </div>
      )}
    </div>
  );
}

function MenuSubItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-[12px] font-semibold text-[var(--text)] hover:bg-[var(--panel-soft)] transition-colors"
    >
      {label}
    </button>
  );
}

function MenuDivider() {
  return <div className="border-t border-[var(--border)] my-1" />;
}

function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const shortcuts: [string, string][] = [
    ['Select', 'V'], ['Wire', 'W'], ['Pan', 'H'],
    ['Delete', 'Del'], ['Cancel', 'Esc'],
    ['Duplicate', 'Ctrl/Cmd+D'],
    ['Undo', 'Ctrl/Cmd+Z'], ['Redo', 'Ctrl+Shift+Z / Ctrl+Y'],
    ['Backspace (wire)', '←'],
  ];

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center px-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="clay-panel p-4 w-full max-w-md relative">
        <button
          onClick={onClose}
          className="absolute top-3 right-3 clay-button px-2 py-1 text-[11px]"
          title="Close"
        >
          <X size={14} />
        </button>
        <h3 className="text-sm font-semibold mb-3">Keyboard Shortcuts</h3>
        <div className="grid grid-cols-1 gap-1.5">
          {shortcuts.map(([label, key]) => (
            <div key={label} className="flex items-center justify-between text-[11px] font-mono text-[var(--muted)]">
              <span>{label}</span>
              <span className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--panel-soft)] text-[var(--text)]">{key}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
