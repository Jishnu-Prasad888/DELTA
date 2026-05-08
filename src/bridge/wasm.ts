// ─── WASM Bridge Interfaces ──────────────────────────────────────────────────
// These define the contract between the JS frontend and WASM simulation engine.
// The WASM module is expected to be compiled separately and loaded as a Worker.

import type { ComponentId, PinId, NetId } from '../model/types';

// ─── Flat data types (WASM-compatible, index-based) ─────────────────────────
/**
 * Flat representation of the circuit for WASM.
 * Uses integer indices instead of branded string IDs.
 */
export interface FlatComponent {
  readonly idx:    number;
  readonly kind:   number;   // enum mapped from GateKind
  readonly inputs: readonly number[];  // flat net indices
  readonly output: readonly number[];  // flat net indices
}

export interface FlatNet {
  readonly idx:   number;
  readonly value: 0 | 1 | 2; // 0=low, 1=high, 2=unknown (X)
}

export interface FlatCircuit {
  readonly components: readonly FlatComponent[];
  readonly nets:       readonly FlatNet[];
  /** id → index mapping for looking up results */
  readonly compIdMap:  Readonly<Record<ComponentId, number>>;
  readonly netIdMap:   Readonly<Record<NetId, number>>;
}

// ─── Simulation result ───────────────────────────────────────────────────────
export interface SimSignals {
  /** net index → value */
  readonly netValues: Int32Array;
  readonly tick: number;
}

// ─── Worker message protocol ─────────────────────────────────────────────────
export type WorkerInMessage =
  | { type: 'INIT';         circuit: FlatCircuit }
  | { type: 'APPLY_PATCH';  patch: SimPatch }
  | { type: 'STEP';         ticks: number }
  | { type: 'CLOCK_TICK' }
  | { type: 'SET_INPUT';    netIdx: number; value: 0 | 1 }
  | { type: 'RESET' }
  | { type: 'GET_SIGNALS' };

export type WorkerOutMessage =
  | { type: 'READY' }
  | { type: 'SIGNALS'; signals: SimSignals }
  | { type: 'ERROR';   message: string }
  | { type: 'PATCHED' };

// ─── Patch protocol (incremental sync) ──────────────────────────────────────
export type SimPatch =
  | { op: 'ADD_COMPONENT';    component: FlatComponent }
  | { op: 'REMOVE_COMPONENT'; idx: number }
  | { op: 'ADD_NET';          net: FlatNet }
  | { op: 'REMOVE_NET';       idx: number }
  | { op: 'CONNECT_PIN';      compIdx: number; pinIdx: number; netIdx: number }
  | { op: 'DISCONNECT_PIN';   compIdx: number; pinIdx: number }
  | { op: 'SET_NET_VALUE';    netIdx: number; value: 0 | 1 };

// ─── WASM Module interface (as returned by wasm-pack / wasmbindgen) ──────────
export interface WasmModule {
  init(circuit: FlatCircuit): void;
  applyPatch(patch: SimPatch): void;
  step(ticks: number): SimSignals;
  getSignals(): SimSignals;
  reset(): void;
  clockTick(): void;
  setInput(netIdx: number, value: 0 | 1): void;
  free(): void;
}

// ─── Bridge class (JS side) ──────────────────────────────────────────────────
export class WasmBridge {
  private worker: Worker | null = null;
  private callbacks = new Map<string, (msg: WorkerOutMessage) => void>();

  constructor(workerUrl: string) {
    this.worker = new Worker(workerUrl, { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<WorkerOutMessage>) => {
      this.dispatch(e.data);
    };
    this.worker.onerror = (err) => {
      console.error('[WasmBridge] Worker error:', err);
    };
  }

  private dispatch(msg: WorkerOutMessage): void {
    const handler = this.callbacks.get(msg.type);
    if (handler) handler(msg);
  }

  on(type: WorkerOutMessage['type'], cb: (msg: WorkerOutMessage) => void): void {
    this.callbacks.set(type, cb);
  }

  send(msg: WorkerInMessage): void {
    this.worker?.postMessage(msg);
  }

  init(circuit: FlatCircuit): void {
    this.send({ type: 'INIT', circuit });
  }

  applyPatch(patch: SimPatch): void {
    this.send({ type: 'APPLY_PATCH', patch });
  }

  step(ticks = 1): void {
    this.send({ type: 'STEP', ticks });
  }

  getSignals(cb: (signals: SimSignals) => void): void {
    this.on('SIGNALS', (msg) => {
      if (msg.type === 'SIGNALS') cb(msg.signals);
    });
    this.send({ type: 'GET_SIGNALS' });
  }

  reset(): void {
    this.send({ type: 'RESET' });
  }

  clockTick(): void {
    this.send({ type: 'CLOCK_TICK' });
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}

// ─── Serializer: CircuitGraph → FlatCircuit ─────────────────────────────────
import type { CircuitGraph } from '../model/types';
import { COMPONENT_DEFS } from '../model/types';

const GATE_KIND_MAP: Record<string, number> = {
  AND: 0, OR: 1, NOT: 2, INPUT: 3, OUTPUT: 4, CLOCK: 5,
};

export function graphToFlat(graph: CircuitGraph): FlatCircuit {
  const netIds = Object.keys(graph.nets);
  const compIds = graph.componentOrder;

  const netIdMap: Record<string, number> = {};
  netIds.forEach((id, i) => { netIdMap[id] = i; });

  const compIdMap: Record<string, number> = {};
  compIds.forEach((id, i) => { compIdMap[id] = i; });

  const nets: FlatNet[] = netIds.map((id, i) => ({
    idx:   i,
    value: graph.nets[id as NetId].value === 1 ? 1 : graph.nets[id as NetId].value === 0 ? 0 : 2,
  }));

  const components: FlatComponent[] = compIds.map((cid, i) => {
    const comp = graph.components[cid];
    const def  = COMPONENT_DEFS[comp.kind];

    const inputNets:  number[] = [];
    const outputNets: number[] = [];

    comp.pinIds.forEach((pid, j) => {
      const pin = graph.pins[pid];
      const netIdx = pin.netId ? (netIdMap[pin.netId] ?? -1) : -1;
      if (j < def.inputs.length) inputNets.push(netIdx);
      else outputNets.push(netIdx);
    });

    return {
      idx:    i,
      kind:   GATE_KIND_MAP[comp.kind] ?? 0,
      inputs: inputNets,
      output: outputNets,
    };
  });

  return {
    components,
    nets,
    compIdMap: compIdMap as FlatCircuit['compIdMap'],
    netIdMap:  netIdMap  as FlatCircuit['netIdMap'],
  };
}
