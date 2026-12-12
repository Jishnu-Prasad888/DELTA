import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Flow, GATE_DELAY } from '../src/visualize/flow.ts';
import { deserializeNetlist } from '../src/model/netlist.ts';
import { preloadCompositeComponents } from '../src/model/library.ts';
import { truthTable } from '../src/analysis/logic.ts';
import { EXAMPLES } from '../src/model/examples.ts';
import type { CircuitGraph, ComponentId, LogicBitX } from '../src/model/types.ts';

preloadCompositeComponents();

const load = (circuit: unknown) => deserializeNetlist(JSON.stringify(circuit));
const example = (title: string) => load(EXAMPLES.find((e) => e.title === title)!.circuit);
const part = (g: CircuitGraph, label: string) => Object.values(g.components).find((c) => c.label === label)!;
const reads = (f: Flow, label: string): LogicBitX => f.pins.get(part(f.graph, label).pinIds[0]) ?? 'X';
const run = (f: Flow) => { for (let i = 0; i < 200 && f.busy; i++) f.advance(f.now + 5); };

test('a change reaches the output only after travelling there', () => {
  const g = load({ version: 2, name: 't', components: [{ kind: 'INPUT', label: 'A' }, { kind: 'NOT', label: 'N' }, { kind: 'OUTPUT', label: 'Y' }], connections: [['A.Q', 'N.A'], ['N.Y', 'Y.D']] });
  const f = new Flow(g, new Map());
  assert.equal(reads(f, 'Y'), 1);

  f.setSource(part(g, 'A').id, 1);
  f.advance(GATE_DELAY);
  assert.equal(reads(f, 'Y'), 1, 'still the old value');
  run(f);
  assert.equal(reads(f, 'Y'), 0);
  assert.equal(f.busy, false);
});

test('once settled it agrees with the truth table', () => {
  for (const title of ['Half adder', '2-to-1 selector']) {
    const g = example(title);
    const result = truthTable(g);
    assert.ok(result.ok);
    const f = new Flow(g, new Map());
    for (const row of result.table.rows) {
      result.table.inputs.forEach((s, i) => f.setSource(s.id as ComponentId, row.in[i]));
      run(f);
      assert.deepEqual(result.table.outputs.map((o) => f.pins.get(g.components[o.id as ComponentId].pinIds[0])), row.out, `${title} ${row.in}`);
    }
  }
});

test('a latch keeps what it was told', () => {
  const g = example('Memory from two gates');
  const f = new Flow(g, new Map());
  const [r, s] = [part(g, 'R').id, part(g, 'S').id];
  f.setSource(s, 1); run(f);
  f.setSource(s, 0); run(f);
  const held = reads(f, 'Q');
  f.setSource(r, 1); run(f);
  f.setSource(r, 0); run(f);
  assert.notEqual(held, reads(f, 'Q'));
  assert.ok(held !== 'X' && reads(f, 'Q') !== 'X');
});

test('a flip-flop takes D on the rising clock edge only', () => {
  const g = example('Clocked flip-flop');
  const f = new Flow(g, new Map());
  const [clk, d] = [part(g, 'CLK').id, part(g, 'D').id];
  f.setSource(d, 1); run(f);
  assert.equal(reads(f, 'Q'), 0);
  f.setSource(clk, 1); run(f);
  assert.equal(reads(f, 'Q'), 1);
  f.setSource(d, 0); run(f);
  f.setSource(clk, 0); run(f);
  assert.equal(reads(f, 'Q'), 1);
});

test('a loop that never settles does not hang', () => {
  const g = load({ version: 2, name: 't', components: [{ kind: 'INPUT', label: 'E' }, { kind: 'NAND', label: 'N' }], connections: [['E.Q', 'N.A'], ['N.Y', 'N.B']] });
  const f = new Flow(g, new Map(), new Map());
  f.setSource(part(g, 'E').id, 1);
  f.advance(1e6);
  assert.ok(f.now >= 1e6);
});
