import React, { useRef, useCallback } from 'react';
import { useCircuitCanvas } from '../hooks/useCircuitCanvas';
import { useStore } from '../store';
import type { GateKind } from '../model/types';
import { GRID } from '../renderer/Renderer';

export function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { rendererRef } = useCircuitCanvas(canvasRef);
  const addComponent = useStore(s => s.addComponent);
  const { tool } = useStore(s => ({ tool: s.interaction.tool }));
  const viewport = useStore(s => s.interaction.viewport);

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
    const gx = Math.round(worldX / GRID);
    const gy = Math.round(worldY / GRID);

    addComponent(kind, { x: gx, y: gy });
  }, [addComponent, viewport, rendererRef]);

  const cursorClass =
    tool === 'pan'    ? 'cursor-grab active:cursor-grabbing' :
    tool === 'wire'   ? 'cursor-crosshair' :
    'cursor-default';

  return (
    <div
      className={`relative flex-1 overflow-hidden bg-surface ${cursorClass}`}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{ display: 'block' }}
      />
      <ToolHint tool={tool} />
    </div>
  );
}

function ToolHint({ tool }: { tool: string }) {
  const hints: Record<string, string> = {
    select: 'Click to select · Drag to move · Shift+click multi-select · Del to delete',
    wire:   'Click to start wire · Click pin/grid to place · Esc to cancel',
    pan:    'Drag to pan · Scroll to zoom',
  };
  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-panel/90 backdrop-blur rounded-full border border-border text-xs font-mono text-slate-400 pointer-events-none select-none">
      {hints[tool] ?? ''}
    </div>
  );
}
