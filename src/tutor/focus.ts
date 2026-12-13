// What the learner has pointed at, in words the tutor can use.

import type { CircuitGraph, ComponentId, NetId, PinId, WireId } from '../model/types.ts';

export interface Focus {
  /** Short names, shown to the learner. */
  names: string[];
  /** How each selected thing is wired, for the tutor. */
  text: string;
}

export function describeFocus(graph: CircuitGraph, parts: Iterable<ComponentId>, wires: Iterable<WireId>): Focus {
  const part = (id: PinId) => graph.components[graph.pins[id]?.componentId];
  const ref = (id: PinId) => `${part(id).label ?? part(id).kind}.${graph.pins[id].name}`;
  /** The real pins on a net that drive it, or that it feeds. */
  const ends = (netId: NetId, direction: 'input' | 'output') =>
    (graph.nets[netId]?.pinIds ?? []).filter((p) => part(p) && part(p).kind !== 'JUNCTION' && graph.pins[p].direction === direction).map(ref);

  const names: string[] = [];
  const lines: string[] = [];
  for (const id of parts) {
    const c = graph.components[id];
    if (!c || c.kind === 'JUNCTION') continue;
    const name = c.label ?? c.kind;
    const links = c.pinIds.map((pinId) => {
      const pin = graph.pins[pinId];
      const input = pin.direction === 'input';
      const others = pin.netId ? ends(pin.netId, input ? 'output' : 'input') : [];
      return `${pin.name} ${input ? '←' : '→'} ${others.join(', ') || 'not connected'}`;
    });
    names.push(name);
    lines.push(`- \`${name}\` (${c.kind}): ${links.join('; ')}`);
  }

  const seen = new Set<NetId>();
  for (const id of wires) {
    const netId = graph.wires[id]?.netId;
    if (!netId || seen.has(netId)) continue;
    seen.add(netId);
    const from = ends(netId, 'output').join(', ') || 'nothing';
    const to = ends(netId, 'input').join(', ') || 'nothing';
    names.push(`wire from ${from}`);
    lines.push(`- A connection from ${from} to ${to}`);
  }
  return { names, text: lines.join('\n') };
}
