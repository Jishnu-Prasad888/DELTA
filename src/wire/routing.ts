import type { Vec2, Wire, CircuitGraph, WireId } from '../model/types';
import { mkWireId } from '../model/types';

/**
 * Snap a world coordinate to the nearest grid point.
 */
export function snapToGrid(pos: Vec2, gridSize: number): Vec2 {
  return {
    x: Math.round(pos.x / gridSize) * gridSize,
    y: Math.round(pos.y / gridSize) * gridSize,
  };
}

/**
 * Snap grid-unit coords (already integers).
 */
export const snapGrid = (v: Vec2): Vec2 => ({ x: Math.round(v.x), y: Math.round(v.y) });

/**
 * Orthogonal routing: given a start and end in grid coords,
 * return an array of waypoints for an L-shaped or straight path.
 */
export function orthoRoute(from: Vec2, to: Vec2): Vec2[] {
  if (from.x === to.x || from.y === to.y) {
    // Straight line
    return [from, to];
  }
  // L-shape: go horizontal first
  const mid: Vec2 = { x: to.x, y: from.y };
  return [from, mid, to];
}

/**
 * Convert an array of waypoints into orthogonal wire segments.
 * Each consecutive pair must share x or y (this is guaranteed by orthoRoute).
 */
export function waypointsToSegments(waypoints: Vec2[]): Array<{ from: Vec2; to: Vec2 }> {
  const segs: Array<{ from: Vec2; to: Vec2 }> = [];
  for (let i = 0; i + 1 < waypoints.length; i++) {
    segs.push({ from: waypoints[i], to: waypoints[i + 1] });
  }
  return segs;
}

/**
 * Given a point on a wire, return the parametric t ∈ [0,1] and snapped point.
 * Used for wire splitting.
 */
export function projectOntoWire(wire: Wire, point: Vec2): { t: number; snapped: Vec2 } {
  const dx = wire.to.x - wire.from.x;
  const dy = wire.to.y - wire.from.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return { t: 0, snapped: wire.from };
  const t = Math.max(0, Math.min(1, ((point.x - wire.from.x) * dx + (point.y - wire.from.y) * dy) / lenSq));
  return {
    t,
    snapped: {
      x: Math.round(wire.from.x + t * dx),
      y: Math.round(wire.from.y + t * dy),
    },
  };
}

/**
 * Detect if a new wire would cross an existing wire, returning junction candidates.
 */
export function detectJunctions(
  graph: CircuitGraph,
  from: Vec2,
  to: Vec2,
  excludeWireId?: WireId,
): Vec2[] {
  const junctions: Vec2[] = [];

  for (const wid in graph.wires) {
    if (wid === excludeWireId) continue;
    const w = graph.wires[wid as WireId];
    const intersection = segmentIntersection(from, to, w.from, w.to);
    if (intersection && isGridAligned(intersection)) {
      junctions.push(intersection);
    }
  }

  return junctions;
}

function segmentIntersection(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): Vec2 | null {
  // Orthogonal segments only
  const aHoriz = a1.y === a2.y;
  const bHoriz = b1.y === b2.y;

  if (aHoriz === bHoriz) return null; // Parallel

  const horiz = aHoriz ? { seg: { from: a1, to: a2 }, axis: a1.y }
                       : { seg: { from: b1, to: b2 }, axis: b1.y };
  const vert  = aHoriz ? { seg: { from: b1, to: b2 }, axis: b1.x }
                       : { seg: { from: a1, to: a2 }, axis: a1.x };

  const hMinX = Math.min(horiz.seg.from.x, horiz.seg.to.x);
  const hMaxX = Math.max(horiz.seg.from.x, horiz.seg.to.x);
  const vMinY = Math.min(vert.seg.from.y, vert.seg.to.y);
  const vMaxY = Math.max(vert.seg.from.y, vert.seg.to.y);

  if (vert.axis >= hMinX && vert.axis <= hMaxX &&
      horiz.axis >= vMinY && horiz.axis <= vMaxY) {
    return { x: vert.axis, y: horiz.axis };
  }
  return null;
}

function isGridAligned(v: Vec2): boolean {
  return Number.isInteger(v.x) && Number.isInteger(v.y);
}

/**
 * Check if two wires are collinear and touching (for merge candidates).
 */
export function areWiresMergeable(wA: Wire, wB: Wire): boolean {
  // Both horizontal
  if (wA.from.y === wA.to.y && wB.from.y === wB.to.y && wA.from.y === wB.from.y) {
    const aMin = Math.min(wA.from.x, wA.to.x);
    const aMax = Math.max(wA.from.x, wA.to.x);
    const bMin = Math.min(wB.from.x, wB.to.x);
    const bMax = Math.max(wB.from.x, wB.to.x);
    return aMax === bMin || bMax === aMin; // touching
  }
  // Both vertical
  if (wA.from.x === wA.to.x && wB.from.x === wB.to.x && wA.from.x === wB.from.x) {
    const aMin = Math.min(wA.from.y, wA.to.y);
    const aMax = Math.max(wA.from.y, wA.to.y);
    const bMin = Math.min(wB.from.y, wB.to.y);
    const bMax = Math.max(wB.from.y, wB.to.y);
    return aMax === bMin || bMax === aMin;
  }
  return false;
}
