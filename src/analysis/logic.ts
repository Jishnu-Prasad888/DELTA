// Combinational analysis: truth tables, two-level minimisation and Karnaugh
// map layout. Pure functions over a CircuitGraph.

import { evaluate } from '../simulation/simulation.ts';
import {
  bitToSignal,
  getComponentDef,
  signalToBit,
  type CircuitGraph,
  type Component,
  type LogicBitX,
  type NetId,
  type SignalValue,
} from '../model/types.ts';

export const MAX_INPUTS = 8;

export interface Signal {
  id: string;
  label: string;
  netId: NetId | null;
}

export interface TruthTable {
  inputs: Signal[];
  outputs: Signal[];
  /** Row i holds the inputs as the bits of i, first input most significant. */
  rows: { in: (0 | 1)[]; out: LogicBitX[] }[];
}

export type AnalysisResult = { ok: true; table: TruthTable } | { ok: false; reason: string };

/** Inputs or outputs, ordered top to bottom as drawn. */
export function signals(graph: CircuitGraph, kind: 'INPUT' | 'OUTPUT'): Signal[] {
  return Object.values(graph.components)
    .filter((c) => c.kind === kind)
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
    .map((c) => ({
      id: c.id,
      label: c.label ?? c.kind,
      netId: graph.pins[c.pinIds[0]]?.netId ?? null,
    }));
}

/** True when some component's output can reach its own input. */
export function hasFeedback(graph: CircuitGraph): boolean {
  const driver = new Map<string, string>(); // netId -> component id
  for (const pin of Object.values(graph.pins)) {
    if (pin.netId && pin.direction === 'output') driver.set(pin.netId, pin.componentId);
  }
  const upstream = (c: Component) =>
    c.pinIds
      .map((id) => graph.pins[id])
      .filter((p) => p?.direction === 'input' && p.netId)
      .map((p) => driver.get(p.netId!))
      .filter(Boolean) as string[];

  const state = new Map<string, 1 | 2>(); // 1 = on the current path, 2 = done
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    const comp = graph.components[id as Component['id']];
    const loop = !!comp && upstream(comp).some(visit);
    state.set(id, 2);
    return loop;
  };
  return Object.keys(graph.components).some(visit);
}

export function truthTable(graph: CircuitGraph): AnalysisResult {
  const inputs = signals(graph, 'INPUT');
  const outputs = signals(graph, 'OUTPUT');
  const parts = Object.values(graph.components);

  if (parts.length === 0) return { ok: false, reason: 'Add some inputs, gates and outputs to analyse.' };
  if (parts.some((c) => c.kind === 'CLOCK' || getComponentDef(c.kind)?.sequential) || hasFeedback(graph)) {
    return {
      ok: false,
      reason: 'This circuit has memory (a clock, flip-flop or feedback loop), so its outputs depend on what happened before. Watch it in the timing diagram instead.',
    };
  }
  if (inputs.length === 0 || outputs.length === 0) {
    return { ok: false, reason: 'A truth table needs at least one Input and one Output.' };
  }
  if (inputs.length > MAX_INPUTS) {
    return { ok: false, reason: `Truth tables are limited to ${MAX_INPUTS} inputs; this circuit has ${inputs.length}.` };
  }

  // Input switches drive their nets directly, so leave them out of evaluation.
  const logic: CircuitGraph = {
    ...graph,
    components: Object.fromEntries(
      Object.entries(graph.components).filter(([, c]) => c.kind !== 'INPUT'),
    ) as CircuitGraph['components'],
  };

  const n = inputs.length;
  const rows: TruthTable['rows'] = [];
  for (let i = 0; i < 1 << n; i++) {
    const bits = inputs.map((_, k) => ((i >> (n - 1 - k)) & 1) as 0 | 1);
    let values: Record<string, SignalValue> = {};
    inputs.forEach((s, k) => {
      if (s.netId) values[s.netId] = bitToSignal(bits[k]);
    });
    // evaluate() caps its passes; repeat so deep circuits fully settle.
    for (let pass = 0; pass < 8; pass++) values = evaluate(logic, values, 0);
    rows.push({
      in: bits,
      out: outputs.map((o) => (o.netId && values[o.netId] ? signalToBit(values[o.netId]) : 'X')),
    });
  }
  return { ok: true, table: { inputs, outputs, rows } };
}

