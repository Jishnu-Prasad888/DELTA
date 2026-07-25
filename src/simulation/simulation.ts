/**
 * simulation.ts
 * Pure-JS logic simulation engine.
 * No WASM needed – fast enough for the gate counts this tool targets.
 *
 * Placement: src/simulation/simulation.ts
 */

import type {
  CircuitGraph, ComponentId, NetId, PinId, SignalValue, LogicBitX,
} from '../model/types.ts';
import { getComponentDef, mkUnknown, signalToBit, bitToSignal, signalEquals } from '../model/types.ts';
import type { StateMap } from '../model/state.ts';
import { emptyState } from '../model/state.ts';

// ─── One recorded tick ────────────────────────────────────────────────────────
export interface TickSnapshot {
  tick: number;
  /** netId → value */
  netValues: Record<string, SignalValue>;
}

// ─── Simulation state ─────────────────────────────────────────────────────────
export interface SimState {
  running:      boolean;
  tick:         number;
  /** netId → current value */
  netValues:    Record<string, SignalValue>;
  componentState: StateMap;
  /** History ring-buffer (max MAX_HISTORY ticks) */
  history:      TickSnapshot[];
  clockHz:      number;   // target clock frequency in Hz (1–1000)
  clockState:   0 | 1;    // current CLK output level
}

export const MAX_HISTORY = 200;

export function emptySimState(): SimState {
  return {
    running:    false,
    tick:       0,
    netValues:  {},
    componentState: emptyState(),
    history:    [],
    clockHz:    1,
    clockState: 0,
  };
}

// ─── Stateful tick (edge-aware) ───────────────────────────────────────────────
export interface TickResult {
  netValues: Record<string, SignalValue>;
  componentState: StateMap;
}

/**
 * One simulation tick with optional sequential components.
 * Order: combinational settle → detect edges → sequential update → settle again.
 */
