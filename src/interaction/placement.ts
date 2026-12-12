// Where a part clicked in the library should land.

import { getComponentDef, type CircuitGraph, type GateKind } from '../model/types.ts';

/** Empty grid cells kept around a placed part. */
const GAP = 1;
const STEP = 2;
const RINGS = 20;

const sizeOf = (kind: GateKind) => {
  const def = getComponentDef(kind);
  return { width: def?.width ?? 4, height: def?.height ?? 3 };
};

/** The free position nearest `wanted`, or `wanted` itself if there is none close by. */
export function freeSpot(graph: CircuitGraph, kind: GateKind, wanted: { x: number; y: number }) {
  const size = sizeOf(kind);
  const taken = Object.values(graph.components).map((c) => ({ ...c.position, ...sizeOf(c.kind) }));
  const free = (x: number, y: number) =>
    taken.every((t) => x >= t.x + t.width + GAP || t.x >= x + size.width + GAP || y >= t.y + t.height + GAP || t.y >= y + size.height + GAP);

  for (let ring = 0; ring <= RINGS; ring++) {
    const spots: { x: number; y: number }[] = [];
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === ring) spots.push({ x: wanted.x + dx * STEP, y: wanted.y + dy * STEP });
      }
    }
    spots.sort((a, b) => Math.hypot(a.x - wanted.x, a.y - wanted.y) - Math.hypot(b.x - wanted.x, b.y - wanted.y));
    const spot = spots.find((p) => free(p.x, p.y));
    if (spot) return spot;
  }
  return wanted;
}
