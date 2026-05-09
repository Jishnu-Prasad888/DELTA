import React, { useRef, useCallback } from 'react';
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

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const kind = e.dataTransfer.getData('component-kind') as GateKind;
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
      className={`relative flex-1 overflow-hidden bg-[#0d0f14] ${cursorClass}`}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{ display: 'block' }}
        onMouseDown={onMouseDown}
      />

      {/* Wire drawing status bar */}
      {wireActive && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-green-900/80 border border-green-500/40 text-green-300 text-xs font-mono rounded-full backdrop-blur pointer-events-none select-none flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse inline-block" />
          Drawing wire — click pin or canvas to route · Right-click or Esc to cancel · Backspace to undo step
        </div>
      )}

      <ToolHint tool={tool} wireActive={wireActive} />
    </div>
  );
}

function ToolHint({ tool, wireActive }: { tool: string; wireActive: boolean }) {
  const hints: Record<string, string> = {
    select: 'Click to select · Drag to move · Shift+click for multi-select · Drag canvas to box-select',
    wire:   wireActive
      ? 'Click pin/wire to finish · Click empty to add bend · Backspace to remove last bend'
      : 'Click a pin to start wiring · Right-click or Esc to cancel',
    pan:    'Drag to pan · Scroll to zoom · Middle-mouse pans in any mode',
  };
  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 bg-[#0d1117]/90 backdrop-blur rounded-full border border-[#1e2a3a] text-[10px] font-mono text-slate-500 pointer-events-none select-none whitespace-nowrap">
      {hints[tool] ?? ''}
    </div>
  );
}
