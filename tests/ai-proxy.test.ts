import assert from 'node:assert/strict';
import test from 'node:test';

import { preloadCompositeComponents } from '../src/model/library.ts';
import { deserializeNetlist } from '../src/model/netlist.ts';
import {
  componentCatalog,
  extractNetlistJson,
  validateNetlist,
} from '../src/services/circuitPrompt.ts';

preloadCompositeComponents();

const HALF_ADDER = {
  version: 2,
  name: 'Half adder',
  components: [
    { kind: 'INPUT', label: 'A' },
    { kind: 'INPUT', label: 'B' },
    { kind: 'HALF_ADDER', label: 'HA1' },
    { kind: 'OUTPUT', label: 'S' },
    { kind: 'OUTPUT', label: 'C' },
  ],
  connections: [] as [string, string][],
};

test('catalog lists library components with their pin names', () => {
  const catalog = componentCatalog();
  assert.match(catalog, /- AND: inputs \[A, B\] → outputs \[Y\]/);
  assert.match(catalog, /- INPUT: inputs \[none\] → outputs \[Q\]/);
  assert.doesNotMatch(catalog, /JUNCTION/);
});

test('extracts netlist JSON from fenced, bare and chatty answers', () => {
  const json = JSON.stringify(HALF_ADDER);
  for (const answer of [
    '```json\n' + json + '\n```',
    json,
    'Sure! Here it is:\n```\n' + json + '\n```\nLet me know.',
    'Here you go: ' + json + ' Enjoy.',
  ]) {
    const out = extractNetlistJson(answer);
    assert.ok(out, answer);
    assert.equal(JSON.parse(out!).name, 'Half adder');
  }
  assert.equal(extractNetlistJson('I cannot help with that.'), null);
});

test('a valid AI netlist passes validation and loads', () => {
  const code = JSON.stringify({
    version: 2,
    components: [
      { kind: 'INPUT', label: 'A' },
      { kind: 'INPUT', label: 'B' },
      { kind: 'AND', label: 'G1' },
      { kind: 'OUTPUT', label: 'Y' },
    ],
    connections: [
      ['A.Q', 'G1.A'],
      ['B.Q', 'G1.B'],
      ['G1.Y', 'Y.D'],
    ],
  });
  assert.deepEqual(validateNetlist(code), []);
  const graph = deserializeNetlist(code);
  assert.equal(graph.componentOrder.length, 4);
  assert.equal(Object.keys(graph.nets).length, 3);
});

test('validation catches what the loader would reject or silently drop', () => {
  const problems = validateNetlist(JSON.stringify({
    version: 2,
    components: [
      { kind: 'INPUT', label: 'A' },
      { kind: 'INPUT', label: 'A' },
      { kind: 'FLUX_CAPACITOR', label: 'F1' },
      { kind: 'AND', label: 'G1' },
    ],
    connections: [
      ['A.Q', 'G1.A'],
      ['A.Q', 'G1.A'],
      ['A.OUT', 'G1.B'],
      ['NOPE.Y', 'G1.B'],
    ],
  }));
  const all = problems.join('\n');
  assert.match(all, /Duplicate label "A"/);
  assert.match(all, /Unknown component kind "FLUX_CAPACITOR"/);
  assert.match(all, /no pin "OUT"/);
  assert.match(all, /unknown label in "NOPE\.Y"/);
  assert.match(all, /"G1\.A" is connected more than once/);

  assert.match(validateNetlist('{not json').join(), /Not valid JSON/);
  assert.match(validateNetlist('{"version":1,"components":[],"connections":[]}').join(), /version/);
});
