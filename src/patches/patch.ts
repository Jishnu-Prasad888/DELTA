import type {
  CircuitGraph, Component, Pin, Net, Wire, Junction,
  ComponentId, PinId, NetId, WireId, JunctionId, Vec2, GateKind, SignalValue,
} from '../model/types';
import { signalEquals } from '../model/types';

// ─── Patch operations ─────────────────────────────────────────────────────────
export type GraphPatch =
  | { op: 'ADD_COMPONENT';    component: Component; pins: Pin[] }
  | { op: 'REMOVE_COMPONENT'; id: ComponentId }
  | { op: 'MOVE_COMPONENT';   id: ComponentId; from: Vec2; to: Vec2 }
  | { op: 'ADD_NET';          net: Net }
  | { op: 'REMOVE_NET';       id: NetId }
  | { op: 'MERGE_NETS';       keep: NetId; discard: NetId }
  | { op: 'ADD_WIRE';         wire: Wire }
  | { op: 'REMOVE_WIRE';      id: WireId }
  | { op: 'SPLIT_WIRE';       wireId: WireId; at: Vec2; wire1: Wire; wire2: Wire; junction: Junction }
  | { op: 'ADD_JUNCTION';     junction: Junction }
  | { op: 'REMOVE_JUNCTION';  id: JunctionId }
  | { op: 'SET_PIN_NET';      pinId: PinId; netId: NetId | null }
  | { op: 'SET_NET_VALUE';    netId: NetId; value: SignalValue };

// ─── Transaction: a named batch of patches ───────────────────────────────────
export interface Transaction {
  readonly id: string;
  readonly description: string;
  readonly patches: readonly GraphPatch[];
  readonly timestamp: number;
}

// ─── Diff: compute patches between two graphs ────────────────────────────────
export function diffGraphs(prev: CircuitGraph, next: CircuitGraph): GraphPatch[] {
  const patches: GraphPatch[] = [];

  // Added components
  for (const id in next.components) {
    const cid = id as ComponentId;
    if (!prev.components[cid]) {
      const comp = next.components[cid];
      const pins = comp.pinIds.map(pid => next.pins[pid]).filter(Boolean);
      patches.push({ op: 'ADD_COMPONENT', component: comp, pins });
    }
  }

  // Removed components
  for (const id in prev.components) {
    const cid = id as ComponentId;
    if (!next.components[cid]) {
      patches.push({ op: 'REMOVE_COMPONENT', id: cid });
    }
  }

  // Moved components
  for (const id in next.components) {
    const cid = id as ComponentId;
    if (prev.components[cid] && next.components[cid]) {
      const p = prev.components[cid].position;
      const n = next.components[cid].position;
      if (p.x !== n.x || p.y !== n.y) {
        patches.push({ op: 'MOVE_COMPONENT', id: cid, from: p, to: n });
      }
    }
  }

  // Added nets
  for (const id in next.nets) {
    const nid = id as NetId;
    if (!prev.nets[nid]) {
      patches.push({ op: 'ADD_NET', net: next.nets[nid] });
    }
  }

  // Removed nets
  for (const id in prev.nets) {
    const nid = id as NetId;
    if (!next.nets[nid]) {
      patches.push({ op: 'REMOVE_NET', id: nid });
    }
  }

  // Net value changes
  for (const id in next.nets) {
    const nid = id as NetId;
    if (prev.nets[nid] && !signalEquals(prev.nets[nid].value, next.nets[nid].value)) {
      patches.push({ op: 'SET_NET_VALUE', netId: nid, value: next.nets[nid].value });
    }
  }

  // Added wires
  for (const id in next.wires) {
    const wid = id as WireId;
    if (!prev.wires[wid]) {
      patches.push({ op: 'ADD_WIRE', wire: next.wires[wid] });
    }
  }

  // Removed wires
  for (const id in prev.wires) {
    const wid = id as WireId;
    if (!next.wires[wid]) {
      patches.push({ op: 'REMOVE_WIRE', id: wid });
    }
  }

  // Pin net changes
  for (const id in next.pins) {
    const pid = id as PinId;
    if (prev.pins[pid] && prev.pins[pid].netId !== next.pins[pid].netId) {
      patches.push({ op: 'SET_PIN_NET', pinId: pid, netId: next.pins[pid].netId });
    }
  }

  return patches;
}

