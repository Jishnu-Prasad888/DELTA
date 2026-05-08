import React, { useRef, useCallback } from 'react';
import { useCircuitCanvas } from '../hooks/useCircuitCanvas';
import { useStore } from '../store';
import type { GateKind } from '../model/types';
import { GRID } from '../renderer/Renderer';

export function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { rendererRef } = useCircuitCanvas(canvasRef);
  const addComponent = useStore(s => s.addComponent);
  const tool    = useStore(s => s.interaction.tool);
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
    const rect  = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const worldX = (e.clientX - rect.left - viewport.x) / viewport.scale;
    const worldY = (e.clientY - rect.top  - viewport.y) / viewport.scale;
    addComponent(kind, { x: Math.round(worldX / GRID), y: Math.round(worldY / GRID) });
  }, [addComponent, viewport, rendererRef]);

  // Suppress browser's scroll/autoscroll on middle-click
  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button === 1) e.preventDefault();
  }, []);

  const cursorClass =
    tool === 'pan'  ? 'cursor-grab active:cursor-grabbing' :
    tool === 'wire' ? 'cursor-crosshair' :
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
        onMouseDown={onMouseDown}
      />
      <ToolHint tool={tool} />
    </div>
  );
}

function ToolHint({ tool }: { tool: string }) {
  const hints: Record<string, string> = {
    select: 'Click/drag to select · Drag component to move (wires follow) · Del to delete',
    wire:   'Click pin to start · Click to route · Esc to cancel · Middle-drag to pan',
    pan:    'Drag to pan · Scroll to zoom · Middle-mouse also pans in any tool',
  };
  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-panel/90 backdrop-blur rounded-full border border-border text-xs font-mono text-slate-400 pointer-events-none select-none whitespace-nowrap">
      {hints[tool] ?? ''}
    </div>
  );
}
