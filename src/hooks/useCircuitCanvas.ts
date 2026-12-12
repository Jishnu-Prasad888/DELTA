import { useEffect, useRef } from 'react';
import { CircuitRenderer } from '../renderer/Renderer';
import { ToolManager, handleWheel } from '../interaction/tools';
import { useStore } from '../store';
import { frameViewport, isFramed } from '../interaction/viewport';
// ↓ Only change: point at the WASM-backed store.
import { useSimStore } from '../store/simStore';

export function useCircuitCanvas(canvasRef: React.RefObject<HTMLCanvasElement>) {
  const rendererRef = useRef<CircuitRenderer | null>(null);
  const toolMgrRef  = useRef<ToolManager | null>(null);
  const resizeRaf   = useRef<number | null>(null);
  const lastSize    = useRef<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new CircuitRenderer(canvas, useStore.getState().theme);
    rendererRef.current = renderer;
    renderer.resize();
    renderer.markAllDirty();

    const toolMgr = new ToolManager(renderer, () => useStore.getState());
    toolMgrRef.current = toolMgr;

    // ── Subscribe to store → push to renderer ────────────────────────────────
    const unsub = useStore.subscribe((state, prev) => {
      if (state.graph !== prev.graph) {
        renderer.update(state.graph);
      }

      if (
        state.selection.selectedComponentIds !== prev.selection.selectedComponentIds ||
        state.selection.selectedWireIds      !== prev.selection.selectedWireIds
      ) {
        renderer.setSelection(state.selection.selectedComponentIds, state.selection.selectedWireIds);
      }

      if (
        state.selection.hoveredComponentId !== prev.selection.hoveredComponentId ||
        state.selection.hoveredWireId      !== prev.selection.hoveredWireId
      ) {
        renderer.setHover(state.selection.hoveredComponentId, state.selection.hoveredWireId);
      }

      if (state.selection.hoveredPinId !== prev.selection.hoveredPinId) {
        renderer.setHoveredPin(state.selection.hoveredPinId);
      }

      if (state.interaction.viewport !== prev.interaction.viewport) {
        const { x, y, scale } = state.interaction.viewport;
        renderer.setViewport(x, y, scale);
      }

      const wd     = state.interaction.wireDraw;
      const prevWd = prev.interaction.wireDraw;
      if (wd !== prevWd) {
        renderer.setWireDraw(wd.active, wd.active ? wd.waypoints : [], wd.cursor);
      }

      if (state.interaction.selectionBox !== prev.interaction.selectionBox) {
        renderer.setSelectionBox(state.interaction.selectionBox);
      }

      if (state.interaction.tool !== prev.interaction.tool) {
        toolMgr.setTool(state.interaction.tool);
      }

      if (state.wireColor !== prev.wireColor) {
        renderer.setWireColor(state.wireColor);
      }

      if (state.theme !== prev.theme) {
        renderer.setTheme(state.theme);
      }
    });

    const unsubSim = useSimStore.subscribe((state, prev) => {
      if (state.netValues !== prev.netValues) {
        renderer.setNetValues(state.netValues);
      }
      if (state.inputOverrides !== prev.inputOverrides) {
        renderer.setInputOverrides(state.inputOverrides);
      }
    });

    // Initial render
    renderer.update(useStore.getState().graph);
    renderer.setNetValues(useSimStore.getState().netValues);
    renderer.setInputOverrides(useSimStore.getState().inputOverrides);
    const vp = useStore.getState().interaction.viewport;
    renderer.setViewport(vp.x, vp.y, vp.scale);

    // ── Pointer events ───────────────────────────────────────────────────────
    const onDown  = (e: PointerEvent) => {
      if (e.button === 1) e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      toolMgr.onPointerDown(e);
    };
    const clearHover = () => {
      const store = useStore.getState();
      store.setHover(null, null);
      store.setHoveredPin(null);
    };

    const onMove  = (e: PointerEvent) => toolMgr.onPointerMove(e);
    const onUp    = (e: PointerEvent) => {
      canvas.releasePointerCapture(e.pointerId);
      toolMgr.onPointerUp(e);
    };
    const onLeave = () => {
      clearHover();
      useStore.getState().cancelWire();
    };
    const onCancel = () => {
      clearHover();
      useStore.getState().cancelWire();
    };
    const onWheel       = (e: WheelEvent)    => handleWheel(e, useStore.getState());
    const onKey         = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return; // e.g. Backspace in the tutor box must not delete parts
      toolMgr.onKeyDown(e);
      handleGlobalKeys(e);
    };
    const onAuxClick    = (e: MouseEvent)    => { if (e.button === 1) e.preventDefault(); };
    const onContextMenu = (e: MouseEvent)    => e.preventDefault();

    canvas.addEventListener('pointerdown',   onDown);
    canvas.addEventListener('pointermove',   onMove);
    canvas.addEventListener('pointerup',     onUp);
    canvas.addEventListener('wheel',         onWheel,      { passive: false });
    canvas.addEventListener('auxclick',      onAuxClick);
    canvas.addEventListener('contextmenu',   onContextMenu);
    canvas.addEventListener('pointerleave',  onLeave);
    canvas.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown',       onKey);
    window.addEventListener('blur',          onCancel);

    const queueResize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      // Skip zero-size events (can fire mid-layout) to avoid clearing canvas
      if (w === 0 || h === 0) return;
      if (w === lastSize.current.w && h === lastSize.current.h) return;
      const last = lastSize.current;
      lastSize.current = { w, h };
      // Opening a panel refits an untouched view; one the person has panned or
      // zoomed just keeps its middle where it was.
      if (last.w > 0) {
        const { graph, interaction, setViewport } = useStore.getState();
        const view = interaction.viewport;
        const refit = isFramed(view) ? frameViewport(graph, w, h) : null;
        setViewport(refit ?? { x: view.x + (w - last.w) / 2, y: view.y + (h - last.h) / 2 });
      }
      if (resizeRaf.current) cancelAnimationFrame(resizeRaf.current);
      resizeRaf.current = requestAnimationFrame(() => {
        renderer.resize(w, h);
        resizeRaf.current = null;
      });
    };

    const ro = new ResizeObserver(() => queueResize());
    ro.observe(canvas.parentElement!);

    // Prime size once in case observer fires late
    queueResize();

    return () => {
      unsub();
      unsubSim();
      canvas.removeEventListener('pointerdown',   onDown);
      canvas.removeEventListener('pointermove',   onMove);
      canvas.removeEventListener('pointerup',     onUp);
      canvas.removeEventListener('wheel',         onWheel);
      canvas.removeEventListener('auxclick',      onAuxClick);
      canvas.removeEventListener('contextmenu',   onContextMenu);
      canvas.removeEventListener('pointerleave',  onLeave);
      canvas.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown',       onKey);
      window.removeEventListener('blur',          onCancel);
      ro.disconnect();
      if (resizeRaf.current) cancelAnimationFrame(resizeRaf.current);
      renderer.destroy();
      rendererRef.current = null;
    };
  }, []);

  return { rendererRef, toolMgrRef };
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    !!el?.isContentEditable ||
    !!el?.closest?.('.monaco-editor')
  );
}

function handleGlobalKeys(e: KeyboardEvent): void {
  const store = useStore.getState();

  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z') {
    e.preventDefault(); store.undo(); return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
    e.preventDefault(); store.redo(); return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'd' || e.key === 'D')) {
    e.preventDefault(); store.duplicateSelected(); return;
  }

  switch (e.key) {
    case 'v': case 'V': store.setTool('select'); break;
    case 'w': case 'W': store.setTool('wire');   break;
    case 'h': case 'H': store.setTool('pan');    break;
    case 'Delete': case 'Backspace': if (store.interaction.tool !== 'select') store.removeSelected(); break;
    case 'Escape':
      store.cancelWire();
      store.clearSelection();
      break;
  }
}
