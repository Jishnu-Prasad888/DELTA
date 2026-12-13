// ─── src/model/netlist.ts ────────────────────────────────────────────────────
//
// A human-readable "netlist" format for Delta circuits.
//
// Instead of storing positions, pin IDs, wire coords, net IDs, etc., a netlist
// only captures what a human would write on a schematic:
//   • Which components exist and what they are
//   • What label each component has
//   • Which pins connect to which
//
// Auto-layout then places everything on the canvas with nice spacing.
//
// ─────────────────────────────────────────────────────────────────────────────
//
// FORMAT EXAMPLE (JSON):
//
// {
//   "version": 2,
//   "name": "NAND Example",
//   "components": [
//     { "kind": "INPUT",  "label": "A" },
//     { "kind": "INPUT",  "label": "B" },
//     { "kind": "AND",    "label": "AND1" },
//     { "kind": "NOT",    "label": "NOT1" },
//     { "kind": "OUTPUT", "label": "Q" }
//   ],
//   "connections": [
//     ["A.Q",    "AND1.A"],
//     ["B.Q",    "AND1.B"],
//     ["AND1.Y", "NOT1.A"],
//     ["NOT1.Y", "Q.D"]
//   ]
// }
//
// ─────────────────────────────────────────────────────────────────────────────

import {
  type CircuitGraph,
  type Component,
  type Pin,
  type Net,
  type Wire,
  type ComponentId,
  type PinId,
  type NetId,
  type WireId,
  type GateKind,
  type Vec2,
  emptyGraph,
  getComponentDef,
  mkComponentId,
  mkPinId,
  mkNetId,
  mkWireId,
  mkUnknown,
} from './types.ts';

// ─── Public types ─────────────────────────────────────────────────────────────

export interface SimpleComponent {
  /** Gate kind: AND, OR, NOT, INPUT, OUTPUT, CLOCK, or a custom kind */
  kind: string;
  /** Human label shown on the canvas, e.g. "A", "B", "Q", "AND1" */
  label: string;
}

/**
 * A connection is written as ["SrcLabel.pinName", "DstLabel.pinName"].
 * Either end may be omitted (null) to leave a pin unconnected.
 *
 * Example:
 *   ["A.Q", "AND1.A"]   → connects output pin Q of component "A" to input A of "AND1"
 */
export type SimpleConnection = [string, string];

export interface SimpleCircuit {
  version: 2;
  name?: string;
  components: SimpleComponent[];
  connections: SimpleConnection[];
}

// ─── Auto-layout constants ───────────────────────────────────────────────────

const COL_GAP  = 8;  // grid units between component columns
const ROW_GAP  = 4;  // grid units between components in the same column
const START_X  = 2;
const START_Y  = 2;

// ─── Serialize ────────────────────────────────────────────────────────────────

/**
 * Convert a live CircuitGraph into the simple netlist format.
 * Positions and internal IDs are thrown away — only labels and connections
 * are preserved.
 */
