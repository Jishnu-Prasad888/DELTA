// The controls that act on the canvas: drawing tool, wire colour and zoom.

import React from 'react';
import { Cable, Hand, Maximize, Minus, MousePointer2, Plus } from 'lucide-react';
import { useStore, WIRE_COLORS } from '../store';
import { frameViewport, zoomAt } from '../interaction/viewport';
import { Menu } from './app/Menu';

const TOOLS = [
  { id: 'select', label: 'Select', key: 'V', icon: <MousePointer2 size={16} /> },
  { id: 'wire', label: 'Wire', key: 'W', icon: <Cable size={16} /> },
  { id: 'pan', label: 'Pan', key: 'H', icon: <Hand size={16} /> },
] as const;

export function CanvasToolbar({ size }: { size: () => { width: number; height: number } }) {
  const tool = useStore((s) => s.interaction.tool);
  const scale = useStore((s) => s.interaction.viewport.scale);
  const wireColor = useStore((s) => s.wireColor);

  const zoom = (factor: number) => {
    const { interaction, setViewport } = useStore.getState();
    const { width, height } = size();
    setViewport(zoomAt(interaction.viewport, factor, width / 2, height / 2));
  };
  const fit = () => {
    const { graph, setViewport } = useStore.getState();
    const { width, height } = size();
    setViewport(frameViewport(graph, width, height) ?? { x: 80, y: 80, scale: 1 });
  };

  return (
    <div role="toolbar" aria-label="Canvas" className="clay-panel pointer-events-auto flex items-center gap-1 p-1">
      {TOOLS.map((t) => (
        <button key={t.id} className={`btn btn-icon ${tool === t.id ? 'btn-active' : ''}`} title={`${t.label} (${t.key})`} aria-label={t.label} aria-pressed={tool === t.id} onClick={() => useStore.getState().setTool(t.id)}>
          {t.icon}
        </button>
      ))}
      <span className="bar-divider" />
      <Menu up title="Wire colour" className="btn btn-icon" width={196} label={<span className="w-4 h-4 rounded-full border border-[var(--border)]" style={{ background: wireColor }} />}>
        {(close) => (
          <div className="grid grid-cols-4 gap-2 p-2">
            {WIRE_COLORS.map(({ hex, label }) => (
              <button key={hex} title={label} aria-label={`${label} wires`} aria-pressed={wireColor === hex} onClick={() => { useStore.getState().setWireColor(hex); close(); }}
                className={`w-8 h-8 rounded-full border border-[var(--border)] ${wireColor === hex ? 'ring-2 ring-offset-2 ring-offset-[var(--panel)] ring-[var(--accent)]' : ''}`} style={{ background: hex }} />
            ))}
          </div>
        )}
      </Menu>
      <span className="bar-divider" />
      <button className="btn btn-icon" title="Zoom out" aria-label="Zoom out" onClick={() => zoom(1 / 1.2)}><Minus size={16} /></button>
      <span className="w-11 text-center text-[11px] font-mono tabular-nums text-[var(--muted)] select-none">{Math.round(scale * 100)}%</span>
      <button className="btn btn-icon" title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.2)}><Plus size={16} /></button>
      <button className="btn btn-icon" title="Fit circuit to view" aria-label="Fit circuit to view" onClick={fit}><Maximize size={15} /></button>
    </div>
  );
}
