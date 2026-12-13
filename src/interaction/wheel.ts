// What a wheel or trackpad event does to the view.

export interface Viewport { x: number; y: number; scale: number }

export interface WheelInput {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  offsetX: number;
  offsetY: number;
}

/** Zooms by `factor`, keeping the point (cx, cy) of the canvas where it is. */
export function zoomAt(view: Viewport, factor: number, cx: number, cy: number): Viewport {
  const scale = Math.max(0.1, Math.min(8, view.scale * factor));
  const k = scale / view.scale;
  return { scale, x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k };
}

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

/**
 * The wheel zooms at the pointer, in proportion to how far it moved. A sideways
 * swipe or Shift+wheel pans. Ctrl+wheel is also what a trackpad pinch sends.
 */
export function wheelView(view: Viewport, e: WheelInput): Viewport {
  // deltaMode 1 counts lines, 2 counts pages.
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  const dx = e.deltaX * unit;
  const dy = e.deltaY * unit;

  if (!e.ctrlKey && (e.shiftKey || Math.abs(dx) > Math.abs(dy))) {
    return { ...view, x: view.x - (dx || dy) };
  }
  if (dy === 0) return view;
  const factor = Math.exp(e.ctrlKey ? -clamp(dy, 25) * 0.01 : -clamp(dy, 120) * 0.0015);
  return zoomAt(view, factor, e.offsetX, e.offsetY);
}
