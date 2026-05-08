import React, { useCallback } from 'react';
import { useStore, WIRE_COLORS } from '../store';
import { serializeGraph, deserializeGraph } from '../model/serialization';
import { EXAMPLE_CIRCUIT } from '../model/example';

export function Toolbar() {
  const { resetGraph, loadGraph, removeSelected, undo, redo, setWireColor } = useStore(s => ({
    resetGraph:     s.resetGraph,
    loadGraph:      s.loadGraph,
    removeSelected: s.removeSelected,
    undo:           s.undo,
    redo:           s.redo,
    setWireColor:   s.setWireColor,
  }));
  const graph      = useStore(s => s.graph);
  const canUndo    = useStore(s => s.canUndo);
  const canRedo    = useStore(s => s.canRedo);
  const selComps   = useStore(s => s.selection.selectedComponentIds);
  const selWires   = useStore(s => s.selection.selectedWireIds);
  const wireColor  = useStore(s => s.wireColor);
  const hasSelection = selComps.size > 0 || selWires.size > 0;

  const handleExport = useCallback(() => {
    const json = serializeGraph(graph, 'circuit');
    const blob = new Blob([json], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'circuit.json'; a.click();
    URL.revokeObjectURL(url);
  }, [graph]);

  const handleImport = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const g = deserializeGraph(ev.target!.result as string);
          loadGraph(g);
        } catch (err) {
          alert('Invalid circuit file: ' + err);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }, [loadGraph]);

  const handleLoadExample = useCallback(() => {
    try {
      const g = deserializeGraph(JSON.stringify(EXAMPLE_CIRCUIT));
      loadGraph(g);
    } catch (err) {
      console.error(err);
    }
  }, [loadGraph]);

  const compCount = Object.keys(graph.components).length;
  const wireCount = Object.keys(graph.wires).length;
  const netCount  = Object.keys(graph.nets).length;

  return (
    <header className="flex items-center h-10 px-3 bg-panel border-b border-border flex-shrink-0 gap-3">
      {/* Logo */}
      <span className="font-mono text-sm font-semibold text-accent tracking-tight mr-2">
        ◈ LogiSim<span className="text-slate-500 font-normal">·ts</span>
      </span>

      {/* Actions */}
      <div className="flex gap-1">
        <ToolbarBtn onClick={handleLoadExample} label="Example" />
        <ToolbarBtn onClick={handleImport}  label="Import" />
        <ToolbarBtn onClick={handleExport}  label="Export" />
        <ToolbarBtn onClick={resetGraph}    label="Clear"  danger />
      </div>

      {/* Separator */}
      <div className="w-px h-5 bg-border mx-1" />

      {/* Edit actions */}
      <div className="flex gap-1">
        <ToolbarBtn onClick={undo}           label="↩ Undo"  disabled={!canUndo} />
        <ToolbarBtn onClick={redo}           label="↪ Redo"  disabled={!canRedo} />
        <ToolbarBtn onClick={removeSelected} label="⌫ Delete" danger disabled={!hasSelection} />
      </div>

      {/* Separator */}
      <div className="w-px h-5 bg-border mx-1" />

      {/* Wire colour picker */}
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-mono text-slate-500 select-none">Wire</span>
        {/* Active colour preview dot */}
        <span
          className="inline-block w-3 h-3 rounded-full border border-white/20 flex-shrink-0"
          style={{ background: wireColor }}
        />
        {/* Colour chips */}
        {WIRE_COLORS.map(({ hex, label }) => {
          const active = wireColor === hex;
          return (
            <button
              key={hex}
              title={label}
              onClick={() => setWireColor(hex)}
              style={{ background: hex }}
              className={`w-4 h-4 rounded-full transition-all duration-150 border-2 flex-shrink-0 ${
                active
                  ? 'border-white scale-125 shadow-lg'
                  : 'border-transparent opacity-60 hover:opacity-100 hover:scale-110'
              }`}
            />
          );
        })}
      </div>

      {/* Stats */}
      <div className="ml-auto flex gap-4 text-xs font-mono text-slate-500">
        <span><span className="text-slate-400">{compCount}</span> components</span>
        <span><span className="text-slate-400">{wireCount}</span> wires</span>
        <span><span className="text-slate-400">{netCount}</span> nets</span>
      </div>
    </header>
  );
}

function ToolbarBtn({
  onClick, label, danger, disabled,
}: { onClick: () => void; label: string; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`px-2.5 py-1 rounded text-xs font-mono transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
        danger
          ? 'text-red-400 hover:bg-red-900/30 hover:text-red-300 disabled:hover:bg-transparent disabled:hover:text-red-400'
          : 'text-slate-400 hover:bg-border hover:text-slate-200 disabled:hover:bg-transparent disabled:hover:text-slate-400'
      }`}
    >
      {label}
    </button>
  );
}
