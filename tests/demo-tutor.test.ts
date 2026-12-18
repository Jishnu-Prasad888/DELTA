// Every scripted answer must offer only circuits the app can really load.

import assert from 'node:assert/strict';
import test from 'node:test';

import { SCRIPTS } from '../src/demo/script.ts';
import { truthTable } from '../src/analysis/logic.ts';
import { preloadCompositeComponents } from '../src/model/library.ts';
import { deserializeNetlist } from '../src/model/netlist.ts';
import { extractNetlistJson, validateNetlist } from '../src/services/circuitPrompt.ts';
import { FULL_ADDER } from '../src/demo/script.ts';

preloadCompositeComponents();

test('scripted circuits are valid', () => {
  for (const script of SCRIPTS) {
    for (const labels of [new Set<string>(), new Set(['XOR 1', 'AND 1', 'Sum', 'Carry'])]) {
      const answer = script.answer(labels);
      const netlist = extractNetlistJson(answer);
      if (netlist) assert.deepEqual(validateNetlist(netlist), [], script.question);
      else assert.doesNotMatch(answer, /```/);
    }
  }
});

test('the scripted full adder adds', () => {
  const result = truthTable(deserializeNetlist(JSON.stringify(FULL_ADDER)));
  assert.ok(result.ok);
  const { inputs, outputs, rows } = result.table;
  for (const row of rows) {
    const ones = row.in.reduce<number>((n, v) => n + v, 0);
    const value = (label: string) => row.out[outputs.findIndex((o) => o.label === label)];
    assert.equal(inputs.length, 3);
    assert.deepEqual([value('Cout'), value('S')], [ones >> 1, ones & 1]);
  }
});
