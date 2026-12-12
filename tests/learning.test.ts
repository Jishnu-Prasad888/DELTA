import assert from 'node:assert/strict';
import test from 'node:test';

import { preloadCompositeComponents } from '../src/model/library.ts';
import { deserializeNetlist } from '../src/model/netlist.ts';
import { deserializeGraph, serializeGraph } from '../src/model/serialization.ts';
import { EXAMPLES } from '../src/model/examples.ts';
import { validateNetlist } from '../src/services/circuitPrompt.ts';
import { covers, expression, kmap, minimize, mintermsOf, truthTable } from '../src/analysis/logic.ts';
import { buildTutorPrompt } from '../src/tutor/prompt.ts';

preloadCompositeComponents();

const load = (i: number) => deserializeNetlist(JSON.stringify(EXAMPLES[i].circuit));
const column = (i: number, output: string) => {
  const result = truthTable(load(i));
  assert.ok(result.ok);
  const k = result.table.outputs.findIndex((o) => o.label === output);
  return result.table.rows.map((r) => r.out[k]).join('');
};

test('every example circuit is valid and survives saving and reopening', () => {
  for (const example of EXAMPLES) {
    assert.deepEqual(validateNetlist(JSON.stringify(example.circuit)), [], example.title);
    const graph = deserializeNetlist(JSON.stringify(example.circuit));
    const reopened = deserializeGraph(serializeGraph(graph));
    assert.equal(reopened.componentOrder.length, example.circuit.components.length, example.title);
  }
});

test('truth tables match the circuit', () => {
  assert.equal(column(0, 'Sum'), '0110');
  assert.equal(column(0, 'Carry'), '0001');
  // Y follows A when S=0 and B when S=1
  const mux = truthTable(load(1));
  assert.ok(mux.ok);
  const names = mux.table.inputs.map((s) => s.label);
  for (const row of mux.table.rows) {
    const v = Object.fromEntries(names.map((n, i) => [n, row.in[i]]));
    assert.equal(row.out[0], v.S ? v.B : v.A);
  }
});

test('circuits with memory get an explanation instead of a truth table', () => {
  for (const i of [2, 3]) {
    const result = truthTable(load(i));
    assert.equal(result.ok, false, EXAMPLES[i].title);
  }
});

test('minimised terms cover exactly the minterms, for every 3-variable function', () => {
  for (let f = 0; f < 256; f++) {
    const minterms = [0, 1, 2, 3, 4, 5, 6, 7].filter((m) => (f >> m) & 1);
    const terms = minimize(minterms, 3);
    for (let m = 0; m < 8; m++) {
      assert.equal(terms.some((t) => covers(t, m)), minterms.includes(m), `f=${f} m=${m}`);
    }
  }
});

test('expressions are readable', () => {
  const result = truthTable(load(0));
  assert.ok(result.ok);
  const names = result.table.inputs.map((s) => s.label);
  assert.equal(expression(minimize(mintermsOf(result.table, 1), 2), names), 'A·B');
  assert.equal(expression(minimize([0, 1, 2, 3], 2), names), '1');
  assert.equal(expression([], names), '0');
  assert.equal(expression(minimize([1, 2], 2), names), 'A′·B + A·B′');
});

test('karnaugh maps use gray code', () => {
  const map = kmap(['A', 'B', 'C', 'D']);
  assert.ok(map);
  assert.deepEqual(map.colCodes, ['00', '01', '11', '10']);
  assert.deepEqual(map.cells[2], [12, 13, 15, 14]);
  assert.equal(kmap(['A']), null);
});

test('the tutor prompt carries the live circuit and the conversation', () => {
  const graph = load(0);
  const prompt = buildTutorPrompt(
    [
      { id: '1', role: 'user', content: 'What is this?', createdAt: 0 },
      { id: '2', role: 'assistant', content: 'A half adder.', createdAt: 1 },
    ],
    'Why is Carry low?',
    { graph, netValues: {}, selectedLabels: ['AND 1'] },
  );
  assert.match(prompt, /"XOR 1\.A"/);
  assert.match(prompt, /A B \| Sum Carry/);
  assert.match(prompt, /selected: AND 1/);
  assert.match(prompt, /Tutor: A half adder\./);
  assert.match(prompt, /Why is Carry low\?$/);
});
