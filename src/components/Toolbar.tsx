import React, { useCallback } from 'react';
import { useStore } from '../store';
import { serializeGraph, deserializeGraph } from '../model/serialization';
import { EXAMPLE_CIRCUIT } from '../model/example';

export function Toolbar() {
  const { resetGraph, loadGraph } = useStore(s => ({
    resetGraph: s.resetGraph,
    loadGraph:  s.loadGraph,
  }));
  const graph = useStore(s => s.graph);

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
  onClick, label, danger,
}: { onClick: () => void; label: string; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`px-2.5 py-1 rounded text-xs font-mono transition-colors ${
        danger
          ? 'text-red-400 hover:bg-red-900/30 hover:text-red-300'
          : 'text-slate-400 hover:bg-border hover:text-slate-200'
      }`}
    >
      {label}
    </button>
  );
}
