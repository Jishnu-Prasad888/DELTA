// ─── bridge/wasm.ts ───────────────────────────────────────────────────────────
//
// Drop-in replacement for the original src/bridge/wasm.ts.
//
// Key changes vs. the original:
//   • graphToFlat now includes truth_table for custom components.
//   • GATE_KIND_MAP extended with NAND/NOR/XOR/XNOR/BUFFER (Rust GateKind).
//   • WasmBridge.on() now accepts typed handlers instead of a generic callback.
//   • Added clockTick(), setInput(), getTraces() convenience wrappers.
//   • Added SignalTrace, SimPatch, and all WorkerOutMessage variants.
// ─────────────────────────────────────────────────────────────────────────────

import type { CircuitGraph, NetId, ComponentId } from '../model/types.ts';
import { COMPONENT_DEFS, getComponentDef } from '../model/types.ts';

// ── Signal value: 0=LOW 1=HIGH 2=UNKNOWN(X) ──────────────────────────────────
export type SigVal = 0 | 1 | 2;

// ── Flat wire-protocol types (must match Rust types.rs exactly) ───────────────

export interface FlatComponent {
  readonly idx:         number;
  readonly kind:        number;
  readonly inputs:      readonly number[];
  readonly output:      readonly number[];
  readonly truth_table?: readonly (readonly number[])[];
}

export interface FlatNet {
  readonly idx:   number;
  readonly value: SigVal;
}

export interface FlatCircuit {
  readonly components: readonly FlatComponent[];
  readonly nets:       readonly FlatNet[];
  // Legacy fields kept for backward compat with any code that reads them:
  readonly compIdMap:  Readonly<Record<string, number>>;
  readonly netIdMap:   Readonly<Record<string, number>>;
  readonly state?:     any;
}

export interface SimSignals {
  readonly net_values:  readonly SigVal[];
  readonly tick:        number;
  readonly clock_state: SigVal;
}

export interface SignalTrace {
  readonly net_idx: number;
  readonly label:   string;
  readonly values:  readonly SigVal[];
  readonly netId?:  NetId;
  readonly kind?:   'clock' | 'input' | 'output' | 'other';
}

// ── Patch protocol ────────────────────────────────────────────────────────────

export type SimPatch =
  | { op: 'ADD_COMPONENT';    component: FlatComponent }
  | { op: 'REMOVE_COMPONENT'; idx: number }
  | { op: 'ADD_NET';          net: FlatNet }
  | { op: 'REMOVE_NET';       idx: number }
  | { op: 'CONNECT_PIN';      compIdx: number; pinIdx: number; netIdx: number }
  | { op: 'DISCONNECT_PIN';   compIdx: number; pinIdx: number }
  | { op: 'SET_NET_VALUE';    netIdx: number; value: 0 | 1 };

// ── Worker message protocol ───────────────────────────────────────────────────

export type WorkerInMessage =
  | { type: 'INIT';         circuit: FlatCircuit }
  | { type: 'APPLY_PATCH';  patch: SimPatch }
  | { type: 'STEP';         ticks: number }
  | { type: 'CLOCK_TICK' }
  | { type: 'SET_INPUT';    netIdx: number; value: 0 | 1 }
  | { type: 'RESET' }
  | { type: 'GET_SIGNALS' }
  | { type: 'GET_TRACES';   netLabels: [number, string][] };

export type WorkerOutMessage =
  | { type: 'READY' }
  | { type: 'SIGNALS'; signals: SimSignals }
  | { type: 'TRACES';  traces: SignalTrace[] }
  | { type: 'PATCHED' }
  | { type: 'ERROR';   message: string };

// ── WasmBridge ────────────────────────────────────────────────────────────────

type Handler<T extends WorkerOutMessage> = (msg: T) => void;
type HandlerMap = {
  [K in WorkerOutMessage['type']]?: Handler<Extract<WorkerOutMessage, { type: K }>>;
};

export class WasmBridge {
  private worker:   Worker | null = null;
  private handlers: HandlerMap    = {};

