import {
  type CircuitGraph, type Component, type Pin, type Net, type Wire, type Junction,
  type ComponentId, type PinId, type NetId, type WireId, type JunctionId,
  type GateKind, type Vec2,
  COMPONENT_DEFS, emptyGraph, mkUnknown,
} from './types.ts';
import { genComponentId, genPinId, genNetId, genWireId, genJunctionId } from './ids.ts';

export type IoComponent = Component & { readonly kind: 'INPUT' | 'OUTPUT' };

export interface IoNameIssues {
  readonly missingCount: number;
  readonly duplicateNames: readonly string[];
}

export function isIoComponent(component: Component | undefined): component is IoComponent {
  return component?.kind === 'INPUT' || component?.kind === 'OUTPUT';
}

function canonicalizeIoName(name: string | undefined): { label: string; key: string } {
  const label = name?.trim() ?? '';
  return { label, key: label.toLowerCase() };
}

function omitKey<T>(obj: Record<string, T>, key: string): Record<string, T> {
  const next = { ...obj };
  delete next[key];
  return next;
}

// ─── addComponent ─────────────────────────────────────────────────────────────
export function addComponent(
  graph: CircuitGraph,
  kind: GateKind,
  position: Vec2,
): { graph: CircuitGraph; componentId: ComponentId } {
  const def = COMPONENT_DEFS[kind];
  const componentId = genComponentId();
  const allPinDefs = [...def.inputs, ...def.outputs];

  const newPins: Pin[] = allPinDefs.map((pd, i) => ({
    id: genPinId(),
    componentId,
    name: pd.name,
    direction: i < def.inputs.length ? 'input' : 'output',
    localOffset: { x: pd.offsetX, y: pd.offsetY },
    netId: null,
  }));

  let prefix = kind as string;
  if (kind === 'INPUT') prefix = 'IN';
  else if (kind === 'OUTPUT') prefix = 'OP';
  const ioKind = kind === 'INPUT' || kind === 'OUTPUT';
  const normalizedPrefix = prefix.toLowerCase();

  let max = 0;
  for (const id in graph.components) {
    const c = graph.components[id as ComponentId];
    const sharesNameScope = ioKind ? isIoComponent(c) : c.kind === kind;
    const existingLabel = c.label?.trim();
    const hasMatchingPrefix = ioKind
      ? existingLabel?.toLowerCase().startsWith(`${normalizedPrefix} `)
      : existingLabel?.startsWith(`${prefix} `);
    if (sharesNameScope && hasMatchingPrefix && existingLabel) {
      const num = parseInt(existingLabel.slice(prefix.length + 1), 10);
      if (!isNaN(num) && num > max) max = num;
    }
  }
  const label = `${prefix} ${max + 1}`;

  const component: Component = {
    id: componentId, kind, position, rotation: 0,
    pinIds: newPins.map(p => p.id),
    ...(label ? { label } : {}),
  };

  const newPinMap: Record<string, Pin> = {};
  for (const p of newPins) newPinMap[p.id] = p;

  return {
    componentId,
    graph: {
      ...graph,
      components: { ...graph.components, [componentId]: component } as CircuitGraph['components'],
      pins: { ...graph.pins, ...newPinMap } as CircuitGraph['pins'],
      componentOrder: [...graph.componentOrder, componentId],
    },
  };
}

export function renameIoComponent(
  graph: CircuitGraph,
  componentId: ComponentId,
  name: string,
): { graph: CircuitGraph; error: string | null } {
  const component = graph.components[componentId];
  if (!isIoComponent(component)) {
    return { graph, error: 'Only inputs and outputs can be renamed.' };
  }

  const { label, key } = canonicalizeIoName(name);
  if (!label) return { graph, error: 'Name is required.' };

  const duplicate = Object.values(graph.components).some(other =>
    other.id !== componentId &&
    isIoComponent(other) &&
    canonicalizeIoName(other.label).key === key
  );
  if (duplicate) {
    return { graph, error: `An input or output named "${label}" already exists.` };
  }

  if (component.label === label) return { graph, error: null };

  return {
    error: null,
    graph: {
      ...graph,
      components: {
        ...graph.components,
        [componentId]: { ...component, label },
      },
    },
  };
}

