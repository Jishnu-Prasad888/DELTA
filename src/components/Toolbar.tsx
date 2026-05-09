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
  const tool       = useStore(s => s.interaction.tool);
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

  const toolColor =
    tool === 'wire'   ? 'text-green-400' :
    tool === 'pan'    ? 'text-yellow-400' :
    'text-blue-400';

  const toolLabel =
    tool === 'wire'   ? '⌇ Wire' :
    tool === 'pan'    ? '✥ Pan' :
    '↖ Select';

  return (
    <header className="flex items-center h-10 px-3 bg-[#0d1117] border-b border-[#1e2a3a] flex-shrink-0 gap-2">
      {/* Logo */}
      <span className="font-mono text-sm font-bold text-blue-400 tracking-tight mr-1 select-none">
        ◈ DELTA
      </span>

      {/* Divider */}
      <div className="w-px h-5 bg-[#1e2a3a]" />

      {/* File actions */}
      <div className="flex gap-0.5">
        <ToolbarBtn onClick={handleLoadExample} label="Example" title="Load example circuit" />
        <ToolbarBtn onClick={handleImport}      label="Import"  title="Import circuit JSON" />
        <ToolbarBtn onClick={handleExport}      label="Export"  title="Export circuit JSON" />
        <ToolbarBtn onClick={resetGraph}        label="Clear"   title="Clear canvas" danger />
      </div>

      <div className="w-px h-5 bg-[#1e2a3a]" />

      {/* Edit actions */}
      <div className="flex gap-0.5">
        <ToolbarBtn onClick={undo}           label="↩ Undo"    title="Undo (Ctrl+Z)"  disabled={!canUndo} />
        <ToolbarBtn onClick={redo}           label="↪ Redo"    title="Redo (Ctrl+Y)"  disabled={!canRedo} />
        <ToolbarBtn onClick={removeSelected} label="⌫ Delete" title="Delete selected (Del)" danger disabled={!hasSelection} />
      </div>

      <div className="w-px h-5 bg-[#1e2a3a]" />

      {/* Wire colour */}
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-mono text-slate-600 select-none">Wire</span>
        <span
          className="w-3 h-3 rounded-full border border-white/20 flex-shrink-0 shadow-sm"
          style={{ background: wireColor }}
        />
        {WIRE_COLORS.map(({ hex, label }) => {
          const active = wireColor === hex;
          return (
            <button
              key={hex}
              title={label}
              onClick={() => setWireColor(hex)}
              style={{ background: hex }}
              className={`w-3.5 h-3.5 rounded-full transition-all duration-150 border-2 flex-shrink-0 ${
                active
                  ? 'border-white scale-125 shadow-md'
                  : 'border-transparent opacity-50 hover:opacity-100 hover:scale-110'
              }`}
            />
          );
        })}
      </div>

      {/* Active tool indicator */}
      <div className="ml-2 hidden sm:flex items-center gap-1.5 bg-[#0a0d12] border border-[#1e2a3a] rounded px-2 py-1">
        <span className={`text-[10px] font-mono font-semibold ${toolColor}`}>{toolLabel}</span>
      </div>

      {/* Selection status */}
      {hasSelection && (
        <div className="flex items-center gap-1 bg-amber-900/20 border border-amber-500/30 rounded px-2 py-1">
          <span className="text-[10px] font-mono text-amber-400">
            {selComps.size > 0 ? `${selComps.size} comp` : ''}
            {selComps.size > 0 && selWires.size > 0 ? ' + ' : ''}
            {selWires.size > 0 ? `${selWires.size} wire` : ''}
            {' selected'}
          </span>
        </div>
      )}

      {/* Stats */}
      <div className="ml-auto flex gap-3 text-[10px] font-mono text-slate-600 select-none">
        <span title="Components"><span className="text-slate-400">{compCount}</span> comp</span>
        <span title="Wires"><span className="text-slate-400">{wireCount}</span> wires</span>
        <span title="Nets"><span className="text-slate-400">{netCount}</span> nets</span>
      </div>
    </header>
  );
}

function ToolbarBtn({
  onClick, label, danger, disabled, title,
}: {
  onClick: () => void;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`px-2 py-1 rounded text-[10px] font-mono transition-colors disabled:opacity-25 disabled:cursor-not-allowed ${
        danger
          ? 'text-red-500 hover:bg-red-900/30 hover:text-red-300 disabled:hover:bg-transparent'
          : 'text-slate-500 hover:bg-[#1e2a3a] hover:text-slate-200 disabled:hover:bg-transparent'
      }`}
    >
      {label}
    </button>
  );
}