// ─── Minimisation (Quine–McCluskey) ──────────────────────────────────────────

/** A product term: bits set in `mask` are don't-care; others must equal `value`. */
export interface Implicant {
  value: number;
  mask: number;
}

export const covers = (t: Implicant, m: number) => (m & ~t.mask) === t.value;

export function minimize(minterms: number[], n: number): Implicant[] {
  if (minterms.length === 0) return [];
  if (minterms.length === 1 << n) return [{ value: 0, mask: (1 << n) - 1 }];

  const primes: Implicant[] = [];
  let current: Implicant[] = minterms.map((m) => ({ value: m, mask: 0 }));
  while (current.length > 0) {
    const next = new Map<string, Implicant>();
    const used = new Set<Implicant>();
    for (let i = 0; i < current.length; i++) {
      for (let j = i + 1; j < current.length; j++) {
        const a = current[i];
        const b = current[j];
        if (a.mask !== b.mask) continue;
        const diff = a.value ^ b.value;
        if (diff & (diff - 1)) continue; // differ in more than one bit
        used.add(a).add(b);
        const merged = { value: a.value & ~diff, mask: a.mask | diff };
        next.set(`${merged.value}:${merged.mask}`, merged);
      }
    }
    primes.push(...current.filter((t) => !used.has(t)));
    current = [...next.values()];
  }

  // Essential primes first, then greedily cover what remains.
  const chosen: Implicant[] = [];
  let remaining = new Set(minterms);
  const take = (t: Implicant) => {
    chosen.push(t);
    remaining = new Set([...remaining].filter((m) => !covers(t, m)));
  };
  for (const m of minterms) {
    const options = primes.filter((p) => covers(p, m));
    if (options.length === 1 && !chosen.includes(options[0])) take(options[0]);
  }
  while (remaining.size > 0) {
    const gain = (t: Implicant) => [...remaining].filter((m) => covers(t, m)).length;
    take(primes.reduce((best, p) => (gain(p) > gain(best) || (gain(p) === gain(best) && p.mask > best.mask) ? p : best)));
  }
  return chosen;
}

/** Sum-of-products text, e.g. "A·B′ + C". */
export function expression(terms: Implicant[], names: string[]): string {
  if (terms.length === 0) return '0';
  const n = names.length;
  const name = (s: string) => (/^[A-Za-z]\d*$/.test(s) ? s : `(${s})`);
  return terms
    .map((t) => {
      const literals = names.flatMap((label, k) => {
        const bit = 1 << (n - 1 - k);
        if (t.mask & bit) return [];
        return [name(label) + (t.value & bit ? '' : '′')];
      });
      return literals.length ? literals.join('·') : '1';
    })
    .join(' + ');
}

export const mintermsOf = (table: TruthTable, output: number) =>
  table.rows.flatMap((r, i) => (r.out[output] === 1 ? [i] : []));

// ─── Karnaugh map ────────────────────────────────────────────────────────────

const GRAY = [[0], [0, 1], [0, 1, 3, 2]];

export interface KMap {
  rowVars: string[];
  colVars: string[];
  rowCodes: string[];
  colCodes: string[];
  /** cells[row][col] = minterm index */
  cells: number[][];
}

/** Layout for 2–4 variables; null otherwise. */
export function kmap(names: string[]): KMap | null {
  const n = names.length;
  if (n < 2 || n > 4) return null;
  const rowBits = Math.floor(n / 2);
  const colBits = n - rowBits;
  const code = (v: number, bits: number) => v.toString(2).padStart(bits, '0');
  return {
    rowVars: names.slice(0, rowBits),
    colVars: names.slice(rowBits),
    rowCodes: GRAY[rowBits].map((v) => code(v, rowBits)),
    colCodes: GRAY[colBits].map((v) => code(v, colBits)),
    cells: GRAY[rowBits].map((r) => GRAY[colBits].map((c) => (r << colBits) | c)),
  };
}