export function getIoNameIssues(graph: CircuitGraph): IoNameIssues {
  const names = new Map<string, { name: string; count: number }>();
  let missingCount = 0;

  for (const component of Object.values(graph.components)) {
    if (!isIoComponent(component)) continue;
    const { label, key } = canonicalizeIoName(component.label);
    if (!key) {
      missingCount++;
      continue;
    }

    const current = names.get(key);
    names.set(key, {
      name: current?.name ?? label,
      count: (current?.count ?? 0) + 1,
    });
  }

  return {
    missingCount,
    duplicateNames: Array.from(names.values())
      .filter(({ count }) => count > 1)
      .map(({ name }) => name),
  };
}

export function preserveComponentLayout(graph: CircuitGraph, previous: CircuitGraph): CircuitGraph {
  const previousByLabel = new Map<string, Component>();
  for (const component of Object.values(previous.components)) {
    if (component.label) previousByLabel.set(component.label, component);
  }

  let changed = false;
  const components = { ...graph.components } as Record<ComponentId, Component>;
  for (const component of Object.values(graph.components)) {
    const prior = component.label ? previousByLabel.get(component.label) : undefined;
    if (!prior) continue;
    if (
      component.position.x === prior.position.x &&
      component.position.y === prior.position.y &&
      component.rotation === prior.rotation
    ) continue;

    components[component.id] = {
      ...component,
      position: prior.position,
      rotation: prior.rotation,
    };
    changed = true;
  }

  return changed ? { ...graph, components } : graph;
}

// ─── removeComponent ──────────────────────────────────────────────────────────
export function removeComponent(graph: CircuitGraph, componentId: ComponentId): CircuitGraph {
  const comp = graph.components[componentId];
  if (!comp) return graph;

  let g = graph;
  for (const pinId of comp.pinIds) {
    const pin = g.pins[pinId];
    if (pin?.netId) g = disconnectPinFromNet(g, pinId, pin.netId);
    const pins = omitKey(g.pins as Record<string, Pin>, pinId);
    g = { ...g, pins: pins as CircuitGraph['pins'] };
  }

  const components = omitKey(g.components as Record<string, Component>, componentId);
  return {
    ...g,
    components: components as CircuitGraph['components'],
    componentOrder: g.componentOrder.filter(id => id !== componentId),
  };
}

// ─── removeWires ──────────────────────────────────────────────────────────────
/**
 * Deletes wires and breaks the connections they made. Pins stay joined only
 * while some chain of remaining wires still links them.
 */
export function removeWires(graph: CircuitGraph, wireIds: Iterable<WireId>): CircuitGraph {
  const removed = new Set([...wireIds].filter((id) => graph.wires[id]));
  if (removed.size === 0) return graph;

  const wires = { ...graph.wires } as Record<string, Wire>;
  const pins = { ...graph.pins } as Record<string, Pin>;
  const nets = { ...graph.nets } as Record<string, Net>;
  const unplugged = new Set<PinId>();
  const affected = new Set<NetId>();
  for (const id of removed) {
    const wire = graph.wires[id];
    affected.add(wire.netId);
    if (wire.fromPin) unplugged.add(wire.fromPin);
    if (wire.toPin) unplugged.add(wire.toPin);
    delete wires[id];
  }

  for (const netId of affected) {
    const net = graph.nets[netId];
    if (!net) continue;

    // Group the remaining wires by shared ends: a pin, or else a bare point.
    const parent = new Map<string, string>();
    const find = (key: string): string => {
      const up = parent.get(key) ?? key;
      return up === key ? key : find(up);
    };
    const ends = (w: Wire) => [w.fromPin ?? `${w.from.x},${w.from.y}`, w.toPin ?? `${w.to.x},${w.to.y}`];
    const rest = net.wireIds.filter((id) => wires[id]);
    for (const id of rest) {
      const [a, b] = ends(wires[id]).map(find);
      if (a !== b) parent.set(a, b);
    }

    const groups = new Map<string, { wireIds: WireId[]; pinIds: PinId[] }>();
    for (const id of rest) {
      const root = find(ends(wires[id])[0]);
      if (!groups.has(root)) groups.set(root, { wireIds: [], pinIds: [] });
      groups.get(root)!.wireIds.push(id);
    }
    const wireless: PinId[] = [];
    for (const pinId of net.pinIds) {
      const group = groups.get(find(pinId));
      if (group) group.pinIds.push(pinId);
      // A pin that never had a wire here keeps its connection.
      else if (!unplugged.has(pinId)) wireless.push(pinId);
      else if (pins[pinId]) pins[pinId] = { ...pins[pinId], netId: null };
    }

    const parts = [...groups.values()];
    if (wireless.length) {
      if (parts.length) parts[0].pinIds.push(...wireless);
      else parts.push({ wireIds: [], pinIds: wireless });
    }
    delete nets[netId];
    parts.forEach((part, i) => {
      const id = i === 0 ? netId : genNetId();
      nets[id] = { ...net, id, ...part, junctionIds: i === 0 ? net.junctionIds : [] };
      for (const pinId of part.pinIds) if (pins[pinId]) pins[pinId] = { ...pins[pinId], netId: id };
      for (const wireId of part.wireIds) wires[wireId] = { ...wires[wireId], netId: id };
    });
  }

  let result: CircuitGraph = {
    ...graph,
    wires: wires as CircuitGraph['wires'],
    pins: pins as CircuitGraph['pins'],
    nets: nets as CircuitGraph['nets'],
  };
  // A branch point with no wires left is an invisible leftover.
  const used = new Set(Object.values(wires).flatMap((w) => [w.fromPin, w.toPin]));
  for (const pinId of unplugged) {
    const component = result.components[result.pins[pinId]?.componentId];
    if (component?.kind === 'JUNCTION' && !used.has(pinId)) result = removeComponent(result, component.id);
  }
  return result;
}