// ─── applyPatch: apply a single patch to a graph (pure) ──────────────────────
export function applyPatch(graph: CircuitGraph, patch: GraphPatch): CircuitGraph {
  switch (patch.op) {
    case 'ADD_COMPONENT': {
      const pinMap = Object.fromEntries(patch.pins.map(p => [p.id, p]));
      return {
        ...graph,
        components: { ...graph.components, [patch.component.id]: patch.component },
        pins: { ...graph.pins, ...pinMap },
        componentOrder: [...graph.componentOrder, patch.component.id],
      };
    }

    case 'REMOVE_COMPONENT': {
      const comp = graph.components[patch.id];
      if (!comp) return graph;
      const components = { ...graph.components };
      const pins = { ...graph.pins };
      delete (components as any)[patch.id];
      for (const pid of comp.pinIds) delete (pins as any)[pid];
      return {
        ...graph,
        components,
        pins,
        componentOrder: graph.componentOrder.filter(id => id !== patch.id),
      };
    }

    case 'MOVE_COMPONENT': {
      const comp = graph.components[patch.id];
      if (!comp) return graph;
      return {
        ...graph,
        components: { ...graph.components, [patch.id]: { ...comp, position: patch.to } },
      };
    }

    case 'ADD_NET': {
      return { ...graph, nets: { ...graph.nets, [patch.net.id]: patch.net } };
    }

    case 'REMOVE_NET': {
      const nets = { ...graph.nets };
      delete (nets as any)[patch.id];
      return { ...graph, nets };
    }

    case 'ADD_WIRE': {
      const net = graph.nets[patch.wire.netId];
      if (!net) return graph;
      return {
        ...graph,
        wires: { ...graph.wires, [patch.wire.id]: patch.wire },
        nets: { ...graph.nets, [net.id]: { ...net, wireIds: [...net.wireIds, patch.wire.id] } },
      };
    }

    case 'REMOVE_WIRE': {
      const wire = graph.wires[patch.id];
      if (!wire) return graph;
      const net = graph.nets[wire.netId];
      const wires = { ...graph.wires };
      delete (wires as any)[patch.id];
      return {
        ...graph,
        wires,
        nets: net
          ? { ...graph.nets, [net.id]: { ...net, wireIds: net.wireIds.filter(id => id !== patch.id) } }
          : graph.nets,
      };
    }

    case 'SET_PIN_NET': {
      const pin = graph.pins[patch.pinId];
      if (!pin) return graph;
      return { ...graph, pins: { ...graph.pins, [patch.pinId]: { ...pin, netId: patch.netId } } };
    }

    case 'SET_NET_VALUE': {
      const net = graph.nets[patch.netId];
      if (!net) return graph;
      return { ...graph, nets: { ...graph.nets, [patch.netId]: { ...net, value: patch.value } } };
    }

    case 'ADD_JUNCTION': {
      const net = graph.nets[patch.junction.netId];
      if (!net) return graph;
      return {
        ...graph,
        junctions: { ...graph.junctions, [patch.junction.id]: patch.junction },
        nets: { ...graph.nets, [net.id]: { ...net, junctionIds: [...net.junctionIds, patch.junction.id] } },
      };
    }

    case 'SPLIT_WIRE': {
      const net = graph.nets[graph.wires[patch.wireId]?.netId ?? ''];
      if (!net) return graph;
      const wires = { ...graph.wires };
      delete (wires as any)[patch.wireId];
      wires[patch.wire1.id] = patch.wire1;
      wires[patch.wire2.id] = patch.wire2;
      const updatedNet: Net = {
        ...net,
        wireIds: [...net.wireIds.filter(id => id !== patch.wireId), patch.wire1.id, patch.wire2.id],
        junctionIds: [...net.junctionIds, patch.junction.id],
      };
      return {
        ...graph,
        wires,
        junctions: { ...graph.junctions, [patch.junction.id]: patch.junction },
        nets: { ...graph.nets, [net.id]: updatedNet },
      };
    }

    default:
      return graph;
  }
}

// ─── Apply multiple patches ────────────────────────────────────────────────────
export function applyPatches(graph: CircuitGraph, patches: readonly GraphPatch[]): CircuitGraph {
  return patches.reduce((g, p) => applyPatch(g, p), graph);
}

// ─── Undo/Redo stack ──────────────────────────────────────────────────────────
export class UndoStack {
  private undoStack: Transaction[] = [];
  private redoStack: Transaction[] = [];

  push(tx: Transaction): void {
    this.undoStack.push(tx);
    this.redoStack = []; // invalidate redo on new action
    if (this.undoStack.length > 100) this.undoStack.shift();
  }

  canUndo(): boolean { return this.undoStack.length > 0; }
  canRedo(): boolean { return this.redoStack.length > 0; }

  undo(): Transaction | null {
    const tx = this.undoStack.pop();
    if (tx) this.redoStack.push(tx);
    return tx ?? null;
  }

  redo(): Transaction | null {
    const tx = this.redoStack.pop();
    if (tx) this.undoStack.push(tx);
    return tx ?? null;
  }
}
