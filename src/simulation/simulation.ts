/**
 * simulation.ts
 * Pure-JS logic simulation engine.
 * No WASM needed – fast enough for the gate counts this tool targets.
 *
 * Placement: src/simulation/simulation.ts
 */

import type {
  CircuitGraph, ComponentId, NetId, PinId,
} from '../model/types';
import { getComponentDef } from '../model/types';

// ─── Signal value ─────────────────────────────────────────────────────────────
export type SigVal = 0 | 1 | 'X';

// ─── One recorded tick ────────────────────────────────────────────────────────
export interface TickSnapshot {
  tick: number;
  /** netId → value */
  netValues: Record<string, SigVal>;
}

// ─── Simulation state ─────────────────────────────────────────────────────────
export interface SimState {
  running:      boolean;
  tick:         number;
  /** netId → current value */
  netValues:    Record<string, SigVal>;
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
    history:    [],
    clockHz:    1,
    clockState: 0,
  };
}

// ─── Evaluate one combinational pass ─────────────────────────────────────────
/**
 * Runs up to MAX_PASSES of combinational evaluation until stable.
 * Returns updated netValues map.
 */
export function evaluate(
  graph: CircuitGraph,
  netValues: Record<string, SigVal>,
  clockState: 0 | 1,
): Record<string, SigVal> {
  const vals = { ...netValues };
  const MAX_PASSES = 20;

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let changed = false;

    for (const cid in graph.components) {
      const comp = graph.components[cid as ComponentId];
      if (comp.kind === 'JUNCTION') continue;
      const def  = getComponentDef(comp.kind);
      if (!def) continue;

      // Collect input net values
      const inputVals: SigVal[] = def.inputs.map((_, i) => {
        const pinId = comp.pinIds[i];
        const pin   = graph.pins[pinId];
        if (!pin?.netId) return 'X';
        return vals[pin.netId] ?? 'X';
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
        const newVal = outputVals[oi] ?? 'X';
        if (vals[nid] !== newVal) { vals[nid] = newVal; changed = true; }
      });
    }

    if (!changed) break;
  }

  return vals;
}

function computeGate(
  kind: string,
  inputs: SigVal[],
  clockState: 0 | 1,
  truthTable?: Array<{ inputs: (0 | 1)[]; outputs: (0 | 1)[] }>,
): SigVal[] {
  const hasX = inputs.some(v => v === 'X');

  switch (kind) {
    case 'INPUT':
      return [inputs[0] ?? 'X'];

    case 'OUTPUT':
      return [];  // sink only

    case 'CLOCK':
      return [clockState];

    case 'AND': {
      if (inputs.some(v => v === 0)) return [0];
      if (hasX) return ['X'];
      return [1];
    }
    case 'OR': {
      if (inputs.some(v => v === 1)) return [1];
      if (hasX) return ['X'];
      return [0];
    }
    case 'NOT': {
      if (hasX) return ['X'];
      return [inputs[0] === 0 ? 1 : 0];
    }
    case 'NAND': {
      if (inputs.some(v => v === 0)) return [1];
      if (hasX) return ['X'];
      return [0];
    }
    case 'NOR': {
      if (inputs.some(v => v === 1)) return [0];
      if (hasX) return ['X'];
      return [1];
    }
    case 'XOR': {
      if (hasX) return ['X'];
      const ones = inputs.filter(v => v === 1).length;
      return [ones % 2 === 1 ? 1 : 0];
    }
    case 'XNOR': {
      if (hasX) return ['X'];
      const ones = inputs.filter(v => v === 1).length;
      return [ones % 2 === 0 ? 1 : 0];
    }

    default: {
      // Custom component: look up truth table
      if (truthTable && !hasX) {
        const row = truthTable.find(r =>
          r.inputs.every((v, i) => v === inputs[i])
        );
        if (row) return row.outputs as SigVal[];
      }
      return inputs.map(() => 'X' as SigVal);
    }
  }
}

// ─── Init net values from graph ───────────────────────────────────────────────
export function initNetValues(graph: CircuitGraph): Record<string, SigVal> {
  const vals: Record<string, SigVal> = {};
  for (const nid in graph.nets) vals[nid] = 'X';
  return vals;
}

// ─── Snapshot ─────────────────────────────────────────────────────────────────
export function snapshot(tick: number, netValues: Record<string, SigVal>): TickSnapshot {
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
  values: SigVal[];   // one per history tick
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

        const values = history.map(snap => snap.netValues[pin.netId as string] ?? 'X');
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
