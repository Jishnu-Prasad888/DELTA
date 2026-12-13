import React, { useMemo, useRef, useCallback, useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { useCircuitCanvas } from '../hooks/useCircuitCanvas';
import { useStore } from '../store';
import { getComponentDef, type GateKind } from '../model/types';
import { getIoNameIssues, isIoComponent, type IoComponent, type IoNameIssues } from '../model/graph';
import { GRID } from '../renderer/Renderer';
import { frameViewport } from '../interaction/viewport';
import { CanvasToolbar } from './CanvasToolbar';
import { CanvasMenu } from './CanvasMenu';

export function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { rendererRef } = useCircuitCanvas(canvasRef);
  const addComponent = useStore(s => s.addComponent);
  const viewEpoch    = useStore(s => s.viewEpoch);
  const rootRef      = useRef<HTMLDivElement>(null);
  const size = useCallback(() => ({
    width:  rootRef.current?.clientWidth ?? 0,
    height: rootRef.current?.clientHeight ?? 0,
  }), []);

  // Frame each circuit as it arrives.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const { graph, setViewport } = useStore.getState();
      const { width, height } = size();
      const view = width > 0 ? frameViewport(graph, width, height) : null;
      if (view) setViewport(view);
    });
    return () => cancelAnimationFrame(frame);
  }, [viewEpoch, size]);
  const tool         = useStore(s => s.interaction.tool);
  const viewport     = useStore(s => s.interaction.viewport);
  const wireActive   = useStore(s => s.interaction.wireDraw.active);
  const graph        = useStore(s => s.graph);
  const selectedIds  = useStore(s => s.selection.selectedComponentIds);
  const counts       = useStore(s => ({
    components: Object.keys(s.graph.components).length,
    wires:      Object.keys(s.graph.wires).length,
    nets:       Object.keys(s.graph.nets).length,
  }));

  const selectedIo = useMemo<IoComponent | null>(() => {
    if (selectedIds.size !== 1) return null;
    const selectedId = selectedIds.values().next().value;
    const component = selectedId ? graph.components[selectedId] : undefined;
    return isIoComponent(component) ? component : null;
  }, [graph.components, selectedIds]);

  const ioNameIssues = useMemo(() => getIoNameIssues(graph), [graph.components]);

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
    // Dragged text or links also arrive here.
    if (!kind || !getComponentDef(kind)) return;
    const renderer = rendererRef.current;
    if (!renderer) return;
    const rect   = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const worldX = (e.clientX - rect.left - viewport.x) / viewport.scale;
    const worldY = (e.clientY - rect.top  - viewport.y) / viewport.scale;
    addComponent(kind, { x: Math.round(worldX / GRID), y: Math.round(worldY / GRID) });
  }, [addComponent, viewport, rendererRef]);

  const cursorClass =
    tool === 'pan'  ? 'cursor-grab active:cursor-grabbing' :
    tool === 'wire' ? (wireActive ? 'cursor-crosshair' : 'cursor-cell') :
    'cursor-default';

  return (
    <div
      ref={rootRef}
      className={`relative w-full h-full flex-1 overflow-hidden bg-transparent ${cursorClass}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0"
      />

      {selectedIo && (
        <div className="absolute top-3 left-3 z-10">
          <IoRenameControl key={selectedIo.id} component={selectedIo} />
        </div>
      )}

      <IoNamingAlert issues={ioNameIssues} wireActive={wireActive} />

      {/* Wire drawing status bar */}
      {wireActive && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-2 bg-[var(--panel)] border border-[var(--border)] text-[var(--text)] text-xs font-mono rounded-full backdrop-blur pointer-events-none select-none flex items-center gap-2 whitespace-nowrap max-w-[calc(100vw-2rem)] overflow-hidden shadow-[var(--shadow)]">
          <span className="w-2 h-2 rounded-full bg-[var(--accent-2)] animate-pulse inline-block flex-shrink-0" />
          <span className="hidden sm:inline">Drawing wire — click pin or canvas to route · Right-click or Esc to cancel · Backspace to undo step</span>
          <span className="sm:hidden">Drawing wire · Esc to cancel</span>
        </div>
      )}

      <p className="absolute top-2 right-3 text-[11px] font-mono text-[var(--muted)] select-none pointer-events-none hidden sm:block">
        {selectedIds.size > 0 && `${selectedIds.size} selected · `}
        {counts.components} parts · {counts.wires} wires · {counts.nets} nets
      </p>

      <div className="absolute inset-x-2 bottom-2 flex flex-col items-center gap-1.5 pointer-events-none">
        {tool !== 'select' && !wireActive && (
          <p className="max-w-full truncate rounded-full bg-[var(--panel)] border border-[var(--border)] px-3 py-1 text-[11px] font-mono text-[var(--muted)] select-none">
            {tool === 'wire' ? 'Click a pin to start a wire' : 'Drag to pan, scroll to zoom'}
          </p>
        )}
        <CanvasToolbar size={size} />
      </div>
      <CanvasMenu size={size} />
    </div>
  );
}

function IoRenameControl({ component }: { component: IoComponent }) {
  const renameIoComponent = useStore(s => s.renameIoComponent);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(component.label ?? '');
  const [error, setError] = useState<string | null>(null);

  const beginEditing = () => {
    setDraft(component.label ?? '');
    setError(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setError(null);
    setEditing(false);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextError = renameIoComponent(component.id, draft);
    setError(nextError);
    if (!nextError) setEditing(false);
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={beginEditing}
        className="clay-button px-3 py-2 text-xs"
        title={`Rename ${component.kind.toLowerCase()}`}
      >
        <Pencil size={13} /> Rename {component.label ?? component.kind}
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="clay-panel w-[min(18rem,calc(100vw-2rem))] p-3">
      <label htmlFor="io-name" className="block text-[10px] font-mono uppercase tracking-widest text-[var(--muted)] mb-2">
        Rename {component.kind.toLowerCase()}
      </label>
      <input
        id="io-name"
        autoFocus
        value={draft}
        onChange={e => { setDraft(e.target.value); setError(null); }}
        aria-invalid={!!error}
        className={`w-full rounded-lg bg-[var(--panel-soft)] border px-3 py-2 text-sm font-mono text-[var(--text)] outline-none ${error ? 'border-[var(--danger)]' : 'border-[var(--border)] focus:border-[var(--accent)]'}`}
      />
      {error && <p role="alert" className="mt-2 text-[11px] font-mono text-[var(--danger)]">{error}</p>}
      <div className="flex justify-end gap-2 mt-3">
        <button type="button" onClick={cancelEditing} className="clay-button ghost px-3 py-1.5 text-xs">Cancel</button>
        <button type="submit" className="clay-button px-3 py-1.5 text-xs">Save</button>
      </div>
    </form>
  );
}

function IoNamingAlert({ issues, wireActive }: { issues: IoNameIssues; wireActive: boolean }) {
  if (issues.missingCount === 0 && issues.duplicateNames.length === 0) return null;

  return (
    <div role="alert" className={`absolute ${wireActive ? 'top-14' : 'top-3'} left-1/2 -translate-x-1/2 z-10 max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--danger)] bg-[var(--panel)] px-3 py-2 text-[11px] font-mono text-[var(--danger)] shadow-[var(--shadow)]`}>
      {issues.missingCount > 0 && (
        <div>{issues.missingCount} input/output {issues.missingCount === 1 ? 'needs' : 'need'} a name.</div>
      )}
      {issues.duplicateNames.length > 0 && (
        <div>Duplicate input/output {issues.duplicateNames.length === 1 ? 'name' : 'names'}: {issues.duplicateNames.join(', ')}.</div>
      )}
    </div>
  );
}
