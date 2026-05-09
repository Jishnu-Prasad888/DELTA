import {
  type CircuitGraph, type Component, type Pin, type Net, type Wire, type Junction,
  type ComponentId, type PinId, type NetId, type WireId, type JunctionId,
  type GateKind, type Vec2,
  COMPONENT_DEFS, emptyGraph,
} from './types';
import { genComponentId, genPinId, genNetId, genWireId, genJunctionId } from './ids';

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

  let label: string | undefined;
  if (kind === 'INPUT') {
    let max = 0;
    for (const id in graph.components) {
      const c = graph.components[id as ComponentId];
      if (c.kind === 'INPUT' && c.label?.startsWith('IN ')) {
        const num = parseInt(c.label.slice(3), 10);
        if (!isNaN(num) && num > max) max = num;
      }
    }
    label = `IN ${max + 1}`;
  } else if (kind === 'OUTPUT') {
    let max = 0;
    for (const id in graph.components) {
      const c = graph.components[id as ComponentId];
      if (c.kind === 'OUTPUT' && c.label?.startsWith('OP ')) {
        const num = parseInt(c.label.slice(3), 10);
        if (!isNaN(num) && num > max) max = num;
      }
    }
    label = `OP ${max + 1}`;
  }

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
  const net: Net = { id: netId, pinIds: [pinAId, pinBId], wireIds: [], junctionIds: [], value: 'X' };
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
    net = { id: netId, pinIds: [], wireIds: [], junctionIds: [], value: 'X' };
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
export function splitWire(graph: CircuitGraph, wireId: WireId, splitPoint: Vec2): CircuitGraph {
  const wire = graph.wires[wireId];
  if (!wire) return graph;
  const net = graph.nets[wire.netId];
  if (!net) return graph;

  const jId  = genJunctionId();
  const wId1 = genWireId();
  const wId2 = genWireId();

  const junction: Junction = { id: jId, netId: wire.netId, position: splitPoint };
  // Split breaks pin anchors – first half keeps fromPin, second keeps toPin
  const wire1: Wire = { id: wId1, netId: wire.netId, from: wire.from, to: splitPoint, fromPin: wire.fromPin, toPin: null, color: wire.color };
  const wire2: Wire = { id: wId2, netId: wire.netId, from: splitPoint, to: wire.to,   fromPin: null, toPin: wire.toPin, color: wire.color };

  const updatedNet: Net = {
    ...net,
    wireIds: [...net.wireIds.filter(id => id !== wireId), wId1, wId2],
    junctionIds: [...net.junctionIds, jId],
  };

  const wires = omitKey({ ...graph.wires, [wId1]: wire1, [wId2]: wire2 } as Record<string, Wire>, wireId);

  return {
    ...graph,
    wires: wires as CircuitGraph['wires'],
    nets: { ...graph.nets, [wire.netId]: updatedNet } as CircuitGraph['nets'],
    junctions: { ...graph.junctions, [jId]: junction } as CircuitGraph['junctions'],
  };
}

export { emptyGraph };