export function tick(
  graph: CircuitGraph,
  netValues: Record<string, SignalValue>,
  componentState: StateMap,
  clockState: 0 | 1,
): TickResult {
  const firstPass = evaluate(graph, netValues, clockState, componentState);

  const nextState: StateMap = { ...componentState };
  const nextNets: Record<string, SignalValue> = { ...firstPass };

  for (const cid in graph.components) {
    const comp = graph.components[cid as ComponentId];
    const def  = getComponentDef(comp.kind);
    if (!def?.sequential) continue;

    const asynchronousLatch = comp.kind === 'SR_NOR' || comp.kind === 'SR_NAND';
    const clkIdx = def.clockIndex ?? 0;
    const clkPin = comp.pinIds[clkIdx];
    const clkNet = graph.pins[clkPin]?.netId;
    const clkVal = asynchronousLatch ? 0 : clkNet ? (signalToBit(firstPass[clkNet] ?? mkUnknown(1)) === 1 ? 1 : 0) : 0;
    const prevClk = nextState[cid]?.prevClk ?? 0;

    const edge = def.edge ?? 'rising';
    const edgeFired =
      (edge === 'rising' && prevClk === 0 && clkVal === 1) ||
      (edge === 'falling' && prevClk === 1 && clkVal === 0) ||
      (edge === 'level-high' && clkVal === 1) ||
      (edge === 'level-low' && clkVal === 0) || asynchronousLatch;

    const firstDataPin = asynchronousLatch ? 0 : 1;
    const dataInputs = def.inputs.slice(firstDataPin).map((_, i) => {
      const pinId = comp.pinIds[i + firstDataPin];
      const pin = graph.pins[pinId];
      if (!pin?.netId) return mkUnknown(1);
      return firstPass[pin.netId] ?? mkUnknown(1);
    });

    const pairKinds = new Set(['DFF', 'TFF', 'JKFF', 'SRFF', 'SR_NOR', 'SR_NAND', 'MASTER_SR', 'MASTER_JK']);
    let latched = nextState[cid]?.q ?? (pairKinds.has(comp.kind) ? [0, 1] : def.outputs.map(() => 0));

    if (edgeFired) {
      const getBit = (idx: number): 0 | 1 | 2 => {
        const value = signalToBit(dataInputs[idx] ?? mkUnknown(1));
        return value === 'X' ? 2 : value;
      };
      const invert = (value: number): 0 | 1 | 2 => value === 0 ? 1 : value === 1 ? 0 : 2;
      const pair = (value: number): number[] => def.outputs.length > 1 ? [value, invert(value)] : [value];

      switch (comp.kind) {
        case 'DFF':
          latched = pair(getBit(0));
          break;
        case 'TFF': {
          const toggle = getBit(0);
          latched = pair(toggle === 2 ? 2 : toggle === 1 ? invert(latched[0] ?? 0) : (latched[0] ?? 0));
          break;
        }
        case 'JKFF':
        case 'MASTER_JK': {
          const J = getBit(0); const K = getBit(1);
          if (J === 0 && K === 0) latched = pair(latched[0] ?? 0);
          else if (J === 0 && K === 1) latched = pair(0);
          else if (J === 1 && K === 0) latched = pair(1);
          else if (J === 1 && K === 1) latched = pair(invert(latched[0] ?? 0));
          else latched = pair(2);
          break;
        }
        case 'SRFF':
        case 'MASTER_SR':
        case 'SR_NOR': {
          const S = getBit(0); const R = getBit(1);
          if (S === 1 && R === 0) latched = pair(1);
          else if (S === 0 && R === 1) latched = pair(0);
          else if (S === 0 && R === 0) latched = pair(latched[0] ?? 0);
          else latched = pair(2);
          break;
        }
        case 'SR_NAND': {
          const S = getBit(0); const R = getBit(1);
          if (S === 0 && R === 1) latched = pair(1);
          else if (S === 1 && R === 0) latched = pair(0);
          else if (S === 1 && R === 1) latched = pair(latched[0] ?? 0);
          else latched = pair(2);
          break;
        }
        case 'REG4': {
          latched = dataInputs.slice(0, 4).map(v => {
            const bit = signalToBit(v);
            return bit === 'X' ? 2 : bit;
          });
          break;
        }
        case 'SR_REG4': {
          latched = Array.from({ length: 4 }, (_, i) => {
            const set = getBit(i);
            const reset = getBit(i + 4);
            if (set === 1 && reset === 0) return 1;
            if (set === 0 && reset === 1) return 0;
            if (set === 0 && reset === 0) return latched[i] ?? 0;
            return 2;
          });
          break;
        }
        case 'SHIFT4':
        case 'SIPO4': {
          const sin = getBit(0);
          const q0 = latched[0] ?? 0;
          const q1 = latched[1] ?? 0;
          const q2 = latched[2] ?? 0;
          latched = [sin, q0, q1, q2];
          break;
        }
        case 'SHIFT_LEFT4': {
          const sin = getBit(0);
          latched = [latched[1] ?? 0, latched[2] ?? 0, latched[3] ?? 0, sin];
          break;
        }
        case 'SISO4': {
          const current = nextState[cid]?.fifo ?? [0, 0, 0, 0];
          latched = [current[3] ?? 0];
          nextState[cid] = { ...nextState[cid], fifo: [getBit(0), current[0] ?? 0, current[1] ?? 0, current[2] ?? 0] };
          break;
        }
        case 'PISO4': {
          const current = nextState[cid]?.fifo ?? [0, 0, 0, 0];
          if (getBit(0) === 0) {
            const loaded = [getBit(1), getBit(2), getBit(3), getBit(4)];
            latched = [loaded[0]];
            nextState[cid] = { ...nextState[cid], fifo: loaded };
          } else {
            latched = [current[0] ?? 0];
            nextState[cid] = { ...nextState[cid], fifo: [current[1] ?? 0, current[2] ?? 0, current[3] ?? 0, 0] };
          }
          break;
        }
        case 'PIPO4': {
          if (getBit(0) === 0) latched = [getBit(1), getBit(2), getBit(3), getBit(4)];
          break;
        }
        case 'CTR4':
        case 'ASYNC_UP4':
        case 'SYNC_UP4': {
          const counter = (nextState[cid]?.counter ?? 0) + 1;
          const val = counter & 0b1111;
          latched = [ (val >> 3) & 1, (val >> 2) & 1, (val >> 1) & 1, val & 1 ];
          nextState[cid] = { ...nextState[cid], counter: counter % 16 };
          break;
        }
        case 'ASYNC_DOWN4':
        case 'SYNC_DOWN4': {
          const counter = ((nextState[cid]?.counter ?? 0) + 15) % 16;
          latched = [ (counter >> 3) & 1, (counter >> 2) & 1, (counter >> 1) & 1, counter & 1 ];
          nextState[cid] = { ...nextState[cid], counter };
          break;
        }
        case 'RING4': {
          const current = latched.some(bit => bit === 1) ? latched : [1, 0, 0, 0];
          latched = current === latched
            ? [current[3] ?? 0, current[0] ?? 0, current[1] ?? 0, current[2] ?? 0]
            : current;
          break;
        }
        case 'JOHNSON4': {
          latched = [invert(latched[3] ?? 0), latched[0] ?? 0, latched[1] ?? 0, latched[2] ?? 0];
          break;
        }
        case 'MOD6': {
          const counter = ((nextState[cid]?.counter ?? 0) + 1) % 6;
          latched = [ (counter >> 2) & 1, (counter >> 1) & 1, counter & 1 ];
          nextState[cid] = { ...nextState[cid], counter };
          break;
        }
        case 'DELAY1': {
          const fifo = nextState[cid]?.fifo ?? [0];
          const incoming = getBit(0);
          const out = fifo[0] ?? 0;
          latched = [out];
          nextState[cid] = { ...nextState[cid], fifo: [incoming] };
          break;
        }
        case 'DELAY4': {
          const fifo = nextState[cid]?.fifo ?? [0, 0, 0, 0];
          latched = [fifo[0] ?? 0];
          nextState[cid] = { ...nextState[cid], fifo: [...fifo.slice(1), getBit(0)] };
          break;
        }
        case 'NOT_DELAY1': {
          const fifo = nextState[cid]?.fifo ?? [1];
          latched = [fifo[0] ?? 1];
          nextState[cid] = { ...nextState[cid], fifo: [invert(getBit(0))] };
          break;
        }
        default: {
          if (def.truthTable) {
            const row = def.truthTable.find(r =>
              r.inputs.every((v, i) => v === 'X' || v === signalToBit(dataInputs[i] ?? mkUnknown(1)))
            );
            if (row) latched = row.outputs.map(o => (o === 'X' ? 0 : o));
          }
        }
      }
      nextState[cid] = { ...nextState[cid], prevClk: clkVal, q: latched };
    } else {
      nextState[cid] = { ...nextState[cid], prevClk: clkVal, q: latched };
    }

    def.outputs.forEach((_, oi) => {
      const pinIdx = def.inputs.length + oi;
      const pinId  = comp.pinIds[pinIdx];
      const pin    = graph.pins[pinId];
      if (!pin?.netId) return;
      const value = latched[oi] ?? 0;
      nextNets[pin.netId] = bitToSignal(value === 2 ? 'X' : value as 0 | 1);
    });
  }

  const settled = evaluate(graph, nextNets, clockState, nextState);
  return { netValues: settled, componentState: nextState };
}

