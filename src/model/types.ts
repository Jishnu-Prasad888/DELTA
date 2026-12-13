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
export type BuiltinGateKind = 'AND' | 'OR' | 'NOT' | 'INPUT' | 'OUTPUT' | 'CLOCK' | 'JUNCTION';
export type GateKind = BuiltinGateKind | string; // string allows custom component kinds

export interface ComponentDef {
  readonly kind: GateKind;
  readonly width: number;
  readonly height: number;
  readonly inputs: readonly PinDef[];
  readonly outputs: readonly PinDef[];
  readonly custom?: boolean;
  readonly library?: boolean;
  readonly truthTable?: TruthTableRow[];
  readonly description?: string;
  readonly group?: string;
  readonly sequential?: boolean;
  readonly edge?: 'rising' | 'falling' | 'level-high' | 'level-low';
  readonly clockIndex?: number; // which input pin is the clock (default 0)
}

export interface PinDef {
  readonly name: string;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
}

export type LogicBit = 0 | 1;
export type LogicBitX = LogicBit | 'X';

export interface TruthTableRow {
  inputs: LogicBitX[];
  outputs: LogicBitX[];
}

export interface SignalValue {
  readonly width: number;
  readonly value: number;
  readonly unknown: boolean;
}

// ─── Circuit Entities ─────────────────────────────────────────────────────────

export interface Component {
  readonly id: ComponentId;
  readonly kind: GateKind;
  readonly position: Vec2;
  readonly rotation: 0 | 90 | 180 | 270;
  readonly label?: string;
  readonly color?: string;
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
  readonly value: SignalValue;
}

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

// ─── Built-in component definitions ──────────────────────────────────────────
export const BUILTIN_COMPONENT_DEFS: Record<BuiltinGateKind, ComponentDef> = {
  AND: {
    kind: 'AND', width: 4, height: 3,
    inputs:  [{ name: 'A', offsetX: 0, offsetY: 0.5, width: 1 }, { name: 'B', offsetX: 0, offsetY: 2.5, width: 1 }],
    outputs: [{ name: 'Y', offsetX: 4, offsetY: 1.5, width: 1 }],
    group: 'Gates',
  },
  OR: {
    kind: 'OR', width: 4, height: 3,
    inputs:  [{ name: 'A', offsetX: 0, offsetY: 0.5, width: 1 }, { name: 'B', offsetX: 0, offsetY: 2.5, width: 1 }],
    outputs: [{ name: 'Y', offsetX: 4, offsetY: 1.5, width: 1 }],
    group: 'Gates',
  },
  NOT: {
    kind: 'NOT', width: 3, height: 2,
    inputs:  [{ name: 'A', offsetX: 0, offsetY: 1, width: 1 }],
    outputs: [{ name: 'Y', offsetX: 3, offsetY: 1, width: 1 }],
    group: 'Gates',
  },
  INPUT: {
    kind: 'INPUT', width: 2, height: 2,
    inputs:  [],
    outputs: [{ name: 'Q', offsetX: 2, offsetY: 1, width: 1 }],
    group: 'I/O',
  },
  OUTPUT: {
    kind: 'OUTPUT', width: 2, height: 2,
    inputs:  [{ name: 'D', offsetX: 0, offsetY: 1, width: 1 }],
    outputs: [],
    group: 'I/O',
  },
  CLOCK: {
    kind: 'CLOCK', width: 2, height: 2,
    inputs:  [],
    outputs: [{ name: 'Q', offsetX: 2, offsetY: 1, width: 1 }],
    group: 'Clock',
  },
  JUNCTION: {
    kind: 'JUNCTION', width: 0.5, height: 0.5,
    inputs:  [],
    outputs: [{ name: '', offsetX: 0, offsetY: 0, width: 1 }],
    group: 'Misc',
  },
};

// ─── Custom component registry (mutable, session-local) ──────────────────────
const _customDefs: Record<string, ComponentDef> = {};

