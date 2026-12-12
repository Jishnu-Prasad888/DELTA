import { useEffect, useRef } from 'react';
import { CircuitRenderer } from '../renderer/Renderer';
import { ToolManager } from '../interaction/tools';
import { wheelView } from '../interaction/wheel';
import { installCanvasKeyboard } from '../interaction/keyboard';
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

    const toolMgr = new ToolManager(renderer, () => useStore.getState(), canvas);
    canvas.style.touchAction = 'none'; // the gestures are handled here, not by scrolling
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
        toolMgr.cancel();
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
    // Not cancelled here: the page-wide guards need the mouse events that follow.
    const onDown  = (e: PointerEvent) => {
      if (toolMgr.onPointerDown(e)) canvas.setPointerCapture(e.pointerId);
    };
    const clearHover = () => {
      const store = useStore.getState();
      store.setHover(null, null);
      store.setHoveredPin(null);
    };

    const onMove  = (e: PointerEvent) => toolMgr.onPointerMove(e);
    const onUp    = (e: PointerEvent) => toolMgr.onPointerUp(e);
    // Leaving the canvas keeps a half-drawn wire, so the toolbar can be used.
    const onLeave = clearHover;
    // The press was taken away (context menu, touch scroll, window switch).
    const onCancel = () => {
      toolMgr.cancel();
      clearHover();
    };
    // Trackpads and wheel mice often tick while the wheel is being clicked.
    const onWheel       = (e: WheelEvent)    => {
      e.preventDefault();
      if (e.buttons & 4 || toolMgr.middleHeld) return;
      const { interaction, setViewport } = useStore.getState();
      setViewport(wheelView(interaction.viewport, e));
    };
    const removeKeyboard = installCanvasKeyboard(toolMgr, canvas);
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
    canvas.addEventListener('lostpointercapture', onCancel);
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
      canvas.removeEventListener('lostpointercapture', onCancel);
      removeKeyboard();
      window.removeEventListener('blur',          onCancel);
      ro.disconnect();
      if (resizeRaf.current) cancelAnimationFrame(resizeRaf.current);
      renderer.destroy();
      rendererRef.current = null;
    };
  }, []);

  return { rendererRef, toolMgrRef };
}
