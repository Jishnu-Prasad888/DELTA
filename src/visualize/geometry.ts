// The drawn wires of each net as edges, measured from the pin that drives it,
// so a change can be shown travelling outwards.

import { getComponentDef, pinWorldPos, type CircuitGraph, type PinId, type Vec2 } from '../model/types.ts';
import { layoutWires } from '../wire/layout.ts';

export interface Edge {
  /** The end nearer the driver. */
  a: Vec2;
  b: Vec2;
  /** Distance along the wire from the driver to each end, in grid units. */
  da: number;
  db: number;
}

export interface NetShape {
  net: string;
  /** Output pin that drives the net, if any. */
  driver: PinId | null;
  edges: Edge[];
  /** Input pins fed by this net and how far each is from the driver. */
  sinks: { pin: PinId; distance: number }[];
}

const key = (p: Vec2) => `${p.x},${p.y}`;
const span = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** True if p lies strictly inside the horizontal or vertical segment a–b. */
function inside(p: Vec2, a: Vec2, b: Vec2): boolean {
  if (a.x === b.x) return p.x === a.x && p.y > Math.min(a.y, b.y) && p.y < Math.max(a.y, b.y);
  if (a.y === b.y) return p.y === a.y && p.x > Math.min(a.x, b.x) && p.x < Math.max(a.x, b.x);
  return false;
}

export function netShapes(graph: CircuitGraph): NetShape[] {
  const paths = new Map<string, Vec2[][]>();
  for (const [id, path] of layoutWires(graph)) {
    const net = graph.wires[id].netId;
    paths.set(net, [...(paths.get(net) ?? []), path]);
  }

  const driver = new Map<string, PinId>();
  const sinks = new Map<string, PinId[]>();
  for (const pin of Object.values(graph.pins)) {
    if (!pin.netId) continue;
    const kind = graph.components[pin.componentId]?.kind;
    if (!kind || kind === 'JUNCTION' || !getComponentDef(kind)) continue;
    if (pin.direction === 'input') sinks.set(pin.netId, [...(sinks.get(pin.netId) ?? []), pin.id]);
    else if (!driver.has(pin.netId)) driver.set(pin.netId, pin.id);
  }

  return [...paths].map(([net, lines]) => shape(graph, net, lines, driver.get(net) ?? null, sinks.get(net) ?? []));
}

function shape(graph: CircuitGraph, net: string, lines: Vec2[][], driver: PinId | null, inputs: PinId[]): NetShape {
  // Cut every segment wherever another wire of the net starts, ends or turns,
  // which is where the signal can branch.
  const corners = new Map(lines.flat().map((p) => [key(p), p]));
  const links = new Map<string, Map<string, number>>();
  const link = (a: Vec2, b: Vec2) => {
    if (key(a) === key(b)) return;
    corners.set(key(a), a);
    corners.set(key(b), b);
    for (const [from, to] of [[a, b], [b, a]]) {
      if (!links.has(key(from))) links.set(key(from), new Map());
      links.get(key(from))!.set(key(to), span(a, b));
    }
  };
  for (const line of lines) {
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i];
      const b = line[i + 1];
      const cuts = [...corners.values()].filter((p) => inside(p, a, b)).sort((p, q) => span(a, p) - span(a, q));
      const points = [a, ...cuts, b];
      for (let j = 0; j + 1 < points.length; j++) link(points[j], points[j + 1]);
    }
  }

  // Shortest distance from the driver to every point.
  const start = (driver && pinWorldPos(graph, driver)) || lines[0][0];
  const distance = new Map<string, number>([[key(start), 0]]);
  const queue = [key(start)];
  while (queue.length > 0) {
    queue.sort((p, q) => distance.get(p)! - distance.get(q)!);
    const at = queue.shift()!;
    for (const [next, length] of links.get(at) ?? []) {
      const d = distance.get(at)! + length;
      if (d < (distance.get(next) ?? Infinity)) {
        distance.set(next, d);
        queue.push(next);
      }
    }
  }

  const edges: Edge[] = [];
  const done = new Set<string>();
  for (const [from, tos] of links) {
    for (const to of tos.keys()) {
      const name = from < to ? `${from}|${to}` : `${to}|${from}`;
      if (done.has(name)) continue;
      done.add(name);
      let a = corners.get(from)!;
      let b = corners.get(to)!;
      let da = distance.get(from) ?? 0;
      let db = distance.get(to) ?? 0;
      if (da > db) [a, b, da, db] = [b, a, db, da];
      edges.push({ a, b, da, db });
    }
  }

  return {
    net,
    driver,
    edges,
    sinks: inputs.map((pin) => {
      const at = pinWorldPos(graph, pin);
      return { pin, distance: (at && distance.get(key(at))) ?? 1 };
    }),
  };
}