// ─── Evaluate one combinational pass ─────────────────────────────────────────
/**
 * Runs up to MAX_PASSES of combinational evaluation until stable.
 * Returns updated netValues map.
 */
export function evaluate(
  graph: CircuitGraph,
  netValues: Record<string, SignalValue>,
  clockState: 0 | 1,
  _componentState?: StateMap,
): Record<string, SignalValue> {
  const vals = { ...netValues };
  const MAX_PASSES = 20;

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let changed = false;

    for (const cid in graph.components) {
      const comp = graph.components[cid as ComponentId];
      if (comp.kind === 'JUNCTION') continue;
      const def  = getComponentDef(comp.kind);
      if (!def) continue;
      if (def.sequential) continue;

      // Collect input net values
      const inputVals: SignalValue[] = def.inputs.map((_, i) => {
        const pinId = comp.pinIds[i];
        const pin   = graph.pins[pinId];
        if (!pin?.netId) return mkUnknown(1);
        return vals[pin.netId] ?? mkUnknown(1);
      });

      // Compute output(s)
      const outputVals = computeGate(comp.kind, inputVals, clockState, def.truthTable);

      // Write output net values
      def.outputs.forEach((_, oi) => {
        const pinIdx = def.inputs.length + oi;
        const pinId  = comp.pinIds[pinIdx];
        const pin    = graph.pins[pinId];
        if (!pin?.netId) return;
        const nid = pin.netId as string;
        const newVal = outputVals[oi] ?? mkUnknown(1);
        if (!vals[nid] || !signalEquals(vals[nid], newVal)) { vals[nid] = newVal; changed = true; }
      });
    }

    if (!changed) break;
  }

  return vals;
}

