// The circuits used to check generated code, on the PC and on the emulator.

import { circuit, rigOptions, single } from './rig.ts';
import { EXAMPLES } from '../../src/model/examples.ts';
import { deserializeNetlist } from '../../src/model/netlist.ts';
import { getComponentDef, type CircuitGraph } from '../../src/model/types.ts';
import type { BoardOptions } from '../../src/hardware/index.ts';

export interface Case {
  name: string;
  graph: () => CircuitGraph;
  options: BoardOptions;
  steps?: number;
}

export const LIBRARY = [
  'AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR', 'BUFFER',
  'MUX2', 'MUX4', 'MUX8', 'MUX16', 'DEMUX2', 'DEMUX4', 'DEMUX8', 'DEMUX16',
  'DEC4', 'DEC8', 'ENC4', 'ENC8', 'PRIORITY8',
  'HALF_ADDER', 'FULL_ADDER', 'HALF_SUB', 'FULL_SUB', 'MUL2', 'CMP1', 'CMP4',
  'PARITY_EVEN4', 'PARITY_ODD4', 'PARITY_CHECK_EVEN4', 'MAJORITY',
  'SR_NOR', 'SR_NAND', 'SRFF', 'DFF', 'JKFF', 'TFF', 'MASTER_SR', 'MASTER_JK',
  'REG4', 'SR_REG4', 'SHIFT4', 'SHIFT_LEFT4', 'SISO4', 'SIPO4', 'PISO4', 'PIPO4',
  'CTR4', 'ASYNC_UP4', 'ASYNC_DOWN4', 'SYNC_UP4', 'SYNC_DOWN4', 'RING4', 'JOHNSON4', 'MOD6',
  'DELAY1', 'DELAY4', 'NOT_DELAY1',
];

function adder(bits: number): CircuitGraph {
  const parts: [string, string][] = [['INPUT', 'Cin']];
  const wires: [string, string][] = [];
  for (let i = 0; i < bits; i++) {
    parts.push(['INPUT', `A${i}`], ['INPUT', `B${i}`], ['FULL_ADDER', `FA${i}`], ['OUTPUT', `S${i}`]);
    wires.push([`A${i}.Q`, `FA${i}.A`], [`B${i}.Q`, `FA${i}.B`], [i ? `FA${i - 1}.Cout` : 'Cin.Q', `FA${i}.Cin`], [`FA${i}.S`, `S${i}.D`]);
  }
  parts.push(['OUTPUT', 'Cout']);
  wires.push([`FA${bits - 1}.Cout`, 'Cout.D']);
  return circuit(parts, wires);
}

/** Random gates, some inputs left open, with fixed seeds. */
function tangle(seed: number): CircuitGraph {
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16;
  const kinds = ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR', 'BUFFER', 'MAJORITY', 'FULL_ADDER', 'DFF', 'JKFF'];
  const parts: [string, string][] = [['CLOCK', 'CLK']];
  const wires: [string, string][] = [];
  const sources = ['CLK.Q'];
  for (let i = 0; i < 5; i++) { parts.push(['INPUT', `i${i}`]); sources.push(`i${i}.Q`); }
  for (let g = 0; g < 18; g++) {
    const kind = kinds[next() % kinds.length];
    const def = getComponentDef(kind)!;
    parts.push([kind, `g${g}`]);
    for (const pin of def.inputs) {
      if (next() % 10 === 0) continue;
      wires.push([pin.name === 'CLK' ? 'CLK.Q' : sources[next() % sources.length], `g${g}.${pin.name}`]);
    }
    for (const pin of def.outputs) sources.push(`g${g}.${pin.name}`);
  }
  for (let o = 0; o < 6; o++) { parts.push(['OUTPUT', `o${o}`]); wires.push([sources[sources.length - 1 - o * 2], `o${o}.D`]); }
  return circuit(parts, wires);
}

/** A latch built from two gates: the outputs feed back into the inputs. */
const gateLatch = () => circuit(
  [['INPUT', 'S'], ['INPUT', 'R'], ['NOR', 'top'], ['NOR', 'bottom'], ['OUTPUT', 'Q'], ['OUTPUT', 'nQ']],
  [['R.Q', 'top.A'], ['bottom.Y', 'top.B'], ['S.Q', 'bottom.B'], ['top.Y', 'bottom.A'], ['top.Y', 'Q.D'], ['bottom.Y', 'nQ.D']],
);

