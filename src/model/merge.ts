// Putting a circuit from the tutor onto a canvas that already has one: either
// beside what is there, or as a change to it that keeps the learner's layout.

import type { CircuitGraph, Component, ComponentId, Net, NetId, Pin, PinId, Vec2, Wire } from './types.ts';
import { genComponentId, genNetId, genPinId, genWireId } from './ids.ts';
import { boundsOf, translateParts } from './group.ts';
import { freeSpot } from '../interaction/placement.ts';

/** Empty grid cells between the circuit on the canvas and a new one. */
const GAP = 8;

/** A copy with new IDs, so it can share a graph with anything. */
function withFreshIds(graph: CircuitGraph): CircuitGraph {
  const parts = new Map(Object.keys(graph.components).map((id) => [id, genComponentId()]));
  const pins = new Map(Object.keys(graph.pins).map((id) => [id, genPinId()]));
  const nets = new Map(Object.keys(graph.nets).map((id) => [id, genNetId()]));
  const wires = new Map(Object.keys(graph.wires).map((id) => [id, genWireId()]));
  const pin = (id: PinId) => pins.get(id)!;

  return {
    components: Object.fromEntries(Object.values(graph.components).map((c) => [
      parts.get(c.id), { ...c, id: parts.get(c.id)!, pinIds: c.pinIds.map(pin) },
    ])),
    pins: Object.fromEntries(Object.values(graph.pins).map((p) => [
      pin(p.id), { ...p, id: pin(p.id), componentId: parts.get(p.componentId)!, netId: p.netId && nets.get(p.netId)! },
    ])),
    nets: Object.fromEntries(Object.values(graph.nets).map((n) => [
      nets.get(n.id), { ...n, id: nets.get(n.id)!, pinIds: n.pinIds.map(pin), wireIds: n.wireIds.map((w) => wires.get(w)!) },
    ])),
    wires: Object.fromEntries(Object.values(graph.wires).map((w) => [
      wires.get(w.id), { ...w, id: wires.get(w.id)!, netId: nets.get(w.netId)!, fromPin: w.fromPin && pin(w.fromPin), toPin: w.toPin && pin(w.toPin) },
    ])),
    junctions: {},
    componentOrder: graph.componentOrder.map((id) => parts.get(id)!),
  } as CircuitGraph;
}

/** Gives incoming parts names that nothing on the canvas is using. */
function renameClashes(current: CircuitGraph, incoming: CircuitGraph): CircuitGraph {
  const key = (label: string) => label.trim().toLowerCase();
  const taken = new Set(Object.values(current.components).map((c) => key(c.label ?? '')));
  const own = new Set(Object.values(incoming.components).map((c) => key(c.label ?? '')));
  const components = { ...incoming.components } as Record<string, Component>;
  for (const c of Object.values(incoming.components)) {
    if (!c.label || !taken.has(key(c.label))) continue;
    const base = c.label.replace(/\s+\d+$/, '');
    let n = 2;
    while (taken.has(key(`${base} ${n}`)) || own.has(key(`${base} ${n}`))) n++;
    components[c.id] = { ...c, label: `${base} ${n}` };
    taken.add(key(`${base} ${n}`));
  }
  return { ...incoming, components: components as CircuitGraph['components'] };
}

/** Both circuits, the new one a short way off: below a wide one, else to the right. */
export function insertBeside(current: CircuitGraph, incoming: CircuitGraph): { graph: CircuitGraph; added: ComponentId[] } {
  let next = renameClashes(current, withFreshIds(incoming));
  const added = [...next.componentOrder];
  const here = boundsOf(current);
  const there = boundsOf(next);
  if (here && there) {
    const below = here.right - here.left > (here.bottom - here.top) * 2.5;
    const target = below ? { x: here.left, y: here.bottom + GAP } : { x: here.right + GAP, y: here.top };
    next = translateParts(next, added, { x: Math.round(target.x - there.left), y: Math.round(target.y - there.top) });
  }
  return {
    added,
    graph: {
      components: { ...current.components, ...next.components },
      pins: { ...current.pins, ...next.pins },
      nets: { ...current.nets, ...next.nets },
      wires: { ...current.wires, ...next.wires },
      junctions: current.junctions,
      componentOrder: [...current.componentOrder, ...next.componentOrder],
    },
  };
}

/** Labels of the parts wired to `id`. */
function neighbours(graph: CircuitGraph, id: ComponentId): Set<string> {
  const out = new Set<string>();
  for (const pinId of graph.components[id].pinIds) {
    const netId = graph.pins[pinId]?.netId;
    for (const other of netId ? graph.nets[netId as NetId]?.pinIds ?? [] : []) {
      const part = graph.components[(graph.pins[other] as Pin)?.componentId];
      if (part && part.id !== id && part.kind !== 'JUNCTION' && part.label) out.add(part.label);
    }
  }
  return out;
}

/** "Label.pin" of the input a wire feeds. */
function targetOf(graph: CircuitGraph, wire: Wire): string | null {
  const pin = wire.toPin ? graph.pins[wire.toPin] : null;
  const label = pin && graph.components[pin.componentId]?.label;
  return label ? `${label}.${pin!.name}` : null;
}

/**
 * The changed circuit, keeping parts that survive where the learner had them.
 * A part that replaces another takes its place.
 */
export function applyEdit(current: CircuitGraph, incoming: CircuitGraph): CircuitGraph {
  const next = withFreshIds(incoming);
  const before = new Map(Object.values(current.components).filter((c) => c.kind !== 'JUNCTION').map((c) => [c.label, c]));
  const kept = Object.values(next.components).filter((c) => before.has(c.label));
  const removed = [...before.values()].filter((c) => !Object.values(next.components).some((n) => n.label === c.label));

  const components = {} as Record<string, Component>;
  for (const c of kept) {
    const old = before.get(c.label)!;
    components[c.id] = { ...c, position: old.position, rotation: old.rotation, color: old.color };
  }
  const placed = (): CircuitGraph => ({ ...next, components: components as CircuitGraph['components'] });

  for (const c of Object.values(next.components)) {
    if (components[c.id]) continue;
    const near = neighbours(next, c.id);
    const shared = (old: Component) => [...neighbours(current, old.id)].filter((l) => near.has(l)).length;
    const replaced = removed.sort((a, b) => shared(b) - shared(a))[0];
    let position: Vec2;
    if (replaced && shared(replaced) > 0) {
      position = replaced.position;
      removed.shift();
    } else {
      const around = [...near].map((l) => before.get(l)?.position).filter(Boolean) as Vec2[];
      const wanted = around.length
        ? { x: Math.round(around.reduce((s, p) => s + p.x, 0) / around.length), y: Math.round(around.reduce((s, p) => s + p.y, 0) / around.length) }
        : { x: boundsOf(current)?.right ?? 2, y: boundsOf(current)?.top ?? 2 };
      position = freeSpot(placed(), c.kind, wanted);
    }
    components[c.id] = { ...c, position };
  }

  const colors = new Map(Object.values(current.wires).map((w) => [targetOf(current, w), w.color]));
  const graph = placed();
  const wires = Object.fromEntries(Object.values(graph.wires).map((w) => {
    const color = colors.get(targetOf(graph, w));
    return [w.id, color ? { ...w, color } : w];
  })) as CircuitGraph['wires'];
  const nets = graph.nets as Record<string, Net> as CircuitGraph['nets'];
  return { ...graph, nets, wires };
}
