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
  readonly width: number;    // grid units
  readonly height: number;   // grid units
  readonly inputs: readonly PinDef[];
  readonly outputs: readonly PinDef[];
}

export interface PinDef {
  readonly name: string;
  readonly offsetX: number;  // relative to component origin, grid units
  readonly offsetY: number;
}

// ─── Circuit Entities (normalized, flat) ─────────────────────────────────────

export interface Component {
  readonly id: ComponentId;
  readonly kind: GateKind;
  readonly position: Vec2;      // grid coords (snapped)
  readonly rotation: 0 | 90 | 180 | 270;
  readonly label?: string;
  readonly pinIds: readonly PinId[];
}

export interface Pin {
  readonly id: PinId;
  readonly componentId: ComponentId;
  readonly name: string;
  readonly direction: 'input' | 'output';
  readonly localOffset: Vec2;   // relative to component, in grid units
  readonly netId: NetId | null; // null = unconnected
}

/**
 * Net is a FIRST-CLASS entity representing an electrical node.
 * Multiple pins connect to the same net.
 * Wires are geometric segments that visually represent the net's routing.
 */
export interface Net {
  readonly id: NetId;
  readonly pinIds: readonly PinId[];
  readonly wireIds: readonly WireId[];
  readonly junctionIds: readonly JunctionId[];
  readonly value: 0 | 1 | 'X'; // simulation value
}

export interface Wire {
  readonly id: WireId;
  readonly netId: NetId;
  readonly from: Vec2;  // grid coords
  readonly to: Vec2;    // grid coords (orthogonal: same x or same y)
}

export interface Junction {
  readonly id: JunctionId;
  readonly netId: NetId;
  readonly position: Vec2; // grid coords
}

// ─── Normalized Circuit Graph ─────────────────────────────────────────────────
export interface CircuitGraph {
  readonly components: Readonly<Record<ComponentId, Component>>;
  readonly pins:       Readonly<Record<PinId, Pin>>;
  readonly nets:       Readonly<Record<NetId, Net>>;
  readonly wires:      Readonly<Record<WireId, Wire>>;
  readonly junctions:  Readonly<Record<JunctionId, Junction>>;
  readonly componentOrder: readonly ComponentId[];  // render order
}

export const emptyGraph = (): CircuitGraph => ({
  components: {},
  pins: {},
  nets: {},
  wires: {},
  junctions: {},
  componentOrder: [],
});

// ─── Component Definitions ───────────────────────────────────────────────────
export const COMPONENT_DEFS: Record<GateKind, ComponentDef> = {
  AND: {
    kind: 'AND', width: 4, height: 3,
    inputs: [
      { name: 'A', offsetX: 0, offsetY: 0.5 },
      { name: 'B', offsetX: 0, offsetY: 2.5 },
    ],
    outputs: [{ name: 'Y', offsetX: 4, offsetY: 1.5 }],
  },
  OR: {
    kind: 'OR', width: 4, height: 3,
    inputs: [
      { name: 'A', offsetX: 0, offsetY: 0.5 },
      { name: 'B', offsetX: 0, offsetY: 2.5 },
    ],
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
