// Pin rules and guards for the Board tab. No toolchain needed.

import assert from 'node:assert/strict';
import test from 'node:test';

import { BOARDS, type BoardId } from '../src/hardware/boards.ts';
import { buildForBoard, type BoardOptions } from '../src/hardware/index.ts';
import type { CircuitGraph } from '../src/model/types.ts';
import { everyPart } from './support/cases.ts';
import { circuit, single } from './support/rig.ts';

const options = (over: Partial<BoardOptions> = {}): BoardOptions =>
  ({ board: 'uno', inputMode: 'button', expanders: false, manual: {}, clockHz: 1, ...over });
const ids = Object.keys(BOARDS) as BoardId[];

/** Switches wired straight to lamps. */
function wires(inputs: number, outputs: number): CircuitGraph {
  const parts: [string, string][] = [];
  for (let i = 0; i < inputs; i++) parts.push(['INPUT', `A${i}`]);
  for (let i = 0; i < outputs; i++) parts.push(['OUTPUT', `Y${i}`]);
  return circuit(parts, Array.from({ length: outputs }, (_, i) => [`A${i % inputs}.Q`, `Y${i}.D`]));
}

const idOf = (graph: CircuitGraph, label: string) => Object.values(graph.components).find((c) => c.label === label)!.id;
const said = (list: string[], pattern: RegExp) => assert.ok(list.some((t) => pattern.test(t)), `nothing matched ${pattern} in ${JSON.stringify(list)}`);

test('the pin tables match the boards', () => {
  const names = (id: BoardId) => BOARDS[id].pins.map((p) => p.name);
  for (const id of ids) assert.equal(new Set(names(id)).size, names(id).length, `${id} repeats a pin`);
  assert.equal(names('uno').length, 20);
  assert.equal(names('nano').length, 22);
  assert.ok(!names('uno').includes('A6'));
  for (const name of ['A6', 'A7']) {
    const pin = BOARDS.nano.pins.find((p) => p.name === name)!;
    assert.deepEqual([pin.output, pin.pullup, pin.analogOnly], [false, false, true]);
  }
  for (let gpio = 6; gpio <= 11; gpio++) assert.ok(!names('esp32').includes(`GPIO${gpio}`), `GPIO${gpio} is the flash memory`);
  assert.deepEqual(BOARDS.esp32.pins.filter((p) => !p.output).map((p) => p.name), ['GPIO34', 'GPIO35', 'GPIO36', 'GPIO39']);
  assert.ok(BOARDS.esp32.pins.filter((p) => !p.output).every((p) => !p.pullup));
  for (const name of ['GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO5', 'GPIO12', 'GPIO15']) {
    assert.ok(BOARDS.esp32.pins.find((p) => p.name === name)!.caution, `${name} should need care`);
  }
});

test('automatic pins are distinct, capable and never risky', () => {
  for (const board of ids) {
    for (const inputMode of ['button', 'signal'] as const) {
      for (const [inputs, outputs] of [[1, 1], [4, 4], [8, 7], [2, 12]]) {
        const build = buildForBoard(wires(inputs, outputs), options({ board, inputMode }));
        assert.deepEqual(build.errors, [], `${board} ${inputs}+${outputs}`);
        assert.equal(build.plan.inputChain ?? build.plan.outputChain, null, 'chips were added without need');
        const used = build.circuit.signals.map((s) => {
          const slot = build.plan.slots.get(s.id)!;
          assert.ok('pin' in slot);
          assert.equal(slot.pin.caution, undefined, `${slot.pin.name} was chosen automatically`);
          if (s.role === 'output') assert.ok(slot.pin.output, `${slot.pin.name} cannot be an output`);
          else if (inputMode === 'button') assert.ok(slot.pin.pullup, `${slot.pin.name} has no pull-up`);
          return slot.pin.name;
        });
        assert.equal(new Set(used).size, used.length, 'a pin was used twice');
      }
    }
  }
});

test('externally driven inputs use the input-only pins first', () => {
  const build = buildForBoard(wires(4, 4), options({ board: 'esp32', inputMode: 'signal' }));
  const inputs = build.circuit.signals.filter((s) => s.role === 'input').map((s) => (build.plan.slots.get(s.id) as { pin: { name: string } }).pin.name);
  assert.deepEqual(inputs, ['GPIO34', 'GPIO35', 'GPIO36', 'GPIO39']);
});

test('too many signals are refused until shift registers are allowed', () => {
  for (const board of ids) {
    const graph = wires(16, 16);
    const without = buildForBoard(graph, options({ board }));
    assert.equal(without.code, '');
    said(without.errors, /Not enough pins.*16 inputs and 16 outputs.*shift registers/);
    const allowed = buildForBoard(graph, options({ board, expanders: true }));
    assert.deepEqual(allowed.errors, []);
    assert.ok(allowed.plan.inputChain || allowed.plan.outputChain);
    assert.match(allowed.code, /74HC(165|595)/);
  }
});

