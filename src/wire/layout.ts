// Where each wire is drawn. Wires are routed together so that unrelated ones
// don't run along each other, pass through parts, or appear to touch.

import { getComponentDef, wireEndpoints, type CircuitGraph, type Vec2, type WireId } from '../model/types.ts';
import { orthoWaypoints } from './routing.ts';

/** Above this, routing every wire on each edit would make dragging stutter. */
const MAX_ROUTED_WIRES = 300;
/** Spacing between parallel wires, in grid units. */
const LANE = 0.5;

interface Segment {
  net: string;
  horizontal: boolean;
  /** y of a horizontal segment, x of a vertical one. */
  at: number;
  lo: number;
  hi: number;
}

interface Box { x1: number; y1: number; x2: number; y2: number }

interface End {
  point: Vec2;
  /** Which way the wire should leave this end: right, left, or either. */
  out: -1 | 0 | 1;
}

interface Scene {
  boxes: Box[];
  pins: { point: Vec2; net: string | null }[];
  segments: Segment[];
}

const cache = new WeakMap<CircuitGraph, Map<WireId, Vec2[]>>();

/** The corner points of every wire, in grid units. */
export function layoutWires(graph: CircuitGraph): Map<WireId, Vec2[]> {
  const known = cache.get(graph);
  if (known) return known;

  const wires = Object.values(graph.wires)
    .map((wire) => ({ wire, ...wireEndpoints(graph, wire) }))
    // Short wires first: they have the fewest sensible alternatives.
    .sort((a, b) => manhattan(a.from, a.to) - manhattan(b.from, b.to) || a.wire.id.localeCompare(b.wire.id));

  const paths = new Map<WireId, Vec2[]>();
  const scene = buildScene(graph);
  for (const { wire, from, to } of wires) {
    const path = wires.length > MAX_ROUTED_WIRES
      ? orthoWaypoints(from, to)
      : route(scene, wire.netId, endOf(graph, wire.fromPin, from), endOf(graph, wire.toPin, to));
    paths.set(wire.id, path);
    scene.segments.push(...segmentsOf(path, wire.netId));
  }
  cache.set(graph, paths);
  return paths;
}

/** Half the width of a hop, in grid units. */
export const HOP = 0.25;

export interface Line { from: Vec2; to: Vec2 }

/**
 * What to draw for one connection: straight pieces, and the hops that carry it
 * over unrelated wires. Wires that share a path are merged, so no part is drawn
 * twice and nothing can show through underneath a hop.
 */
export interface Stroke { lines: Line[]; hops: Line[] }

export function netStrokes(graph: CircuitGraph, wireIds?: ReadonlySet<WireId>): Map<string, Stroke> {
  const all = new Map<string, Segment[]>();
  const wanted = new Map<string, Segment[]>();
  for (const [id, path] of layoutWires(graph)) {
    const net = graph.wires[id].netId;
    const segments = segmentsOf(path, net);
    if (!all.has(net)) all.set(net, []);
    all.get(net)!.push(...segments);
    if (wireIds && !wireIds.has(id)) continue;
    if (!wanted.has(net)) wanted.set(net, []);
    wanted.get(net)!.push(...segments);
  }

  const verticals = [...all.values()].flatMap((segments) => merge(segments.filter((s) => !s.horizontal)));
  const result = new Map<string, Stroke>();
  for (const [net, segments] of wanted) {
    const stroke: Stroke = { lines: [], hops: [] };
    for (const s of merge(segments)) {
      if (!s.horizontal) {
        stroke.lines.push({ from: { x: s.at, y: s.lo }, to: { x: s.at, y: s.hi } });
        continue;
      }
      const y = s.at;
      const xs = verticals
        .filter((v) => v.net !== net && v.at > s.lo && v.at < s.hi && y > v.lo && y < v.hi)
        .map((v) => v.at)
        .sort((p, q) => p - q);
      let x = s.lo;
      for (let i = 0; i < xs.length; i++) {
        const start = Math.max(s.lo, xs[i] - HOP);
        // Wires close together are cleared by one longer hop.
        while (i + 1 < xs.length && xs[i + 1] - xs[i] <= HOP * 2) i++;
        const end = Math.min(s.hi, xs[i] + HOP);
        if (start > x) stroke.lines.push({ from: { x, y }, to: { x: start, y } });
        stroke.hops.push({ from: { x: start, y }, to: { x: end, y } });
        x = end;
      }
      if (s.hi > x) stroke.lines.push({ from: { x, y }, to: { x: s.hi, y } });
    }
    result.set(net, stroke);
  }
  return result;
}

