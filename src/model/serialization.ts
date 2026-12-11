import { z } from 'zod';
import type { CircuitGraph, SignalValue } from '../model/types.ts';
import {
  mkComponentId, mkPinId, mkNetId, mkWireId, mkJunctionId, mkUnknown, mkBit,
} from '../model/types.ts';

// ─── Zod schemas ──────────────────────────────────────────────────────────────
const Vec2Schema = z.object({ x: z.number(), y: z.number() });

const ComponentSchema = z.object({
  id:       z.string(),
  // Any registered kind: gates, library parts and user-defined components.
  kind:     z.string(),
  position: Vec2Schema,
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  label:    z.string().optional(),
  color:    z.string().optional(),
  pinIds:   z.array(z.string()),
});

const PinSchema = z.object({
  id:          z.string(),
  componentId: z.string(),
  name:        z.string(),
  direction:   z.enum(['input', 'output']),
  localOffset: Vec2Schema,
  netId:       z.string().nullable(),
});

const SignalValueSchema = z.object({
  width:   z.number(),
  value:   z.number(),
  unknown: z.boolean(),
});

const NetSchema = z.object({
  id:           z.string(),
  pinIds:       z.array(z.string()),
  wireIds:      z.array(z.string()),
  junctionIds:  z.array(z.string()),
  value:        z.union([z.literal(0), z.literal(1), z.literal('X'), SignalValueSchema]),
});

const WireSchema = z.object({
  id:      z.string(),
  netId:   z.string(),
  from:    Vec2Schema,
  to:      Vec2Schema,
  fromPin: z.string().nullable().optional(),
  toPin:   z.string().nullable().optional(),
  color:   z.string().optional(),
});

const JunctionSchema = z.object({
  id:       z.string(),
  netId:    z.string(),
  position: Vec2Schema,
});

const CircuitFileSchema = z.object({
  version:    z.literal(1),
  name:       z.string().optional(),
  components: z.record(ComponentSchema),
  pins:       z.record(PinSchema),
  nets:       z.record(NetSchema),
  wires:      z.record(WireSchema),
  junctions:  z.record(JunctionSchema),
  componentOrder: z.array(z.string()),
});

type CircuitFile = z.infer<typeof CircuitFileSchema>;

// ─── Serialize ────────────────────────────────────────────────────────────────
export function serializeGraph(graph: CircuitGraph, name?: string): string {
  const nets = Object.fromEntries(
    Object.entries(graph.nets).map(([k, v]) => [
      k,
      {
        ...v,
        value: {
          width: v.value.width,
          value: Number(v.value.value),
          unknown: v.value.unknown,
        },
      },
    ]),
  );

  const file: CircuitFile = {
    version: 1,
    name,
    components: graph.components as unknown as CircuitFile['components'],
    pins:       graph.pins as unknown as CircuitFile['pins'],
    nets:       nets as unknown as CircuitFile['nets'],
    wires:      graph.wires as unknown as CircuitFile['wires'],
    junctions:  graph.junctions as unknown as CircuitFile['junctions'],
    componentOrder: [...graph.componentOrder] as string[],
  };
  return JSON.stringify(file, null, 2);
}

// ─── Deserialize ─────────────────────────────────────────────────────────────
export function deserializeGraph(json: string): CircuitGraph {
  const raw = JSON.parse(json);
  const file = CircuitFileSchema.parse(raw);

  const components = Object.fromEntries(
    Object.entries(file.components).map(([k, v]) => [
      mkComponentId(k),
      { ...v, id: mkComponentId(v.id), pinIds: v.pinIds.map(mkPinId) },
    ])
  );

  const pins = Object.fromEntries(
    Object.entries(file.pins).map(([k, v]) => [
      mkPinId(k),
      {
        ...v,
        id: mkPinId(v.id),
        componentId: mkComponentId(v.componentId),
        netId: v.netId ? mkNetId(v.netId) : null,
      },
    ])
  );

  const parseValue = (val: SignalValue | 0 | 1 | 'X'): SignalValue => {
    if (typeof val === 'object') {
      return { width: val.width, value: val.value, unknown: val.unknown };
    }
    if (val === 'X') return mkUnknown(1);
    return mkBit(val, 1);
  };

  const nets = Object.fromEntries(
    Object.entries(file.nets).map(([k, v]) => [
      mkNetId(k),
      {
        ...v,
        value: parseValue(v.value as any),
        id: mkNetId(v.id),
        pinIds: v.pinIds.map(mkPinId),
        wireIds: v.wireIds.map(mkWireId),
        junctionIds: v.junctionIds.map(mkJunctionId),
      },
    ])
  );

  const wires = Object.fromEntries(
    Object.entries(file.wires).map(([k, v]) => [
      mkWireId(k),
      {
        ...v,
        id: mkWireId(v.id),
        netId: mkNetId(v.netId),
        fromPin: v.fromPin ? mkPinId(v.fromPin) : null,
        toPin: v.toPin ? mkPinId(v.toPin) : null,
      },
    ])
  );

  const junctions = Object.fromEntries(
    Object.entries(file.junctions).map(([k, v]) => [
      mkJunctionId(k),
      { ...v, id: mkJunctionId(v.id), netId: mkNetId(v.netId) },
    ])
  );

  return {
    components: components as CircuitGraph['components'],
    pins:       pins       as CircuitGraph['pins'],
    nets:       nets       as CircuitGraph['nets'],
    wires:      wires      as CircuitGraph['wires'],
    junctions:  junctions  as CircuitGraph['junctions'],
    componentOrder: file.componentOrder.map(mkComponentId) as unknown as CircuitGraph["componentOrder"],
  };
}