function computeGate(
  kind: string,
  inputs: SignalValue[],
  clockState: 0 | 1,
  truthTable?: Array<{ inputs: LogicBitX[]; outputs: LogicBitX[] }>,
): SignalValue[] {
  const hasX = inputs.some(v => v.unknown);

  const asBits = (idx: number): LogicBitX => signalToBit(inputs[idx] ?? mkUnknown(1));

  switch (kind) {
    case 'INPUT':
      return [inputs[0] ?? mkUnknown(1)];

    case 'OUTPUT':
      return [];  // sink only

    case 'CLOCK':
      return [bitToSignal(clockState as 0 | 1)];

    case 'BUFFER':
      return [inputs[0] ?? mkUnknown(1)];

    case 'MUX16': {
      if (inputs.slice(0, 4).some(value => value.unknown)) return [mkUnknown(1)];
      const selected = inputs.slice(0, 4).reduce((index, value) => (index << 1) | (signalToBit(value) === 1 ? 1 : 0), 0);
      return [inputs[4 + selected] ?? mkUnknown(1)];
    }

    case 'AND': {
      if (inputs.some(v => signalToBit(v) === 0)) return [bitToSignal(0)];
      if (hasX) return [mkUnknown(1)];
      return [bitToSignal(1)];
    }
    case 'OR': {
      if (inputs.some(v => signalToBit(v) === 1)) return [bitToSignal(1)];
      if (hasX) return [mkUnknown(1)];
      return [bitToSignal(0)];
    }
    case 'NOT': {
      if (hasX) return [mkUnknown(1)];
      return [bitToSignal(signalToBit(inputs[0]) === 0 ? 1 : 0)];
    }
    case 'NAND': {
      if (inputs.some(v => signalToBit(v) === 0)) return [bitToSignal(1)];
      if (hasX) return [mkUnknown(1)];
      return [bitToSignal(0)];
    }
    case 'NOR': {
      if (inputs.some(v => signalToBit(v) === 1)) return [bitToSignal(0)];
      if (hasX) return [mkUnknown(1)];
      return [bitToSignal(1)];
    }
    case 'XOR': {
      if (hasX) return [mkUnknown(1)];
      const ones = inputs.filter(v => signalToBit(v) === 1).length;
      return [bitToSignal(ones % 2 === 1 ? 1 : 0)];
    }
    case 'XNOR': {
      if (hasX) return [mkUnknown(1)];
      const ones = inputs.filter(v => signalToBit(v) === 1).length;
      return [bitToSignal(ones % 2 === 0 ? 1 : 0)];
    }

    default: {
      // Custom component: look up truth table
      if (truthTable) {
        const row = truthTable.find(r =>
          r.inputs.every((v, i) => v === 'X' || v === asBits(i))
        );
        if (row) return row.outputs.map(o => bitToSignal(o));
      }
      return inputs.map(() => mkUnknown(1));
    }
  }
}

// ─── Init net values from graph ───────────────────────────────────────────────
export function initNetValues(graph: CircuitGraph): Record<string, SignalValue> {
  const vals: Record<string, SignalValue> = {};
  for (const nid in graph.nets) vals[nid] = mkUnknown(1);
  return vals;
}

// ─── Snapshot ─────────────────────────────────────────────────────────────────
export function snapshot(tick: number, netValues: Record<string, SignalValue>): TickSnapshot {
  return { tick, netValues: { ...netValues } };
}

export function addToHistory(history: TickSnapshot[], snap: TickSnapshot): TickSnapshot[] {
  const next = [...history, snap];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

// ─── Signal extraction for timing diagram ─────────────────────────────────────
export interface SignalTrace {
  label:  string;
  kind:   'input' | 'output' | 'clock' | 'wire';
  netId:  string;
  values: SignalValue[];   // one per history tick
  color?: string;
}

export function extractTraces(graph: CircuitGraph, history: TickSnapshot[]): SignalTrace[] {
  if (history.length === 0) return [];

  const traces: SignalTrace[] = [];
  const seen = new Set<string>();

  for (const cid in graph.components) {
    const comp = graph.components[cid as ComponentId];
    const def  = getComponentDef(comp.kind);
    if (!def) continue;

    if (comp.kind === 'INPUT' || comp.kind === 'CLOCK' || comp.kind === 'OUTPUT') {
      const isOutput = comp.kind === 'OUTPUT';
      const pinDefs  = isOutput ? def.inputs : def.outputs;
      const pinOffset = isOutput ? 0 : def.inputs.length;

      pinDefs.forEach((pd, i) => {
        const pinId = comp.pinIds[isOutput ? i : def.inputs.length + i];
        const pin   = graph.pins[pinId];
        if (!pin?.netId || seen.has(pin.netId)) return;
        seen.add(pin.netId);

        const values = history.map(snap => snap.netValues[pin.netId as string] ?? mkUnknown(1));
        let traceLabel = comp.label ? `${comp.label}.${pd.name}` : `${comp.kind}[${cid.slice(-4)}].${pd.name}`;
        if (comp.label && (comp.kind === 'INPUT' || comp.kind === 'OUTPUT' || comp.kind === 'CLOCK')) {
          traceLabel = comp.label;
        }

        traces.push({
          label: traceLabel,
          kind:  comp.kind === 'CLOCK' ? 'clock' : isOutput ? 'output' : 'input',
          netId: pin.netId,
          values,
          color: comp.color,
        });
      });
    }
  }

  // Sort: clock first, then inputs, then outputs
  const order = { clock: 0, input: 1, output: 2, wire: 3 };
  traces.sort((a, b) => order[a.kind] - order[b.kind]);
  return traces;
}