test('the chains have a limit', () => {
  const build = buildForBoard(wires(1, 90), options({ expanders: true }));
  said(build.errors, /74HC595 chips; 8 is the most/);
  assert.equal(build.code, '');
});

test('hand-picked pins are checked', () => {
  const graph = wires(2, 2);
  const at = (board: BoardId, manual: Record<string, string>, over: Partial<BoardOptions> = {}) =>
    buildForBoard(graph, options({ board, manual: Object.fromEntries(Object.entries(manual).map(([l, p]) => [idOf(graph, l), p])), ...over }));

  said(at('esp32', { Y0: 'GPIO34' }).errors, /GPIO34 can only be an input/);
  said(at('nano', { Y0: 'A6' }).errors, /A6 can only be an input/);
  said(at('uno', { A0: 'D4', Y0: 'D4' }).errors, /D4 is assigned twice/);
  said(at('uno', { A0: 'A6' }).errors, /no usable pin A6/);
  said(at('esp32', { A0: 'GPIO6' }).errors, /no usable pin GPIO6/);
  said(at('uno', { A0: 'sr:0' }).errors, /shift registers are turned off/);
  said(at('uno', { A0: 'sr:1', A1: 'sr:1' }, { expanders: true }).errors, /shares a shift register bit/);
  said(at('uno', { A0: 'sr:64' }, { expanders: true }).errors, /no shift register bit/);
  said(at('uno', { A0: 'D0' }).warnings, /D0 is used for uploading/);
  said(at('esp32', { Y0: 'GPIO12' }).warnings, /GPIO12 is a boot-mode pin/);
  said(at('esp32', { A0: 'GPIO34' }).warnings, /10 kΩ resistor from it to 3\.3 V/);
  said(at('nano', { A0: 'A7' }).warnings, /10 kΩ resistor from it to 5 V/);
  assert.deepEqual(at('esp32', { A0: 'GPIO34' }, { inputMode: 'signal' }).warnings, []);

  const picked = at('uno', { A0: 'D9', Y1: 'A3' });
  assert.deepEqual(picked.errors, []);
  assert.match(picked.code, /PIN_IN_A0 = 9;/);
  assert.match(picked.code, /PIN_OUT_Y1 = A3;/);
});

test('one bit chosen by hand brings in just that chain', () => {
  const graph = wires(2, 2);
  const build = buildForBoard(graph, options({ expanders: true, manual: { [idOf(graph, 'Y0')]: 'sr:9' } }));
  assert.deepEqual(build.errors, []);
  assert.equal(build.plan.outputChain?.chips, 2);
  assert.equal(build.plan.inputChain, null);
});

test('circuits that cannot work on a board are explained', () => {
  said(buildForBoard(circuit([['INPUT', 'a']], []), options()).errors, /at least one connected OUTPUT/);
  said(buildForBoard(circuit([['OUTPUT', 'y']], []), options()).errors, /at least one connected OUTPUT/);

  const short = circuit([['INPUT', 'a'], ['INPUT', 'b'], ['OUTPUT', 'y']], [['a.Q', 'y.D'], ['b.Q', 'y.D']]);
  said(buildForBoard(short, options()).errors, /a and b drive the same wire.*short circuit/);

  const floating = buildForBoard(circuit([['INPUT', 'a'], ['AND', 'gate'], ['OUTPUT', 'y']], [['a.Q', 'gate.A'], ['gate.Y', 'y.D']]), options());
  assert.deepEqual(floating.errors, []);
  said(floating.warnings, /Unconnected inputs on gate/);

  const spare = buildForBoard(circuit([['INPUT', 'a'], ['INPUT', 'spare'], ['OUTPUT', 'y']], [['a.Q', 'y.D']]), options());
  said(spare.warnings, /spare isn't connected/);
  assert.equal(spare.circuit.signals.length, 2);
});

test('a clock runs from the board unless it is given a pin', () => {
  const graph = single('DFF');
  const clock = Object.values(graph.components).find((c) => c.kind === 'CLOCK')!;
  assert.match(buildForBoard(graph, options({ clockHz: 4 })).code, /HALF_PERIOD_MS = 125;/);
  const external = buildForBoard(graph, options({ manual: { [clock.id]: 'D12' } }));
  assert.doesNotMatch(external.code, /timerClock|HALF_PERIOD/);
  assert.match(external.code, /PIN_CLK_\w+ = 12;/);
});

test('moving a part does not rewire the board', () => {
  const graph = wires(3, 3);
  const before = buildForBoard(graph, options()).code;
  Object.values(graph.components).forEach((c, i) => { c.position = { x: -i * 50, y: -i * 80 }; });
  assert.equal(buildForBoard(graph, options()).code, before);
});

test('every library part has code for every board', () => {
  for (const board of ids) {
    const build = buildForBoard(everyPart(), options({ board, expanders: true }));
    assert.deepEqual(build.errors, [], board);
    assert.ok(build.code.length > 1000);
  }
});