const _customListeners = new Set<() => void>();

/** Calls `listener` whenever a custom component is added or removed. */
export function onCustomComponentsChanged(listener: () => void): () => void {
  _customListeners.add(listener);
  return () => { _customListeners.delete(listener); };
}

export function registerCustomComponent(def: ComponentDef): void {
  _customDefs[def.kind] = def;
  _customListeners.forEach(listener => listener());
}

export function unregisterCustomComponent(kind: string): void {
  delete _customDefs[kind];
  _customListeners.forEach(listener => listener());
}

export function getCustomComponentDefs(): Record<string, ComponentDef> {
  return { ..._customDefs };
}

export function getComponentDef(kind: GateKind): ComponentDef | undefined {
  return (BUILTIN_COMPONENT_DEFS as Record<string, ComponentDef>)[kind] ?? _customDefs[kind];
}

// Legacy compatibility - COMPONENT_DEFS now includes dynamic lookups
export const COMPONENT_DEFS = new Proxy({} as Record<GateKind, ComponentDef>, {
  get(_target, prop: string) {
    return getComponentDef(prop);
  },
  has(_target, prop: string) {
    return !!(BUILTIN_COMPONENT_DEFS as Record<string, ComponentDef>)[prop] || !!_customDefs[prop];
  },
});

// ─── Helpers ──────────────────────────────────────────────────────────────────
export function pinWorldPos(graph: CircuitGraph, pinId: PinId): Vec2 | null {
  const pin  = graph.pins[pinId];
  if (!pin) return null;
  const comp = graph.components[pin.componentId];
  if (!comp) return null;
  return { x: comp.position.x + pin.localOffset.x, y: comp.position.y + pin.localOffset.y };
}

export function wireEndpoints(graph: CircuitGraph, wire: Wire): { from: Vec2; to: Vec2 } {
  const from = wire.fromPin ? (pinWorldPos(graph, wire.fromPin) ?? wire.from) : wire.from;
  const to   = wire.toPin   ? (pinWorldPos(graph, wire.toPin)   ?? wire.to)   : wire.to;
  return { from, to };
}

// ─── Layout helper for custom components ────────────────────────────────────
export function buildCustomComponentDef(
  kind: string,
  inputNames: string[],
  outputNames: string[],
  truthTable: TruthTableRow[],
  description?: string,
  group?: string,
): ComponentDef {
  const numIn  = inputNames.length;
  const numOut = outputNames.length;
  const height = Math.max(numIn, numOut, 2);
  const width  = 4;

  const inputSpacing  = height / (numIn + 1);
  const outputSpacing = height / (numOut + 1);

  const inputs: PinDef[] = inputNames.map((name, i) => ({
    name,
    offsetX: 0,
    offsetY: (i + 1) * inputSpacing,
    width: 1,
  }));

  const outputs: PinDef[] = outputNames.map((name, i) => ({
    name,
    offsetX: width,
    offsetY: (i + 1) * outputSpacing,
    width: 1,
  }));

  return { kind, width, height, inputs, outputs, custom: true, truthTable, description, group };
}

// ─── Signal helpers ───────────────────────────────────────────────────────────

export function mkUnknown(width = 1): SignalValue {
  return { width, value: 0, unknown: true };
}

export function mkBit(val: LogicBit, width = 1): SignalValue {
  const masked = val & 1;
  return { width, value: masked, unknown: false };
}

export function signalEquals(a: SignalValue, b: SignalValue): boolean {
  return a.width === b.width && a.unknown === b.unknown && a.value === b.value;
}

export function signalToBit(val: SignalValue): LogicBitX {
  if (val.unknown) return 'X';
  return ((val.value & 1) === 1 ? 1 : 0) as LogicBit;
}

export function bitToSignal(bit: LogicBitX, width = 1): SignalValue {
  if (bit === 'X') return mkUnknown(width);
  return mkBit(bit, width);
}