export function serializeNetlist(graph: CircuitGraph, name?: string): string {
  // Junctions only shape the drawing; a netlist connects pins directly.
  const parts = graph.componentOrder.filter(cid => graph.components[cid].kind !== 'JUNCTION');
  const components: SimpleComponent[] = parts.map(cid => {
    const comp = graph.components[cid];
    return { kind: comp.kind, label: comp.label ?? comp.kind };
  });

  // Build a map from pinId → "label.pinName" for quick lookup
  const pinRef = new Map<PinId, string>();
  for (const cid of parts) {
    const comp = graph.components[cid];
    const label = comp.label ?? comp.kind;
    for (const pid of comp.pinIds) {
      const pin = graph.pins[pid];
      if (pin) pinRef.set(pid, `${label}.${pin.name}`);
    }
  }

  // Each net with exactly 2 pins → one connection
  // Nets with more pins (T-junctions) become multiple pairwise connections
  const connections: SimpleConnection[] = [];
  const seen = new Set<NetId>();

  for (const cid of parts) {
    const comp = graph.components[cid];
    for (const pid of comp.pinIds) {
      const pin = graph.pins[pid];
      if (!pin?.netId || seen.has(pin.netId)) continue;
      seen.add(pin.netId);

      const net = graph.nets[pin.netId];
      if (!net) continue;

      // Collect all pin refs in this net
      const refs = net.pinIds.map(p => pinRef.get(p)).filter(Boolean) as string[];

      // Find the "output" end (direction === 'output') to put it first
      const outputRefs  = net.pinIds
        .filter(p => graph.pins[p]?.direction === 'output' && pinRef.has(p))
        .map(p => pinRef.get(p)).filter(Boolean) as string[];
      const inputRefs   = net.pinIds
        .filter(p => graph.pins[p]?.direction === 'input')
        .map(p => pinRef.get(p)).filter(Boolean) as string[];

      const fromList = outputRefs.length > 0 ? outputRefs : [refs[0]];
      const toList   = inputRefs.length  > 0 ? inputRefs  : refs.slice(1);

      // For a normal net: one output → one or more inputs
      const from = fromList[0];
      for (const to of toList) {
        connections.push([from, to]);
      }
    }
  }

  const netlist: SimpleCircuit = { version: 2, name, components, connections };
  return JSON.stringify(netlist, null, 2);
}

// ─── Deserialize ─────────────────────────────────────────────────────────────

/**
 * Parse a SimpleCircuit JSON string and build a full CircuitGraph with
 * automatically computed positions and all internal IDs generated fresh.
 *
 * Layout algorithm: Sugiyama-inspired column assignment.
 *   1. Build a DAG of components based on connections.
 *   2. Assign each component to a column (longest path from any input).
 *   3. Within each column, assign rows (order of appearance).
 *   4. Translate column/row numbers to grid coordinates.
 *   5. Generate wire coords from pin world positions.
 */
