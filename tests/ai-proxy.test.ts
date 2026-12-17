import assert from 'node:assert/strict';
import test from 'node:test';

import { preloadCompositeComponents } from '../src/model/library.ts';
import { deserializeNetlist } from '../src/model/netlist.ts';
import {
  componentCatalog,
  extractNetlistJson,
  validateNetlist,
} from '../src/services/circuitPrompt.ts';
import { getProvider, PROVIDERS } from '../cli-proxy/providers.mjs';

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

test('every agent CLI is run with its tools held back', () => {
  const run = (id: string) => getProvider(id)!.args('PROMPT', 'MODEL');
  assert.deepEqual(PROVIDERS.map((p) => p.id), ['claude', 'codex', 'cursor', 'opencode', 'antigravity', 'kiro']);
  assert.match(run('claude').join(' '), /--tools  /);
  assert.match(run('codex').join(' '), /--sandbox read-only/);
  assert.match(run('cursor').join(' '), /--mode ask/);
  assert.ok(!run('cursor').includes('--force'));
  assert.ok(run('kiro').includes('--trust-tools='));

  const opencode = getProvider('opencode')!;
  assert.deepEqual(run('opencode'), ['run', '--standalone', '--archived', '--agent', 'delta', '--model', 'MODEL']);
  assert.equal(opencode.promptVia, 'stdin');
  const agent = JSON.parse(opencode.env!.OPENCODE_CONFIG_CONTENT).agents.delta;
  assert.deepEqual(agent.permissions, [{ action: '*', resource: '*', effect: 'deny' }]);
});