// ─── connectPins ──────────────────────────────────────────────────────────────
export function connectPins(graph: CircuitGraph, pinAId: PinId, pinBId: PinId): CircuitGraph {
  const pinA = graph.pins[pinAId];
  const pinB = graph.pins[pinBId];
  if (!pinA || !pinB) return graph;
  if (pinA.netId && pinA.netId === pinB.netId) return graph;
  if (pinA.netId && pinB.netId) return mergeNets(graph, pinA.netId, pinB.netId);
  if (pinA.netId) return addPinToNet(graph, pinBId, pinA.netId);
  if (pinB.netId) return addPinToNet(graph, pinAId, pinB.netId);

  const netId = genNetId();
  const net: Net = { id: netId, pinIds: [pinAId, pinBId], wireIds: [], junctionIds: [], value: mkUnknown(1) };
  return {
    ...graph,
    nets: { ...graph.nets, [netId]: net } as CircuitGraph['nets'],
    pins: {
      ...graph.pins,
      [pinAId]: { ...pinA, netId },
      [pinBId]: { ...pinB, netId },
    } as CircuitGraph['pins'],
  };
}

function addPinToNet(g: CircuitGraph, pinId: PinId, netId: NetId): CircuitGraph {
  const net = g.nets[netId];
  const pin = g.pins[pinId];
  if (!net || !pin) return g;
  return {
    ...g,
    nets: { ...g.nets, [netId]: { ...net, pinIds: [...net.pinIds, pinId] } } as CircuitGraph['nets'],
    pins: { ...g.pins, [pinId]: { ...pin, netId } } as CircuitGraph['pins'],
  };
}

function mergeNets(g: CircuitGraph, keepId: NetId, mergeId: NetId): CircuitGraph {
  const keep = g.nets[keepId];
  const merge = g.nets[mergeId];
  if (!keep || !merge) return g;

  const merged: Net = {
    ...keep,
    pinIds: [...keep.pinIds, ...merge.pinIds],
    wireIds: [...keep.wireIds, ...merge.wireIds],
    junctionIds: [...keep.junctionIds, ...merge.junctionIds],
  };

  const updatedPins = { ...g.pins } as Record<string, Pin>;
  for (const pid of merge.pinIds) updatedPins[pid] = { ...updatedPins[pid], netId: keepId };
  const updatedWires = { ...g.wires } as Record<string, Wire>;
  for (const wid of merge.wireIds) updatedWires[wid] = { ...updatedWires[wid], netId: keepId };

  const nets = omitKey({ ...g.nets, [keepId]: merged } as Record<string, Net>, mergeId);
  return {
    ...g,
    nets: nets as CircuitGraph['nets'],
    pins: updatedPins as CircuitGraph['pins'],
    wires: updatedWires as CircuitGraph['wires'],
  };
}

function disconnectPinFromNet(g: CircuitGraph, pinId: PinId, netId: NetId): CircuitGraph {
  const net = g.nets[netId];
  if (!net) return g;
  const pinIds = net.pinIds.filter(id => id !== pinId);
  const updatedPin = { ...g.pins[pinId], netId: null };

  if (pinIds.length === 0) {
    let ng = g;
    for (const wid of net.wireIds) {
      const wires = omitKey(ng.wires as Record<string, Wire>, wid);
      ng = { ...ng, wires: wires as CircuitGraph['wires'] };
    }
    for (const jid of net.junctionIds) {
      const junctions = omitKey(ng.junctions as Record<string, Junction>, jid);
      ng = { ...ng, junctions: junctions as CircuitGraph['junctions'] };
    }
    const nets = omitKey(ng.nets as Record<string, Net>, netId);
    return { ...ng, nets: nets as CircuitGraph['nets'], pins: { ...ng.pins, [pinId]: updatedPin } as CircuitGraph['pins'] };
  }

  return {
    ...g,
    nets: { ...g.nets, [netId]: { ...net, pinIds } } as CircuitGraph['nets'],
    pins: { ...g.pins, [pinId]: updatedPin } as CircuitGraph['pins'],
  };
}