  constructor(workerUrl: URL | string) {
    this.worker = new Worker(workerUrl, { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<WorkerOutMessage>) => {
      const msg = e.data;
      const h = this.handlers[msg.type] as Handler<typeof msg> | undefined;
      h?.(msg);
    };
    this.worker.onerror = (err) => console.error('[WasmBridge]', err);
  }

  on<K extends WorkerOutMessage['type']>(
    type: K,
    cb: Handler<Extract<WorkerOutMessage, { type: K }>>,
  ): this {
    this.handlers[type] = cb as Handler<WorkerOutMessage>;
    return this;
  }

  off(type: WorkerOutMessage['type']): this {
    delete this.handlers[type];
    return this;
  }

  send(msg: WorkerInMessage): void { this.worker?.postMessage(msg); }

  // ── Convenience wrappers ──────────────────────────────────────────────────

  init(circuit: FlatCircuit):              void { this.send({ type: 'INIT',       circuit }); }
  applyPatch(patch: SimPatch):             void { this.send({ type: 'APPLY_PATCH', patch }); }
  step(ticks = 1):                         void { this.send({ type: 'STEP',       ticks }); }
  clockTick():                             void { this.send({ type: 'CLOCK_TICK' }); }
  setInput(netIdx: number, value: 0 | 1): void { this.send({ type: 'SET_INPUT',  netIdx, value }); }
  reset():                                 void { this.send({ type: 'RESET' }); }
  getSignals():                            void { this.send({ type: 'GET_SIGNALS' }); }
  getTraces(netLabels: [number, string][]): void { this.send({ type: 'GET_TRACES', netLabels }); }

  destroy(): void { this.worker?.terminate(); this.worker = null; }
}

// ── Gate kind map (string → Rust u8 repr) ─────────────────────────────────────
//
// Must stay in sync with Rust types.rs GateKind enum repr values.

export const GATE_KIND_MAP: Record<string, number> = {
  AND:      0,
  OR:       1,
  NOT:      2,
  INPUT:    3,
  OUTPUT:   4,
  CLOCK:    5,
  NAND:     6,
  NOR:      7,
  XOR:      8,
  XNOR:     9,
  BUFFER:   10,
  DFF:      11,
  TFF:      12,
  JKFF:     13,
  SRFF:     14,
  REG4:     15,
  SHIFT4:   16,
  CTR4:     17,
  DELAY1:   18,
  MUX16:    19,
  SR_NOR:   20,
  SR_NAND:  21,
  SR_REG4:  22,
  SHIFT_LEFT4: 23,
  SISO4:    24,
  PISO4:    25,
  PIPO4:    26,
  ASYNC_DOWN4: 27,
  SYNC_DOWN4:  27,
  RING4:    28,
  JOHNSON4: 29,
  MOD6:     30,
  DELAY4:   31,
  NOT_DELAY1: 32,
  MASTER_SR: 14,
  MASTER_JK: 13,
  SIPO4:    16,
  ASYNC_UP4: 17,
  SYNC_UP4:  17,
  JUNCTION: 255, // treated as passthrough / ignored by engine
};

// ── graphToFlat ───────────────────────────────────────────────────────────────
//
// Converts the live CircuitGraph (string-keyed) into the flat index-based
// FlatCircuit that the WASM engine expects.
//
// Compared to the original:
//   • truth_table is now populated for custom components.
//   • Unknown gate kinds fall back to CUSTOM (255) instead of silently 0.

export function graphToFlat(graph: CircuitGraph): FlatCircuit {
  const netIds  = Object.keys(graph.nets)  as NetId[];
  const compIds = graph.componentOrder     as ComponentId[];

  const netIdMap:  Record<string, number> = {};
  const compIdMap: Record<string, number> = {};
  netIds.forEach( (id, i) => { netIdMap[id]  = i; });
  compIds.forEach((id, i) => { compIdMap[id] = i; });

  const nets: FlatNet[] = netIds.map((id, i) => {
    const v = graph.nets[id].value;
    // Default unknown nets to LOW (0) so outputs are never mid-state on boot.
    const numeric = v.unknown ? 0 : ((v.value & 1) === 1 ? 1 : 0);
    return { idx: i, value: numeric as SigVal };
  });

  const components: FlatComponent[] = compIds.map((cid, i) => {
    const comp  = graph.components[cid];
    const def   = getComponentDef(comp.kind);
    const nIn   = def?.inputs.length ?? 0;

    const inputNets:  number[] = [];
    const outputNets: number[] = [];

    comp.pinIds.forEach((pid, j) => {
      const pin    = graph.pins[pid];
      const netIdx = pin?.netId ? (netIdMap[pin.netId] ?? -1) : -1;
      if (j < nIn) inputNets.push(netIdx);
      else         outputNets.push(netIdx);
    });

    const kindNum = GATE_KIND_MAP[comp.kind] ?? 255; // 255 = Custom

    // Attach truth table for custom (user-defined) components.
    if (def?.custom && def.truthTable && def.truthTable.length > 0) {
      const tableSize = Math.max(1, 1 << nIn);
      const tt: number[][] = Array.from({ length: tableSize }, () =>
        Array(outputNets.length).fill(2),
      );

      for (let combo = 0; combo < tableSize; combo++) {
        const bits = Array.from({ length: nIn }, (_, idx) =>
          ((combo >> (nIn - idx - 1)) & 1) as 0 | 1,
        );
        const row = def.truthTable.find(r =>
          r.inputs.length === nIn && r.inputs.every((v, i) => v === 'X' || v === bits[i])
        );
        if (row) {
          tt[combo] = row.outputs.map(o => o === 'X' ? 2 : o as number);
        }
      }

      return { idx: i, kind: kindNum, inputs: inputNets, output: outputNets, truth_table: tt };
    }

    return { idx: i, kind: kindNum, inputs: inputNets, output: outputNets };
  });

  return {
    components,
    nets,
    compIdMap: compIdMap as FlatCircuit['compIdMap'],
    netIdMap:  netIdMap  as FlatCircuit['netIdMap'],
  };
}
