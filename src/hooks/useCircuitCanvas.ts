import { useEffect, useRef, useCallback } from 'react';
import { CircuitRenderer } from '../renderer/Renderer';
import { ToolManager, handleWheel } from '../interaction/tools';
import { useStore } from '../store';

export function useCircuitCanvas(canvasRef: React.RefObject<HTMLCanvasElement>) {
  const rendererRef   = useRef<CircuitRenderer | null>(null);
  const toolMgrRef    = useRef<ToolManager | null>(null);


  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new CircuitRenderer(canvas);
    rendererRef.current = renderer;

    const toolMgr = new ToolManager(renderer, () => useStore.getState());
    toolMgrRef.current = toolMgr;

    // Subscribe to store changes and push updates to renderer
    let prev = useStore.getState();
    const unsub = useStore.subscribe((state) => {
      if (state.graph !== prev.graph) {
        renderer.update(state.graph);
      }

      const selChanged =
        state.selection.selectedComponentIds !== prev.selection.selectedComponentIds ||
        state.selection.selectedWireIds      !== prev.selection.selectedWireIds;

      if (selChanged) {
        renderer.setSelection(
          state.selection.selectedComponentIds,
          state.selection.selectedWireIds,
        );
      }

      if (
        state.selection.hoveredComponentId !== prev.selection.hoveredComponentId ||
        state.selection.hoveredWireId      !== prev.selection.hoveredWireId
      ) {
        renderer.setHover(
          state.selection.hoveredComponentId,
          state.selection.hoveredWireId,
        );
      }

      if (state.interaction.viewport !== prev.interaction.viewport) {
        const { x, y, scale } = state.interaction.viewport;
        renderer.setViewport(x, y, scale);
      }

      const wd = state.interaction.wireDraw;
      const prevWd = prev.interaction.wireDraw;
      if (wd !== prevWd) {
        renderer.setWireDraw(wd.active, wd.segments, wd.cursor);
      }

      if (state.interaction.selectionBox !== prev.interaction.selectionBox) {
        renderer.setSelectionBox(state.interaction.selectionBox);
      }

      if (state.interaction.tool !== prev.interaction.tool) {
        toolMgr.setTool(state.interaction.tool);
      }

      prev = state;
    });

    // Initial render
    renderer.update(useStore.getState().graph);

    // Pointer events
    const onDown  = (e: PointerEvent) => { canvas.setPointerCapture(e.pointerId); toolMgr.onPointerDown(e); };
    const onMove  = (e: PointerEvent) => toolMgr.onPointerMove(e);
    const onUp    = (e: PointerEvent) => { canvas.releasePointerCapture(e.pointerId); toolMgr.onPointerUp(e); };
    const onWheel = (e: WheelEvent)   => handleWheel(e, useStore.getState());
    const onKey   = (e: KeyboardEvent) => {
      toolMgr.onKeyDown(e);
      handleGlobalKeys(e);
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup',   onUp);
    canvas.addEventListener('wheel',       onWheel, { passive: false });
    window.addEventListener('keydown',     onKey);

    // Resize observer
    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(canvas.parentElement!);

    return () => {
      unsub();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup',   onUp);
      canvas.removeEventListener('wheel',       onWheel);
      window.removeEventListener('keydown',     onKey);
      ro.disconnect();
      renderer.destroy();
      rendererRef.current = null;
    };
  }, []);

  return { rendererRef, toolMgrRef };
}

function handleGlobalKeys(e: KeyboardEvent): void {
  const store = useStore.getState();

  // Tool shortcuts
  if (e.target instanceof HTMLInputElement) return;
  switch (e.key) {
    case 'v': case 'V': store.setTool('select'); break;
    case 'w': case 'W': store.setTool('wire');   break;
    case 'h': case 'H': store.setTool('pan');    break;
    case 'Escape':       store.cancelWire(); store.clearSelection(); break;
  }
}
