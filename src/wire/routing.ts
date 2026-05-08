import type { Vec2, Wire, CircuitGraph, WireId } from '../model/types';

/**
 * Generate the sequence of grid-unit waypoints for an orthogonal wire.
 *
 * Strategy (same as real schematic tools):
 *   1. If start and end share X → single vertical segment.
 *   2. If start and end share Y → single horizontal segment.
 *   3. Otherwise an L-shape:   H then V  (horizontal first).
 *      We prefer the knee closest to the midpoint for visual balance.
 *
 * All coordinates are in grid units (integers).
 */
export function orthoWaypoints(from: Vec2, to: Vec2): Vec2[] {
  const fx = Math.round(from.x), fy = Math.round(from.y);
  const tx = Math.round(to.x),   ty = Math.round(to.y);

  if (fx === tx && fy === ty) return [{ x: fx, y: fy }];
  if (fx === tx) return [{ x: fx, y: fy }, { x: tx, y: ty }];
  if (fy === ty) return [{ x: fx, y: fy }, { x: tx, y: ty }];

  // L-shape: horizontal first → bend → vertical
  const knee: Vec2 = { x: tx, y: fy };
  return [{ x: fx, y: fy }, knee, { x: tx, y: ty }];
}

/**
 * Given an array of waypoints (minimum 2), return pixel-space line segments.
 * Each segment guaranteed orthogonal.
 */
export function waypointsToSegments(waypoints: Vec2[]): Array<{ from: Vec2; to: Vec2 }> {
  const segs: Array<{ from: Vec2; to: Vec2 }> = [];
  for (let i = 0; i + 1 < waypoints.length; i++) {
    segs.push({ from: waypoints[i], to: waypoints[i + 1] });
  }
  return segs;
}

/**
 * Snap a continuous Vec2 to the nearest integer grid unit.
 */
export const snapGrid = (v: Vec2): Vec2 => ({ x: Math.round(v.x), y: Math.round(v.y) });

/**
 * Point-to-segment distance (for hit testing, in world pixels).
 */
export function pointToSegmentDist(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
): number {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Project a point onto a wire segment, returning the snapped grid position.
 */
export function projectOntoWire(wire: { from: Vec2; to: Vec2 }, point: Vec2): Vec2 {
  const dx = wire.to.x - wire.from.x;
  const dy = wire.to.y - wire.from.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return wire.from;
  const t = Math.max(0, Math.min(1, ((point.x - wire.from.x) * dx + (point.y - wire.from.y) * dy) / lenSq));
  return { x: Math.round(wire.from.x + t * dx), y: Math.round(wire.from.y + t * dy) };
}

/**
 * Check if two axis-aligned segments are collinear and touching.
 */
export function areWiresMergeable(wA: Wire, wB: Wire, resolvedA: { from: Vec2; to: Vec2 }, resolvedB: { from: Vec2; to: Vec2 }): boolean {
  const aHoriz = resolvedA.from.y === resolvedA.to.y;
  const bHoriz = resolvedB.from.y === resolvedB.to.y;
  if (aHoriz !== bHoriz) return false;

  if (aHoriz) {
    if (resolvedA.from.y !== resolvedB.from.y) return false;
    const aMin = Math.min(resolvedA.from.x, resolvedA.to.x);
    const aMax = Math.max(resolvedA.from.x, resolvedA.to.x);
    const bMin = Math.min(resolvedB.from.x, resolvedB.to.x);
    const bMax = Math.max(resolvedB.from.x, resolvedB.to.x);
    return aMax === bMin || bMax === aMin;
  } else {
    if (resolvedA.from.x !== resolvedB.from.x) return false;
    const aMin = Math.min(resolvedA.from.y, resolvedA.to.y);
    const aMax = Math.max(resolvedA.from.y, resolvedA.to.y);
    const bMin = Math.min(resolvedB.from.y, resolvedB.to.y);
    const bMax = Math.max(resolvedB.from.y, resolvedB.to.y);
    return aMax === bMin || bMax === aMin;
  }
}
