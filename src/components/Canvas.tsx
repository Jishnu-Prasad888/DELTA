import React, { useRef, useCallback } from 'react';
import { Activity } from 'lucide-react';
import { useCircuitCanvas } from '../hooks/useCircuitCanvas';
import { useStore } from '../store';
import type { GateKind } from '../model/types';
import { GRID } from '../renderer/Renderer';

export function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { rendererRef } = useCircuitCanvas(canvasRef);
  const addComponent = useStore(s => s.addComponent);
  const tool         = useStore(s => s.interaction.tool);
  const viewport     = useStore(s => s.interaction.viewport);
  const wireActive   = useStore(s => s.interaction.wireDraw.active);
  const counts       = useStore(s => ({
    components: Object.keys(s.graph.components).length,
    wires:      Object.keys(s.graph.wires).length,
    nets:       Object.keys(s.graph.nets).length,
  }));

  const onDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const kind = (e.dataTransfer.getData('application/x-logisim-component') || e.dataTransfer.getData('text/plain')) as GateKind;
    if (!kind) return;
    const renderer = rendererRef.current;
    if (!renderer) return;
    const rect   = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const worldX = (e.clientX - rect.left - viewport.x) / viewport.scale;
    const worldY = (e.clientY - rect.top  - viewport.y) / viewport.scale;
    addComponent(kind, { x: Math.round(worldX / GRID), y: Math.round(worldY / GRID) });
  }, [addComponent, viewport, rendererRef]);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button === 1) e.preventDefault();
  }, []);

  const cursorClass =
    tool === 'pan'  ? 'cursor-grab active:cursor-grabbing' :
    tool === 'wire' ? (wireActive ? 'cursor-crosshair' : 'cursor-cell') :
    'cursor-default';

  return (
    <div
      className={`relative w-full h-full flex-1 overflow-hidden bg-transparent ${cursorClass}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0"
        onMouseDown={onMouseDown}
      />

      {/* Wire drawing status bar */}
      {wireActive && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-2 bg-[var(--panel)] border border-[var(--border)] text-[var(--text)] text-xs font-mono rounded-full backdrop-blur pointer-events-none select-none flex items-center gap-2 whitespace-nowrap max-w-[calc(100vw-2rem)] overflow-hidden shadow-[var(--shadow)]">
          <span className="w-2 h-2 rounded-full bg-[var(--accent-2)] animate-pulse inline-block flex-shrink-0" />
          <span className="hidden sm:inline">Drawing wire — click pin or canvas to route · Right-click or Esc to cancel · Backspace to undo step</span>
          <span className="sm:hidden">Drawing wire · Esc to cancel</span>
        </div>
      )}

      <CanvasStats counts={counts} />
      <ToolHint tool={tool} wireActive={wireActive} />
    </div>
  );
}

function ToolHint({ tool, wireActive }: { tool: string; wireActive: boolean }) {
  const hints: Record<string, { full: string; short: string }> = {
    select: {
      full:  'Click to select · Drag to move · Shift+click for multi-select · Drag canvas to box-select',
      short: 'Click=select · Drag=move',
    },
    wire: wireActive
      ? {
          full:  'Click pin/wire to finish · Click empty to add bend · Backspace to remove last bend',
          short: 'Click=route · Backspace=undo',
        }
      : {
          full:  'Click a pin to start wiring · Right-click or Esc to cancel',
          short: 'Click pin to wire',
        },
    pan: {
      full:  'Drag to pan · Scroll to zoom · Middle-mouse pans in any mode',
      short: 'Drag=pan · Scroll=zoom',
    },
  };

  const hint = hints[tool];
  if (!hint) return null;

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-4 py-2 bg-[var(--panel)]/95 backdrop-blur rounded-full border border-[var(--border)] text-[11px] font-mono text-[var(--muted)] pointer-events-none select-none whitespace-nowrap max-w-[calc(100vw-2rem)] overflow-hidden text-ellipsis shadow-[var(--shadow)]">
      <span className="hidden sm:inline">{hint.full}</span>
      <span className="sm:hidden">{hint.short}</span>
    </div>
  );
}

function CanvasStats({ counts }: { counts: { components: number; wires: number; nets: number } }) {
  const items = [
    { label: 'Components', value: counts.components },
    { label: 'Wires',      value: counts.wires },
    { label: 'Nets',       value: counts.nets },
  ];

  return (
    <div className="absolute bottom-3 right-3 flex flex-wrap gap-2 justify-end pointer-events-none max-w-[calc(100%-1.5rem)]">
      {items.map(item => (
        <div
          key={item.label}
          className="clay-chip text-[11px] font-semibold text-[var(--muted)] bg-[var(--panel)]/95 backdrop-blur border border-[var(--border)] pointer-events-auto"
        >
          <Activity size={13} /> {item.value} {item.label.toLowerCase()}
        </div>
      ))}
    </div>
  );
}