/** Joins overlapping and touching segments that lie on the same line. */
function merge(segments: Segment[]): Segment[] {
  const sorted = [...segments].sort(
    (a, b) => Number(a.horizontal) - Number(b.horizontal) || a.at - b.at || a.lo - b.lo,
  );
  const out: Segment[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && last.horizontal === s.horizontal && last.at === s.at && s.lo <= last.hi) last.hi = Math.max(last.hi, s.hi);
    else out.push({ ...s });
  }
  return out;
}

/** Points where one connection splits in three or more directions. */
export function branchPoints(graph: CircuitGraph): { net: string; point: Vec2 }[] {
  const nets = new Map<string, Segment[]>();
  for (const [id, path] of layoutWires(graph)) {
    const net = graph.wires[id].netId;
    if (!nets.has(net)) nets.set(net, []);
    nets.get(net)!.push(...segmentsOf(path, net));
  }

  const result: { net: string; point: Vec2 }[] = [];
  for (const [net, segments] of nets) {
    const corners = new Map<string, Vec2>();
    for (const s of segments) {
      for (const end of [s.lo, s.hi]) {
        const point = s.horizontal ? { x: end, y: s.at } : { x: s.at, y: end };
        corners.set(`${point.x},${point.y}`, point);
      }
    }
    // A connection that crosses itself is joined there, so it needs a dot too.
    for (const h of segments.filter((s) => s.horizontal)) {
      for (const v of segments.filter((s) => !s.horizontal)) {
        if (v.at > h.lo && v.at < h.hi && h.at > v.lo && h.at < v.hi) corners.set(`${v.at},${h.at}`, { x: v.at, y: h.at });
      }
    }
    for (const point of corners.values()) {
      const directions = new Set<string>();
      for (const s of segments) {
        const along = s.horizontal ? point.x : point.y;
        const across = s.horizontal ? point.y : point.x;
        if (across !== s.at || along < s.lo || along > s.hi) continue;
        if (along > s.lo) directions.add(s.horizontal ? 'left' : 'up');
        if (along < s.hi) directions.add(s.horizontal ? 'right' : 'down');
      }
      if (directions.size >= 3) result.push({ net, point });
    }
  }
  return result;
}

const manhattan = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function endOf(graph: CircuitGraph, pinId: string | null, point: Vec2): End {
  const pin = pinId ? graph.pins[pinId as keyof typeof graph.pins] : undefined;
  const comp = pin && graph.components[pin.componentId];
  const def = comp && getComponentDef(comp.kind);
  if (!comp || !def || comp.kind === 'JUNCTION') return { point, out: 0 };
  return { point, out: comp.pinIds.indexOf(pin.id) < def.inputs.length ? -1 : 1 };
}

function buildScene(graph: CircuitGraph): Scene {
  const scene: Scene = { boxes: [], pins: [], segments: [] };
  for (const comp of Object.values(graph.components)) {
    const def = getComponentDef(comp.kind);
    if (!def || comp.kind === 'JUNCTION') continue;
    const { x, y } = comp.position;
    // Shrunk slightly so that a wire may run right up to a pin on the edge.
    scene.boxes.push({ x1: x + 0.2, y1: y + 0.2, x2: x + def.width - 0.2, y2: y + def.height - 0.2 });
    [...def.inputs, ...def.outputs].forEach((pd, i) => {
      const pin = graph.pins[comp.pinIds[i]];
      if (pin) scene.pins.push({ point: { x: x + pd.offsetX, y: y + pd.offsetY }, net: pin.netId });
    });
  }
  return scene;
}

function segmentsOf(path: Vec2[], net: string): Segment[] {
  const out: Segment[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    const horizontal = a.y === b.y;
    out.push({
      net, horizontal,
      at: horizontal ? a.y : a.x,
      lo: horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
      hi: horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
    });
  }
  return out;
}

/** Drops repeated points and corners that don't turn. */
function simplify(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    const before = out[out.length - 2];
    if (before && ((before.x === last.x && last.x === p.x) || (before.y === last.y && last.y === p.y))) out.pop();
    out.push(p);
  }
  return out;
}

function lanes(a: number, b: number, margin: number): number[] {
  const out: number[] = [];
  const end = Math.max(a, b) + margin;
  for (let v = Math.min(a, b) - margin; v <= end; v += LANE) out.push(v);
  // Nearest the middle first, so a good answer is found early and ties look balanced.
  const middle = (a + b) / 2;
  return out.sort((p, q) => Math.abs(p - middle) - Math.abs(q - middle));
}

