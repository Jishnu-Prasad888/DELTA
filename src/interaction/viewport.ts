// Framing the circuit in the canvas.

import { getComponentDef, type CircuitGraph } from '../model/types';
import { layoutWires } from '../wire/layout';
import { GRID } from '../renderer/Renderer';

export interface Viewport { x: number; y: number; scale: number }

const PAD = 48;
/** Room for the canvas toolbar along the bottom edge. */
const TOOLBAR = 56;

/** The view that shows the whole circuit, or null if there is nothing on it. */
export function fitViewport(graph: CircuitGraph, width: number, height: number): Viewport | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const component of Object.values(graph.components)) {
    const def = getComponentDef(component.kind);
    xs.push(component.position.x, component.position.x + (def?.width ?? 4));
    ys.push(component.position.y, component.position.y + (def?.height ?? 3));
  }
  if (xs.length === 0) return null;
  for (const points of layoutWires(graph).values()) {
    for (const p of points) { xs.push(p.x); ys.push(p.y); }
  }

  const left = Math.min(...xs) * GRID;
  const top = Math.min(...ys) * GRID;
  const w = Math.max(...xs) * GRID - left;
  const h = Math.max(...ys) * GRID - top;
  const scale = Math.max(0.35, Math.min(1.5, (width - PAD * 2) / w, (height - PAD * 2 - TOOLBAR) / h));
  return {
    scale,
    x: (width - w * scale) / 2 - left * scale,
    y: (height - TOOLBAR - h * scale) / 2 - top * scale,
  };
}

/** Zooms by `factor`, keeping the point (cx, cy) of the canvas where it is. */
export function zoomAt(view: Viewport, factor: number, cx: number, cy: number): Viewport {
  const scale = Math.max(0.1, Math.min(8, view.scale * factor));
  const k = scale / view.scale;
  return { scale, x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k };
}
