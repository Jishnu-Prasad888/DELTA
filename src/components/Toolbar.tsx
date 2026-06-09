/**
 * Toolbar.tsx
 * Placement: src/components/Toolbar.tsx
 *
 * Changes from original:
 *   • Export now saves a human-readable netlist (.circuit) instead of raw JSON.
 *   • Import accepts both the old internal format (.json) and the new netlist (.circuit / .json v2).
 *   • A second "Export JSON" option saves the full internal format for roundtripping.
 */

import React, { useCallback, useState } from 'react';
import { useStore, WIRE_COLORS } from '../store';
import { serializeGraph, deserializeGraph } from '../model/serialization';
import { serializeNetlist, deserializeNetlist, isNetlistFormat } from '../model/netlist';
import { EXAMPLE_CIRCUIT } from '../model/example';
import { SimToolbar } from './SimToolbar';
import { CodeEditorModal } from './CodeEditorModal';
import type { PanelMode } from './TimingDiagram';

interface Props {
  panelMode:       PanelMode;
  setPanelMode:    (m: PanelMode) => void;
  sidebarOpen:     boolean;
  onToggleSidebar: () => void;
}

export function Toolbar({ panelMode, setPanelMode, sidebarOpen, onToggleSidebar }: Props) {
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

  const [showFileMenu, setShowFileMenu] = useState(false);
  const [showCodeEditor, setShowCodeEditor] = useState(false);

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

  const compCount = Object.keys(graph.components).length;
  const wireCount = Object.keys(graph.wires).length;
  const netCount  = Object.keys(graph.nets).length;

  const toolLabel =
    tool === 'wire' ? 'Wire' :
    tool === 'pan'  ? 'Pan'  : 'Select';
  const toolColor =
    tool === 'wire' ? 'text-green-400' :
    tool === 'pan'  ? 'text-yellow-400' : 'text-blue-400';

  return (
    <header className="flex items-center h-10 px-2 bg-[#0d1117] border-b border-[#1e2a3a] flex-shrink-0 gap-1 sm:gap-1.5 relative z-50">

      {/* ── Hamburger (mobile only) ─────────────────────────────────────────── */}
      <button
        onClick={onToggleSidebar}
        title={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
        className="md:hidden flex items-center justify-center w-7 h-7 rounded text-slate-500 hover:bg-[#1e2a3a] hover:text-slate-200 transition-colors flex-shrink-0"
      >
        <svg viewBox="0 0 16 12" className="w-4 h-3" fill="currentColor">
          {sidebarOpen
            ? <path d="M1 1L15 11M15 1L1 11" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round"/>
            : <>
                <rect y="0"  width="16" height="2" rx="1"/>
                <rect y="5"  width="16" height="2" rx="1"/>
                <rect y="10" width="16" height="2" rx="1"/>
              </>
          }
        </svg>
      </button>

      {/* ── Brand ─────────────────────────────────────────────────────────── */}
      <span className="font-mono text-sm font-bold text-blue-400 tracking-tight select-none whitespace-nowrap flex-shrink-0">
        ◈ DELTA
      </span>

      <div className="w-px h-5 bg-[#1e2a3a] flex-shrink-0" />

      {/* ── File actions (desktop) ────────────────────────────────────────── */}
      <div className="hidden sm:flex gap-0.5 flex-shrink-0">
        <ToolbarBtn onClick={handleLoadExample} label="Example" />
        <ToolbarBtn onClick={handleImport}      label="Import"  />

        {/* Export dropdown */}
        <ExportDropdown
          onExportNetlist={handleExport}
          onExportFull={handleExportFull}
        />

        <ToolbarBtn onClick={resetGraph} label="Clear" danger />
      </div>

      {/* ── Mobile file menu ──────────────────────────────────────────────── */}
      <div className="relative sm:hidden flex-shrink-0">
        <ToolbarBtn
          onClick={() => setShowFileMenu(v => !v)}
          label="File ▾"
        />
        {showFileMenu && (
          <div
            className="absolute top-full left-0 mt-1 z-50 bg-[#0d1117] border border-[#1e2a3a] rounded-lg shadow-xl py-1 min-w-[130px]"
            onMouseLeave={() => setShowFileMenu(false)}
          >
            {[
              { label: 'Example',       fn: handleLoadExample },
              { label: 'Import',        fn: handleImport },
              { label: 'Export',        fn: handleExport },
              { label: 'Export (Full)', fn: handleExportFull },
            ].map(({ label, fn }) => (
              <button
                key={label}
                onClick={fn}
                className="w-full text-left px-3 py-1.5 text-[11px] font-mono text-slate-400 hover:bg-[#1e2a3a] hover:text-slate-200 transition-colors"
              >
                {label}
              </button>
            ))}
            <div className="border-t border-[#1e2a3a] mt-1 pt-1">
              <button
                onClick={() => { resetGraph(); setShowFileMenu(false); }}
                className="w-full text-left px-3 py-1.5 text-[11px] font-mono text-red-500 hover:bg-red-900/30 hover:text-red-300 transition-colors"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="w-px h-5 bg-[#1e2a3a] flex-shrink-0" />

      {/* ── Edit actions ───────────────────────────────────────────────────── */}
      <div className="flex gap-0.5 flex-shrink-0">
        <ToolbarBtn onClick={undo}           label="↩"        title="Undo"   disabled={!canUndo} />
        <ToolbarBtn onClick={redo}           label="↪"        title="Redo"   disabled={!canRedo} />
        <ToolbarBtn onClick={removeSelected} label="⌫"        title="Delete" danger disabled={!hasSelection} />
      </div>

      <div className="w-px h-5 bg-[#1e2a3a] flex-shrink-0" />

      {/* ── Code Editor ────────────────────────────────────────────────────── */}
      <ToolbarBtn onClick={() => setShowCodeEditor(true)} label="</>" title="Code Editor" />

      {/* ── Wire colour picker ─────────────────────────────────────────────── */}
      <div className="hidden sm:flex items-center gap-1 flex-shrink-0">
        <div className="w-px h-5 bg-[#1e2a3a] flex-shrink-0" />
        <span className="text-[10px] font-mono text-slate-600 select-none">Wire</span>
        <span className="w-3 h-3 rounded-full border border-white/20 flex-shrink-0" style={{ background: wireColor }} />
        {WIRE_COLORS.map(({ hex, label }) => {
          const active = wireColor === hex;
          return (
            <button
              key={hex}
              title={label}
              onClick={() => setWireColor(hex)}
              style={{ background: hex }}
              className={`w-3.5 h-3.5 rounded-full transition-all duration-150 border-2 flex-shrink-0 ${
                active ? 'border-white scale-125 shadow-md' : 'border-transparent opacity-50 hover:opacity-100 hover:scale-110'
              }`}
            />
          );
        })}
      </div>

      {/* ── Active tool badge ──────────────────────────────────────────────── */}
      <div className="hidden sm:flex items-center gap-1 bg-[#0a0d12] border border-[#1e2a3a] rounded px-2 py-0.5 flex-shrink-0">
        <span className={`text-[10px] font-mono font-semibold ${toolColor}`}>{toolLabel}</span>
      </div>

      {/* ── Selection badge ────────────────────────────────────────────────── */}
      {hasSelection && (
        <div className="hidden sm:flex items-center bg-amber-900/20 border border-amber-500/30 rounded px-2 py-0.5 flex-shrink-0">
          <span className="text-[10px] font-mono text-amber-400">
            {selComps.size > 0 ? `${selComps.size}c` : ''}{selComps.size > 0 && selWires.size > 0 ? '+' : ''}{selWires.size > 0 ? `${selWires.size}w` : ''} sel
          </span>
        </div>
      )}

      {/* ── Theme toggle ───────────────────────────────────────────────────── */}
      <div className="hidden sm:flex items-center flex-shrink-0 ml-1 mr-1">
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="p-1 rounded text-[12px] text-slate-500 hover:bg-[#1e2a3a] hover:text-slate-200 transition-colors"
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
      </div>

      {/* ── Sim controls ───────────────────────────────────────────────────── */}
      <SimToolbar panelMode={panelMode} setPanelMode={setPanelMode} />

      {/* ── Stats ─────────────────────────────────────────────────────────── */}
      <div className="ml-auto hidden lg:flex gap-3 text-[10px] font-mono text-slate-600 select-none flex-shrink-0">
        <span><span className="text-slate-400">{compCount}</span> comp</span>
        <span><span className="text-slate-400">{wireCount}</span> wires</span>
        <span><span className="text-slate-400">{netCount}</span> nets</span>
      </div>

      {/* ── Code Editor Modal ──────────────────────────────────────────────── */}
      <CodeEditorModal isOpen={showCodeEditor} onClose={() => setShowCodeEditor(false)} />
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
      <button
        onClick={() => setOpen(v => !v)}
        className="px-2 py-1 rounded text-[10px] font-mono transition-colors whitespace-nowrap text-slate-500 hover:bg-[#1e2a3a] hover:text-slate-200"
      >
        Export ▾
      </button>
      {open && (
        <div
          className="absolute top-full left-0 mt-1 z-50 bg-[#0d1117] border border-[#1e2a3a] rounded-lg shadow-xl py-1 min-w-[150px]"
          onMouseLeave={() => setOpen(false)}
        >
          <button
            onClick={() => { onExportNetlist(); setOpen(false); }}
            className="w-full text-left px-3 py-1.5 text-[11px] font-mono text-slate-400 hover:bg-[#1e2a3a] hover:text-slate-200 transition-colors"
          >
            Netlist (.circuit)
          </button>
          <div className="px-3 pb-1 text-[9px] font-mono text-slate-600 leading-tight">
            Human-readable — share &amp; hand-edit
          </div>
          <div className="border-t border-[#1e2a3a]" />
          <button
            onClick={() => { onExportFull(); setOpen(false); }}
            className="w-full text-left px-3 py-1.5 text-[11px] font-mono text-slate-400 hover:bg-[#1e2a3a] hover:text-slate-200 transition-colors"
          >
            Full JSON (.json)
          </button>
          <div className="px-3 pb-1 text-[9px] font-mono text-slate-600 leading-tight">
            Preserves exact positions
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Toolbar button ───────────────────────────────────────────────────────────

function ToolbarBtn({
  onClick, label, danger, disabled, title,
}: {
  onClick: () => void; label: string;
  danger?: boolean; disabled?: boolean; title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      className={`px-2 py-1 rounded text-[10px] font-mono transition-colors whitespace-nowrap disabled:opacity-25 disabled:cursor-not-allowed ${
        danger
          ? 'text-red-500 hover:bg-red-900/30 hover:text-red-300 disabled:hover:bg-transparent'
          : 'text-slate-500 hover:bg-[#1e2a3a] hover:text-slate-200 disabled:hover:bg-transparent'
      }`}
    >
      {label}
    </button>
  );
}