function* candidates(from: End, to: End): Generator<Vec2[]> {
  const a = from.point, b = to.point;
  if (a.x === b.x || a.y === b.y) yield [a, b];
  for (const x of lanes(a.x, b.x, 3)) yield [a, { x, y: a.y }, { x, y: b.y }, b];
  const rows = lanes(a.y, b.y, 5);
  for (const y of rows) yield [a, { x: a.x, y }, { x: b.x, y }, b];
  // Step out of both pins, then cross on a free row: needed for feedback loops.
  const steps = [1, 1.5, 2.5];
  for (const y of rows) {
    for (const i of steps) {
      for (const j of steps) {
        const x1 = a.x + (from.out || 1) * i;
        const x2 = b.x + (to.out || -1) * j;
        yield [a, { x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: b.y }, b];
      }
    }
  }
}

/** True if the wire's first step goes the way its pin faces. */
function leavesProperly(end: End, next: Vec2): boolean {
  if (end.out === 0) return true;
  return next.y === end.point.y && Math.sign(next.x - end.point.x) === end.out;
}

function route(scene: Scene, net: string, from: End, to: End): Vec2[] {
  let best: Vec2[] = orthoWaypoints(from.point, to.point);
  let bestCost = Infinity;
  for (const candidate of candidates(from, to)) {
    const path = simplify(candidate);
    if (path.length < 2) return path;
    const cost = costOf(scene, net, path, from, to, bestCost);
    if (cost < bestCost) {
      best = path;
      bestCost = cost;
    }
  }
  return best;
}

function costOf(scene: Scene, net: string, path: Vec2[], from: End, to: End, limit: number): number {
  let cost = (path.length - 2) * 4;
  if (!leavesProperly(from, path[1])) cost += 150;
  if (!leavesProperly(to, path[path.length - 2])) cost += 150;

  const segments = segmentsOf(path, net);
  for (const [index, s] of segments.entries()) {
    // The first and last steps have to touch the parts they connect.
    const middle = index > 0 && index < segments.length - 1;
    cost += s.hi - s.lo;
    for (const box of scene.boxes) {
      const inside = s.horizontal
        ? s.at > box.y1 && s.at < box.y2 && s.hi > box.x1 && s.lo < box.x2
        : s.at > box.x1 && s.at < box.x2 && s.hi > box.y1 && s.lo < box.y2;
      if (inside) cost += 1000;
      else if (middle) {
        const near = s.horizontal
          ? s.at > box.y1 - 0.5 && s.at < box.y2 + 0.5 && s.hi > box.x1 && s.lo < box.x2
          : s.at > box.x1 - 0.5 && s.at < box.x2 + 0.5 && s.hi > box.y1 && s.lo < box.y2;
        if (near) cost += 40;
      }
    }
    for (const pin of scene.pins) {
      if (pin.net === net) continue;
      const along = s.horizontal ? pin.point.x : pin.point.y;
      const across = s.horizontal ? pin.point.y : pin.point.x;
      if (across === s.at && along >= s.lo && along <= s.hi) cost += 120;
    }
    for (const o of scene.segments) {
      if (o.horizontal === s.horizontal) {
        if (o.at !== s.at) {
          // Give unrelated wires running side by side some breathing room.
          if (o.net !== net && Math.abs(o.at - s.at) <= LANE && Math.min(s.hi, o.hi) - Math.max(s.lo, o.lo) > 0) cost += 12;
          continue;
        }
        const shared = Math.min(s.hi, o.hi) - Math.max(s.lo, o.lo);
        // Sharing a trunk is good within a connection and misleading across two.
        if (o.net === net) cost -= Math.max(0, shared) * 0.6;
        else if (shared > 0) cost += 200 + shared * 30;
        else if (shared === 0) cost += 60;
      } else if (o.net === net) {
        // A connection crossing itself is correct but puzzling; prefer sharing a trunk.
        if (o.at > s.lo && o.at < s.hi && s.at > o.lo && s.at < o.hi) cost += 20;
      } else if (o.at >= s.lo && o.at <= s.hi && s.at >= o.lo && s.at <= o.hi) {
        const clean = o.at > s.lo && o.at < s.hi && s.at > o.lo && s.at < o.hi;
        // A hop right beside a corner or branch dot reads as part of it.
        const crowded = Math.min(o.at - s.lo, s.hi - o.at, s.at - o.lo, o.hi - s.at) < 1;
        cost += !clean ? 60 : crowded ? 24 : 8;
      }
    }
    // Costs mostly only grow, so a candidate that is already far worse can stop.
    if (cost > limit + 20) return cost;
  }
  return cost;
}