export function deserializeNetlist(json: string): CircuitGraph {
  const data = JSON.parse(json) as SimpleCircuit;
  if (data.version !== 2) throw new Error('Expected netlist version 2');

  // ── Step 1: register components ──────────────────────────────────────────

  const labelToKind = new Map<string, string>();
  for (const c of data.components) {
    labelToKind.set(c.label, c.kind);
  }

  // ── Step 2: build adjacency for layout ───────────────────────────────────

  // Map label → set of labels it sends signals TO
  const outEdges  = new Map<string, Set<string>>();
  // Map label → set of labels it receives signals FROM
  const inEdges   = new Map<string, Set<string>>();

  for (const c of data.components) {
    outEdges.set(c.label, new Set());
    inEdges.set(c.label,  new Set());
  }

  for (const [fromRef, toRef] of data.connections) {
    const fromLabel = fromRef.split('.')[0];
    const toLabel   = toRef.split('.')[0];
    outEdges.get(fromLabel)?.add(toLabel);
    inEdges.get(toLabel)?.add(fromLabel);
  }

  // ── Step 3: column assignment (longest path DAG) ─────────────────────────

  const colOf = new Map<string, number>();
  const allLabels = data.components.map(c => c.label);

  // Topological sort (Kahn's algorithm, ignoring back-edges for cycles)
  const indegree = new Map<string, number>();
  for (const lbl of allLabels) indegree.set(lbl, inEdges.get(lbl)!.size);

  const queue: string[] = allLabels.filter(l => indegree.get(l) === 0);
  for (const l of queue) colOf.set(l, 0);
  const topoOrder: string[] = [];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    topoOrder.push(cur);
    for (const next of (outEdges.get(cur) ?? [])) {
      const d = (indegree.get(next) ?? 1) - 1;
      indegree.set(next, d);
      const newCol = Math.max(colOf.get(next) ?? 0, (colOf.get(cur) ?? 0) + 1);
      colOf.set(next, newCol);
      if (d === 0) queue.push(next);
    }
  }

  // Any components not reached (e.g. in a cycle) get appended at the end
  for (const lbl of allLabels) {
    if (!colOf.has(lbl)) colOf.set(lbl, (Math.max(0, ...colOf.values()) + 1));
  }

  // ── Step 4: row assignment (order within each column) ────────────────────

  const colGroups = new Map<number, string[]>();
  for (const [lbl, col] of colOf) {
    if (!colGroups.has(col)) colGroups.set(col, []);
    colGroups.get(col)!.push(lbl);
  }

  // Sort each column to minimise wire crossings (naive: keep declaration order)
  const labelOrder = new Map<string, number>(allLabels.map((l, i) => [l, i]));
  for (const group of colGroups.values()) {
    group.sort((a, b) => (labelOrder.get(a) ?? 0) - (labelOrder.get(b) ?? 0));
  }

  // ── Step 5: compute pixel positions ──────────────────────────────────────

  // First pass: figure out column widths (widest component in each col)
  const colWidth = new Map<number, number>();
  for (const [col, lbls] of colGroups) {
    let maxW = 0;
    for (const lbl of lbls) {
      const kind = labelToKind.get(lbl) ?? 'AND';
      const def  = getComponentDef(kind as GateKind);
      maxW = Math.max(maxW, def?.width ?? 4);
    }
    colWidth.set(col, maxW);
  }

  // Column x-positions (cumulative)
  const colX = new Map<number, number>();
  let curX = START_X;
  for (let c = 0; c <= Math.max(...colGroups.keys()); c++) {
    colX.set(c, curX);
    curX += (colWidth.get(c) ?? 4) + COL_GAP;
  }

  // Position per label
  const labelPos = new Map<string, Vec2>();
  for (const [col, lbls] of colGroups) {
    let curY = START_Y;
    for (const lbl of lbls) {
      const kind   = labelToKind.get(lbl) ?? 'AND';
      const def    = getComponentDef(kind as GateKind);
      const height = def?.height ?? 3;
      labelPos.set(lbl, { x: colX.get(col)!, y: curY });
      curY += height + ROW_GAP;
    }
  }

  // ── Step 6: build the CircuitGraph ───────────────────────────────────────

  let graph: CircuitGraph = emptyGraph();

  // Create components and their pins
  const labelToCompId  = new Map<string, ComponentId>();
  const pinKey         = new Map<string, PinId>(); // "label.pinName" → PinId

  // Dedicated monotonic counters — never derived from collection sizes,
  // because .size hasn't been updated yet during the .map() call.
  let compCounter = 0;
  let pinCounter  = 0;

  for (const c of data.components) {
    const kind   = c.kind as GateKind;
    const def    = getComponentDef(kind);
    if (!def) throw new Error(`Unknown component kind: ${kind}`);

    const cid    = mkComponentId(`c_${++compCounter}_${c.label.replace(/\W/g, '_')}`);
    const pos    = labelPos.get(c.label) ?? { x: START_X, y: START_Y };
    const allPinDefs = [...def.inputs, ...def.outputs];

    const pins: Pin[] = allPinDefs.map((pd, i) => {
      const pid = mkPinId(`p_${++pinCounter}`); // ← increments for EVERY pin
      const dir = i < def.inputs.length ? 'input' : 'output';
      return {
        id:          pid,
        componentId: cid,
        name:        pd.name,
        direction:   dir,
        localOffset: { x: pd.offsetX, y: pd.offsetY },
        netId:       null,
      } satisfies Pin;
    });

    const comp: Component = {
      id:       cid,
      kind,
      position: pos,
      rotation: 0,
      label:    c.label,
      pinIds:   pins.map(p => p.id),
    };

    const pinMap: Record<string, Pin> = {};
    for (const p of pins) {
      pinMap[p.id]         = p;
      pinKey.set(`${c.label}.${p.name}`, p.id);
    }

    labelToCompId.set(c.label, cid);
    graph = {
      ...graph,
      components: { ...graph.components, [cid]: comp } as CircuitGraph['components'],
      pins:       { ...graph.pins, ...pinMap }          as CircuitGraph['pins'],
      componentOrder: [...graph.componentOrder, cid],
    };
  }

  // ── Step 7: connect pins via nets and wires ───────────────────────────────
  //
  // We group connections by their net (pins that transitively share a signal).
  // Union-Find makes this easy.

  const parent = new Map<string, string>();
  const find = (x: string): string => {
    if (parent.get(x) !== x) parent.set(x, find(parent.get(x)!));
    return parent.get(x)!;
  };
  const union = (a: string, b: string) => {
    parent.set(find(a), find(b));
  };

  // Initialise: every pin is its own root
  for (const [key] of pinKey) parent.set(key, key);

  for (const [fromRef, toRef] of data.connections) {
    if (pinKey.has(fromRef) && pinKey.has(toRef)) {
      union(fromRef, toRef);
    }
  }

  // Group by root → net
  const netGroups = new Map<string, string[]>();
  for (const [key] of pinKey) {
    const root = find(key);
    if (!netGroups.has(root)) netGroups.set(root, []);
    netGroups.get(root)!.push(key);
  }

  let netCounter  = 0;
  let wireCounter = 0;

  for (const [, members] of netGroups) {
    if (members.length < 2) continue; // unconnected pin, skip

    const netId = mkNetId(`n_${++netCounter}`);
    const pinIds: PinId[] = members.map(m => pinKey.get(m)!);

    // Update each pin's netId
    const updatedPins = { ...graph.pins } as Record<string, Pin>;
    for (const pid of pinIds) {
      updatedPins[pid] = { ...updatedPins[pid], netId };
    }

    // Build wires: find the output pin (source) and draw wires to each input
    const outputPins = pinIds.filter(pid => updatedPins[pid]?.direction === 'output');
    const inputPins  = pinIds.filter(pid => updatedPins[pid]?.direction === 'input');

    const srcPin = outputPins[0]; // use first output as source
    const wireIds: WireId[] = [];
    const newWires: Record<string, Wire> = {};

    const targets = srcPin ? inputPins : pinIds.slice(1);
    const source  = srcPin ?? pinIds[0];

    const srcComp   = graph.components[updatedPins[source]?.componentId];
    const srcOffset = updatedPins[source]?.localOffset ?? { x: 0, y: 0 };
    const srcWorld: Vec2 = {
      x: (srcComp?.position.x ?? 0) + srcOffset.x,
      y: (srcComp?.position.y ?? 0) + srcOffset.y,
    };

    for (const tgtPid of targets) {
      const wid     = mkWireId(`w_${++wireCounter}`);
      const tgtComp   = graph.components[updatedPins[tgtPid]?.componentId];
      const tgtOffset = updatedPins[tgtPid]?.localOffset ?? { x: 0, y: 0 };
      const tgtWorld: Vec2 = {
        x: (tgtComp?.position.x ?? 0) + tgtOffset.x,
        y: (tgtComp?.position.y ?? 0) + tgtOffset.y,
      };

      const wire: Wire = {
        id:      wid,
        netId,
        from:    srcWorld,
        to:      tgtWorld,
        fromPin: source,
        toPin:   tgtPid,
      };
      newWires[wid] = wire;
      wireIds.push(wid);
    }

    const net: Net = {
      id:          netId,
      pinIds,
      wireIds,
      junctionIds: [],
      value:       mkUnknown(1),
    };

    graph = {
      ...graph,
      pins:  updatedPins as CircuitGraph['pins'],
      nets:  { ...graph.nets, [netId]: net }  as CircuitGraph['nets'],
      wires: { ...graph.wires, ...newWires }   as CircuitGraph['wires'],
    };
  }

  return graph;
}

// ─── Detect format ────────────────────────────────────────────────────────────

/** Returns true if the JSON string looks like a SimpleCircuit (v2), false for v1. */
export function isNetlistFormat(json: string): boolean {
  try {
    const raw = JSON.parse(json);
    return raw?.version === 2;
  } catch {
    return false;
  }
}
