// ─── Branded IDs ───────────────────────────────────────────────────────────────
declare const __brand: unique symbol;
type Brand<T, B> = T & { readonly [__brand]: B };

export type ComponentId = Brand<string, 'ComponentId'>;
export type PinId       = Brand<string, 'PinId'>;
export type NetId       = Brand<string, 'NetId'>;
export type WireId      = Brand<string, 'WireId'>;
export type JunctionId  = Brand<string, 'JunctionId'>;

export const mkComponentId = (id: string): ComponentId => id as ComponentId;
export const mkPinId       = (id: string): PinId       => id as PinId;
export const mkNetId       = (id: string): NetId       => id as NetId;
export const mkWireId      = (id: string): WireId      => id as WireId;
export const mkJunctionId  = (id: string): JunctionId  => id as JunctionId;

// ─── Geometry ─────────────────────────────────────────────────────────────────
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

// ─── Component Types ──────────────────────────────────────────────────────────
export type GateKind = 'AND' | 'OR' | 'NOT' | 'INPUT' | 'OUTPUT' | 'CLOCK';

export interface ComponentDef {
  readonly kind: GateKind;
  readonly width: number;
  readonly height: number;
  readonly inputs: readonly PinDef[];
  readonly outputs: readonly PinDef[];
}

export interface PinDef {
  readonly name: string;
  readonly offsetX: number;
  readonly offsetY: number;
}

// ─── Circuit Entities ─────────────────────────────────────────────────────────

export interface Component {
  readonly id: ComponentId;
  readonly kind: GateKind;
  readonly position: Vec2;
  readonly rotation: 0 | 90 | 180 | 270;
  readonly label?: string;
  readonly pinIds: readonly PinId[];
}

export interface Pin {
  readonly id: PinId;
  readonly componentId: ComponentId;
  readonly name: string;
  readonly direction: 'input' | 'output';
  readonly localOffset: Vec2;
  readonly netId: NetId | null;
}

export interface Net {
  readonly id: NetId;
  readonly pinIds: readonly PinId[];
  readonly wireIds: readonly WireId[];
  readonly junctionIds: readonly JunctionId[];
  readonly value: 0 | 1 | 'X';
}

/**
 * Wire with optional sticky pin anchors.
 * When fromPin/toPin are set, the wire visually tracks those pins
 * as components move. from/to are the last-snapped fallback coords.
 */
export interface Wire {
  readonly id: WireId;
  readonly netId: NetId;
  readonly from: Vec2;
  readonly to: Vec2;
  readonly fromPin: PinId | null;
  readonly toPin:   PinId | null;
  readonly color?:  string;
}

export interface Junction {
  readonly id: JunctionId;
  readonly netId: NetId;
  readonly position: Vec2;
}

// ─── Graph ────────────────────────────────────────────────────────────────────
export interface CircuitGraph {
  readonly components: Readonly<Record<ComponentId, Component>>;
  readonly pins:       Readonly<Record<PinId, Pin>>;
  readonly nets:       Readonly<Record<NetId, Net>>;
  readonly wires:      Readonly<Record<WireId, Wire>>;
  readonly junctions:  Readonly<Record<JunctionId, Junction>>;
  readonly componentOrder: readonly ComponentId[];
}

export const emptyGraph = (): CircuitGraph => ({
  components: {},
  pins: {},
  nets: {},
  wires: {},
  junctions: {},
  componentOrder: [],
});

// ─── Component Definitions ────────────────────────────────────────────────────
export const COMPONENT_DEFS: Record<GateKind, ComponentDef> = {
  AND: {
    kind: 'AND', width: 4, height: 3,
    inputs:  [{ name: 'A', offsetX: 0, offsetY: 0.5 }, { name: 'B', offsetX: 0, offsetY: 2.5 }],
    outputs: [{ name: 'Y', offsetX: 4, offsetY: 1.5 }],
  },
  OR: {
    kind: 'OR', width: 4, height: 3,
    inputs:  [{ name: 'A', offsetX: 0, offsetY: 0.5 }, { name: 'B', offsetX: 0, offsetY: 2.5 }],
    outputs: [{ name: 'Y', offsetX: 4, offsetY: 1.5 }],
  },
  NOT: {
    kind: 'NOT', width: 3, height: 2,
    inputs:  [{ name: 'A', offsetX: 0, offsetY: 1 }],
    outputs: [{ name: 'Y', offsetX: 3, offsetY: 1 }],
  },
  INPUT: {
    kind: 'INPUT', width: 2, height: 2,
    inputs:  [],
    outputs: [{ name: 'Q', offsetX: 2, offsetY: 1 }],
  },
  OUTPUT: {
    kind: 'OUTPUT', width: 2, height: 2,
    inputs:  [{ name: 'D', offsetX: 0, offsetY: 1 }],
    outputs: [],
  },
  CLOCK: {
    kind: 'CLOCK', width: 2, height: 2,
    inputs:  [],
    outputs: [{ name: 'Q', offsetX: 2, offsetY: 1 }],
  },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
export function pinWorldPos(graph: CircuitGraph, pinId: PinId): Vec2 | null {
  const pin  = graph.pins[pinId];
  if (!pin) return null;
  const comp = graph.components[pin.componentId];
  if (!comp) return null;
  return { x: comp.position.x + pin.localOffset.x, y: comp.position.y + pin.localOffset.y };
}

/** Resolve actual start/end of a wire, honouring sticky pins. */
export function wireEndpoints(graph: CircuitGraph, wire: Wire): { from: Vec2; to: Vec2 } {
  const from = wire.fromPin ? (pinWorldPos(graph, wire.fromPin) ?? wire.from) : wire.from;
  const to   = wire.toPin   ? (pinWorldPos(graph, wire.toPin)   ?? wire.to)   : wire.to;
  return { from, to };
}