// ─── addWireToNet (free-draw, no pin anchors) ─────────────────────────────────
export function addWireToNet(
  graph: CircuitGraph,
  netId: NetId,
  from: Vec2,
  to: Vec2,
  fromPin?: PinId,
  toPin?: PinId,
  color?: string,
): { graph: CircuitGraph; wireId: WireId } {
  let net = graph.nets[netId];
  if (!net) {
    net = { id: netId, pinIds: [], wireIds: [], junctionIds: [], value: mkUnknown(1) };
  }
  const wireId = genWireId();
  const wire: Wire = {
    id: wireId, netId, from, to,
    fromPin: fromPin ?? null,
    toPin:   toPin   ?? null,
    color,
  };
  return {
    wireId,
    graph: {
      ...graph,
      nets: { ...graph.nets, [netId]: { ...net, wireIds: [...net.wireIds, wireId] } } as CircuitGraph['nets'],
      wires: { ...graph.wires, [wireId]: wire } as CircuitGraph['wires'],
    },
  };
}

// ─── connectPinsWithWire – sticky pin-to-pin wire ────────────────────────────
export function connectPinsWithWire(
  graph: CircuitGraph,
  fromPinId: PinId,
  toPinId: PinId,
): CircuitGraph {
  // First ensure the two pins are on the same net
  let g = connectPins(graph, fromPinId, toPinId);

  const pin = g.pins[fromPinId];
  if (!pin?.netId) return g;
  const netId = pin.netId;

  // Compute current positions for the stored from/to
  const comp1 = g.components[g.pins[fromPinId].componentId];
  const comp2 = g.components[g.pins[toPinId].componentId];
  const offset1 = g.pins[fromPinId].localOffset;
  const offset2 = g.pins[toPinId].localOffset;

  const from: Vec2 = { x: comp1.position.x + offset1.x, y: comp1.position.y + offset1.y };
  const to:   Vec2 = { x: comp2.position.x + offset2.x, y: comp2.position.y + offset2.y };

  const result = addWireToNet(g, netId, from, to, fromPinId, toPinId);
  return result.graph;
}

// ─── splitWire ────────────────────────────────────────────────────────────────
export function splitWire(graph: CircuitGraph, wireId: WireId, splitPoint: Vec2): { graph: CircuitGraph; junctionPinId: PinId } {
  const wire = graph.wires[wireId];
  if (!wire) return { graph, junctionPinId: '' as PinId };
  const net = graph.nets[wire.netId];
  if (!net) return { graph, junctionPinId: '' as PinId };

  const wId1 = genWireId();
  const wId2 = genWireId();

  // Create JUNCTION component
  const addRes = addComponent(graph, 'JUNCTION', splitPoint);
  let g = addRes.graph;
  const jCompId = addRes.componentId;
  const jComp = g.components[jCompId];
  const jPinId = jComp.pinIds[0];

  // Add the pin to the net
  g = addPinToNet(g, jPinId, wire.netId);

  const wire1: Wire = { id: wId1, netId: wire.netId, from: wire.from, to: splitPoint, fromPin: wire.fromPin, toPin: jPinId, color: wire.color };
  const wire2: Wire = { id: wId2, netId: wire.netId, from: splitPoint, to: wire.to,   fromPin: jPinId, toPin: wire.toPin, color: wire.color };

  const updatedNet: Net = {
    ...g.nets[wire.netId],
    wireIds: [...g.nets[wire.netId].wireIds.filter(id => id !== wireId), wId1, wId2],
  };

  const wires = omitKey({ ...g.wires, [wId1]: wire1, [wId2]: wire2 } as Record<string, Wire>, wireId);

  return {
    graph: {
      ...g,
      wires: wires as CircuitGraph['wires'],
      nets: { ...g.nets, [wire.netId]: updatedNet } as CircuitGraph['nets'],
    },
    junctionPinId: jPinId,
  };
}

export { emptyGraph };
