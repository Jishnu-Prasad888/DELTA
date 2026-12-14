// Drives a board running a generated sketch and the simulator engine with the
// same switch flips and clock ticks, and compares their outputs after each one.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { graphToFlat } from '../../src/bridge/wasm.ts';
import { BOARDS, type BoardPin } from '../../src/hardware/boards.ts';
import { buildForBoard, type BoardBuild, type BoardOptions } from '../../src/hardware/index.ts';
import { preloadCompositeComponents } from '../../src/model/library.ts';
import { deserializeNetlist } from '../../src/model/netlist.ts';
import { getComponentDef, registerCustomComponent, buildCustomComponentDef, type CircuitGraph } from '../../src/model/types.ts';
import { DeltaSim, initSync } from '../../src/wasm/delta_sim.js';

preloadCompositeComponents();
initSync(readFileSync(new URL('../../src/wasm/delta_sim_bg.wasm', import.meta.url)));

// A part made with the New component window: a three-input majority vote.
registerCustomComponent(buildCustomComponentDef('MAJORITY', ['A', 'B', 'C'], ['Y'], Array.from({ length: 8 }, (_, i) => {
  const bits = [(i >> 2) & 1, (i >> 1) & 1, i & 1] as (0 | 1)[];
  return { inputs: bits, outputs: [(bits[0] + bits[1] + bits[2] > 1 ? 1 : 0) as 0 | 1] };
})));

export function circuit(components: [string, string][], connections: [string, string][]): CircuitGraph {
  return deserializeNetlist(JSON.stringify({
    version: 2, components: components.map(([kind, label]) => ({ kind, label })), connections,
  }));
}

/** One part of the given kind with a switch on every input and a lamp on every output. */
export function single(kind: string, clock: 'CLOCK' | 'INPUT' = 'CLOCK'): CircuitGraph {
  const def = getComponentDef(kind)!;
  const parts: [string, string][] = [[kind, 'U']];
  const wires: [string, string][] = [];
  def.inputs.forEach((pin, i) => {
    const source = pin.name === 'CLK' ? clock : 'INPUT';
    parts.push([source, `i${i}`]);
    wires.push([`i${i}.Q`, `U.${pin.name}`]);
  });
  def.outputs.forEach((pin, i) => {
    parts.push(['OUTPUT', `o${i}`]);
    wires.push([`U.${pin.name}`, `o${i}.D`]);
  });
  return circuit(parts, wires);
}

/** The pin number a sketch uses for a board pin. */
export const pinNumber = (pin: BoardPin) => (/^A\d$/.test(pin.code) ? 14 + Number(pin.code.slice(1)) : Number(pin.code));

/** A device that takes the rig's commands and answers each "read" with the levels. */
export interface Device {
  run(commands: string[]): Promise<{ pin(n: number): number; bit(i: number): number }[]>;
}

export const HALF_MS = 100;
export const rigOptions = (over: Partial<BoardOptions> = {}): BoardOptions =>
  ({ board: 'uno', inputMode: 'button', expanders: true, manual: {}, clockHz: 500 / HALF_MS, ...over });

function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

export async function compare(graph: CircuitGraph, options: BoardOptions, device: (build: BoardBuild) => Promise<Device>, name: string, steps = 60, seed = 1) {
  const build = buildForBoard(graph, options);
  assert.deepEqual(build.errors, [], name);
  const { plan, circuit: parsed } = build;

  const flat = graphToFlat(graph);
  const sim = new DeltaSim(JSON.stringify(flat));
  const inputs = parsed.signals.filter((s) => s.role !== 'output' && plan.slots.has(s.id));
  const outputs = parsed.signals.filter((s) => s.role === 'output');
  const timer = parsed.parts.some((p) => p.type === 'CLOCK' && !plan.slots.has(p.id));
  const flatNet = (id: string) => {
    const at = graph.componentOrder.indexOf(id as never);
    const part = flat.components[at];
    return part.output[0] >= 0 ? part.output[0] : part.inputs[0];
  };

  const commands: string[] = [];
  const expected: number[][] = [];
  const low = options.inputMode === 'button';
  const drive = (index: number, value: number) => {
    const slot = plan.slots.get(inputs[index].id)!;
    const level = low ? 1 - value : value;
    commands.push('pin' in slot ? `pin ${pinNumber(slot.pin)} ${level}` : `bit ${slot.bit} ${level}`);
  };
  const check = () => {
    const nets = sim.get_net_values();
    expected.push(outputs.map((s) => (nets[flatNet(s.id)] === 1 ? 1 : 0)));
    commands.push('read');
  };

  const chain = (c: { chips: number }, pins: BoardPin[]) => `${pins.map(pinNumber).join(' ')} ${c.chips}`;
  if (plan.inputChain) commands.push(`chain165 ${chain(plan.inputChain, [plan.inputChain.load, plan.inputChain.clock, plan.inputChain.data])}`);
  if (plan.outputChain) commands.push(`chain595 ${chain(plan.outputChain, [plan.outputChain.data, plan.outputChain.clock, plan.outputChain.latch])}`);
  const levels = inputs.map(() => 0);
  inputs.forEach((_, i) => drive(i, 0));
  commands.push('setup', 'run 10');
  check();

  // Switches flip 10 ms after a tick and are read before the next one.
  const next = random(seed);
  for (let step = 0; step < steps; step++) {
    if (inputs.length && (!timer || next() < 0.6)) {
      const i = Math.floor(next() * inputs.length);
      levels[i] = 1 - levels[i];
      drive(i, levels[i]);
      if (inputs[i].role === 'clock') {
        sim.clock_tick();
      } else sim.set_input(flatNet(inputs[i].id), levels[i]);
    }
    commands.push('run 50');
    check();
    commands.push('run 50');
    if (timer) sim.clock_tick();
    check();
  }

  const seen = await (await device(build)).run(commands);
  assert.equal(seen.length, expected.length, `${name}: the board answered ${seen.length} of ${expected.length} reads`);
  for (let k = 0; k < expected.length; k++) {
    const got = outputs.map((s) => {
      const slot = plan.slots.get(s.id)!;
      return 'pin' in slot ? seen[k].pin(pinNumber(slot.pin)) : seen[k].bit(slot.bit);
    });
    assert.deepEqual(got, expected[k], `${name}: outputs differ at check ${k} of ${BOARDS[options.board].name}`);
  }
  sim.free();
  // A run where nothing ever moved would prove nothing.
  assert.ok(new Set(expected.map((row) => row.join(''))).size > 1, `${name}: the outputs never changed`);
  return { build, checks: expected.length };
}