/** Flip-flops clocking each other, which only move on the next event. */
const ripple = () => circuit(
  [['CLOCK', 'CLK'], ['INPUT', 'T'], ['TFF', 'a'], ['TFF', 'b'], ['TFF', 'c'], ['OUTPUT', 'q0'], ['OUTPUT', 'q1'], ['OUTPUT', 'q2']],
  [['CLK.Q', 'a.CLK'], ['T.Q', 'a.T'], ['a.Q', 'b.CLK'], ['T.Q', 'b.T'], ['b.Q', 'c.CLK'], ['T.Q', 'c.T'], ['a.Q', 'q0.D'], ['b.Q', 'q1.D'], ['c.Q', 'q2.D']],
);

/**
 * Every library part in one sketch, sharing four switches and a clock, with a
 * lamp on each part's first output. Compiling it covers every kind of code.
 */
export function everyPart(): CircuitGraph {
  const parts: [string, string][] = [['CLOCK', 'CLK'], ['INPUT', 'a'], ['INPUT', 'b'], ['INPUT', 'c'], ['INPUT', 'd']];
  const wires: [string, string][] = [];
  LIBRARY.forEach((kind, i) => {
    const def = getComponentDef(kind)!;
    parts.push([kind, `u${i}`], ['OUTPUT', `o${i}`]);
    def.inputs.forEach((pin, k) => wires.push([pin.name === 'CLK' ? 'CLK.Q' : `${'abcd'[k % 4]}.Q`, `u${i}.${pin.name}`]));
    wires.push([`u${i}.${def.outputs[0].name}`, `o${i}.D`]);
  });
  return circuit(parts, wires);
}

/** Labels that would break a sketch if they were copied in carelessly. */
export const awkwardLabels = () => circuit(
  [['INPUT', 'A B'], ['INPUT', 'a-b'], ['INPUT', '*/ end'], ['AND', 'back\\'], ['OUTPUT', 'HIGH'], ['OUTPUT', 'é\u4e2d']],
  [['A B.Q', 'back\\.A'], ['a-b.Q', 'back\\.B'], ['back\\.Y', 'HIGH.D'], ['*/ end.Q', 'é\u4e2d.D']],
);

/** Inputs on the two Nano pins that can only be read as analog voltages. */
function analogPins(): Case {
  const graph = single('XOR');
  const [a, b] = Object.values(graph.components).filter((c) => c.kind === 'INPUT');
  return { name: 'Nano analog-only input pins', graph: () => graph, options: rigOptions({ board: 'nano', manual: { [a.id]: 'A6', [b.id]: 'A7' } }), steps: 30 };
}

/** The clock comes from a button on a pin instead of the board's timer. */
function clockedFromPin(): Case {
  const graph = single('DFF');
  const clock = Object.values(graph.components).find((c) => c.kind === 'CLOCK')!;
  return { name: 'flip-flop clocked from a pin', graph: () => graph, options: rigOptions({ manual: { [clock.id]: 'D12' } }) };
}

export const CASES: Case[] = [
  ...LIBRARY.map((kind) => ({ name: kind, graph: () => single(kind), options: rigOptions() })),
  ...EXAMPLES.map((e) => ({ name: e.title, graph: () => deserializeNetlist(JSON.stringify(e.circuit)), options: rigOptions({ expanders: false }) })),
  { name: 'gate latch', graph: gateLatch, options: rigOptions() },
  { name: 'ripple counter', graph: ripple, options: rigOptions() },
  { name: '4-bit adder on an ESP32', graph: () => adder(4), options: rigOptions({ board: 'esp32' }), steps: 120 },
  { name: '4-bit adder, externally driven signals', graph: () => adder(4), options: rigOptions({ inputMode: 'signal' }) },
  { name: '20-bit adder through shift register chains', graph: () => adder(20), options: rigOptions({ board: 'nano' }), steps: 160 },
  clockedFromPin(),
  analogPins(),
  { name: 'awkward labels', graph: awkwardLabels, options: rigOptions() },
  { name: 'every part at once', graph: everyPart, options: rigOptions() },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((seed) => ({ name: `random circuit ${seed}`, graph: () => tangle(seed * 977), options: rigOptions({ board: seed % 2 ? 'uno' : 'nano' }) })),
];
