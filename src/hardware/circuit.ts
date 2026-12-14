// The circuit as the board code sees it: the same flat form the simulator
// engine runs, plus which parts need a pin and what would stop it working.

import { GATE_KIND_MAP, graphToFlat, type FlatComponent } from '../bridge/wasm.ts';
import { getComponentDef, type CircuitGraph, type Component, type ComponentId } from '../model/types.ts';

export type Role = 'input' | 'output' | 'clock';

export interface Signal {
  id: string;
  label: string;
  role: Role;
  net: number;
}

export interface Part extends FlatComponent {
  id: string;
  name: string;
  type: string;
}

export interface BoardCircuit {
  /** In the order the engine evaluates them. */
  parts: Part[];
  netCount: number;
  signals: Signal[];
  errors: string[];
  warnings: string[];
}

export const KIND = GATE_KIND_MAP;
export const CUSTOM = 255;

/** Kinds the engine runs as memory elements. */
export const SEQUENTIAL = new Set([
  'DFF', 'TFF', 'JKFF', 'SRFF', 'REG4', 'SHIFT4', 'CTR4', 'DELAY1', 'SR_NOR', 'SR_NAND', 'SR_REG4',
  'SHIFT_LEFT4', 'SISO4', 'PISO4', 'PIPO4', 'ASYNC_DOWN4', 'RING4', 'JOHNSON4', 'MOD6', 'DELAY4',
  'NOT_DELAY1', 'MASTER_SR', 'MASTER_JK', 'SIPO4', 'ASYNC_UP4', 'SYNC_UP4', 'SYNC_DOWN4',
].map((kind) => GATE_KIND_MAP[kind]));

export function readCircuit(graph: CircuitGraph): BoardCircuit {
  // Junctions only shape the drawing.
  const order = graph.componentOrder.filter((id) => graph.components[id].kind !== 'JUNCTION');
  const flat = graphToFlat({ ...graph, componentOrder: order });
  const errors: string[] = [];
  const warnings: string[] = [];
  const nameOf = (c: Component) => c.label?.trim() || c.kind;

  const parts: Part[] = flat.components.map((part, i) => {
    const component = graph.components[order[i] as ComponentId];
    const def = getComponentDef(component.kind);
    if (!def) errors.push(`${nameOf(component)} is a "${component.kind}" part that isn't in your library any more.`);
    else if (part.kind === CUSTOM && component.kind !== 'OUTPUT' && !part.truth_table) {
      errors.push(`${nameOf(component)} has no truth table, so there is nothing to generate for it.`);
    }
    return { ...part, id: component.id, name: nameOf(component), type: component.kind };
  });

  const drivers = new Map<number, string[]>();
  for (const part of parts) {
    for (const net of part.output) {
      if (net >= 0) drivers.set(net, [...(drivers.get(net) ?? []), part.name]);
    }
  }
  for (const names of drivers.values()) {
    if (names.length > 1) errors.push(`${names.join(' and ')} drive the same wire. On a real board that is a short circuit.`);
  }

  const signals: Signal[] = [];
  const roles: Record<string, Role> = { INPUT: 'input', OUTPUT: 'output', CLOCK: 'clock' };
  // In the order the parts were added, so that moving a part never changes the wiring.
  for (const part of parts) {
    const role = roles[part.type];
    if (!role) continue;
    const net = role === 'output' ? part.inputs[0] : part.output[0];
    const wired = net >= 0 && (role === 'output' ? drivers.has(net) : parts.some((p) => p.inputs.includes(net)));
    if (!wired) warnings.push(`${part.name} isn't connected to anything, so it gets no pin.`);
    else signals.push({ id: part.id, label: part.name, role, net });
  }

  const floating = parts.filter(
    (p) => !roles[p.type] && p.inputs.some((net) => net < 0 || !drivers.has(net)),
  );
  if (floating.length) {
    warnings.push(`Unconnected inputs on ${floating.map((p) => p.name).join(', ')}: they stay unknown, and unknown outputs read as LOW.`);
  }
  if (!signals.some((s) => s.role === 'output')) errors.push('Add at least one connected OUTPUT so the board has something to drive.');

  return { parts: evaluationOrder(parts), netCount: flat.nets.length, signals, errors, warnings };
}

/** Matches wasm-code/src/sim/topo.rs, so feedback loops settle the same way. */
function evaluationOrder(parts: Part[]): Part[] {
  const drivers = new Map<number, number[]>();
  parts.forEach((p, i) => p.output.forEach((net) => net >= 0 && drivers.set(net, [...(drivers.get(net) ?? []), i])));
  const next: number[][] = parts.map(() => []);
  const waiting = parts.map(() => 0);
  parts.forEach((p, i) => {
    const seen = new Set<number>();
    for (const net of p.inputs) {
      for (const d of drivers.get(net) ?? []) {
        if (d !== i && !seen.has(d)) { seen.add(d); next[d].push(i); waiting[i]++; }
      }
    }
  });
  const source = (i: number) => parts[i].kind === KIND.INPUT || parts[i].kind === KIND.CLOCK;
  const all = parts.map((_, i) => i);
  const queue = [...all.filter(source), ...all.filter((i) => !source(i) && waiting[i] === 0)];
  const order: number[] = [];
  for (let at = 0; at < queue.length; at++) {
    order.push(queue[at]);
    for (const d of next[queue[at]]) if (--waiting[d] === 0) queue.push(d);
  }
  const placed = new Set(order);
  return [...order, ...all.filter((i) => !placed.has(i))].map((i) => parts[i]);
}
