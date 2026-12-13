// Working with several parts at once: where they are and moving them together.

import { getComponentDef, type CircuitGraph, type Component, type ComponentId, type Vec2, type Wire } from './types.ts';

export interface Bounds { left: number; top: number; right: number; bottom: number }

function rectOf(c: Component): Bounds {
  // A junction is a dot on its position.
  const def = c.kind === 'JUNCTION' ? null : getComponentDef(c.kind);
  return {
    left: c.position.x,
    top: c.position.y,
    right: c.position.x + (def?.width ?? 0),
    bottom: c.position.y + (def?.height ?? 0),
  };
}

/** The area covered by the given parts, or by all of them. */
export function boundsOf(graph: CircuitGraph, ids?: Iterable<ComponentId>): Bounds | null {
  const rects = [...(ids ?? (Object.keys(graph.components) as ComponentId[]))]
    .map((id) => graph.components[id])
    .filter(Boolean)
    .map(rectOf);
  if (rects.length === 0) return null;
  return {
    left: Math.min(...rects.map((r) => r.left)),
    top: Math.min(...rects.map((r) => r.top)),
    right: Math.max(...rects.map((r) => r.right)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  };
}

/** Every part a selection box touches. */
export function partsInBox(graph: CircuitGraph, start: Vec2, end: Vec2): ComponentId[] {
  const left = Math.min(start.x, end.x);
  const right = Math.max(start.x, end.x);
  const top = Math.min(start.y, end.y);
  const bottom = Math.max(start.y, end.y);
  if (left === right && top === bottom) return [];

  return Object.values(graph.components)
    .filter((c) => {
      const r = rectOf(c);
      if (c.kind === 'JUNCTION') return r.left >= left && r.left <= right && r.top >= top && r.top <= bottom;
      return r.left < right && r.right > left && r.top < bottom && r.bottom > top;
    })
    .map((c) => c.id);
}

/**
 * Moves parts together. A connection that only joins moving parts goes with
 * them, including its junctions and the corners drawn by hand.
 */
export function translateParts(graph: CircuitGraph, ids: Iterable<ComponentId>, delta: Vec2): CircuitGraph {
  const moving = new Set(ids);
  if (moving.size === 0 || (delta.x === 0 && delta.y === 0)) return graph;

  const isJunction = (id: ComponentId) => graph.components[id]?.kind === 'JUNCTION';
  const carried = new Set<string>();
  const junctions: ComponentId[] = [];
  for (const net of Object.values(graph.nets)) {
    const owners = net.pinIds.map((p) => graph.pins[p]?.componentId).filter(Boolean) as ComponentId[];
    const parts = owners.filter((id) => !isJunction(id));
    if (parts.length === 0 || !parts.every((id) => moving.has(id))) continue;
    carried.add(net.id);
    junctions.push(...owners.filter(isJunction));
  }
  junctions.forEach((id) => moving.add(id));

  const shift = (p: Vec2): Vec2 => ({ x: p.x + delta.x, y: p.y + delta.y });
  const components = { ...graph.components } as Record<string, Component>;
  for (const id of moving) {
    const c = components[id];
    if (c) components[id] = { ...c, position: shift(c.position) };
  }
  const wires = { ...graph.wires } as Record<string, Wire>;
  for (const wire of Object.values(graph.wires)) {
    if (carried.has(wire.netId)) wires[wire.id] = { ...wire, from: shift(wire.from), to: shift(wire.to) };
  }
  return { ...graph, components: components as CircuitGraph['components'], wires: wires as CircuitGraph['wires'] };
}
