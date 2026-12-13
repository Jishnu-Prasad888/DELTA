import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyEdit, insertBeside } from '../src/model/merge.ts';
import { boundsOf } from '../src/model/group.ts';
import { splitWire } from '../src/model/graph.ts';
import { deserializeNetlist, serializeNetlist } from '../src/model/netlist.ts';
import { preloadCompositeComponents } from '../src/model/library.ts';
import { describeFocus } from '../src/tutor/focus.ts';
import { buildTutorPrompt } from '../src/tutor/prompt.ts';
import type { CircuitGraph, Component } from '../src/model/types.ts';

preloadCompositeComponents();

const load = (gate: string, label: string) => deserializeNetlist(JSON.stringify({
  version: 2,
  components: [{ kind: 'INPUT', label: 'A' }, { kind: 'INPUT', label: 'B' }, { kind: gate, label }, { kind: 'OUTPUT', label: 'Y' }],
  connections: [['A.Q', `${label}.A`], ['B.Q', `${label}.B`], [`${label}.Y`, 'Y.D']],
}));
const part = (g: CircuitGraph, label: string) => Object.values(g.components).find((c) => c.label === label) as Component;
const connections = (g: CircuitGraph) => JSON.parse(serializeNetlist(g)).connections.map((c: string[]) => c.join('>')).sort();

test('a new circuit goes beside the old one and leaves it alone', () => {
  const current = load('AND', 'AND 1');
  const { graph, added } = insertBeside(current, load('AND', 'AND 1'));
  assert.equal(graph.componentOrder.length, 8);
  for (const id of current.componentOrder) assert.equal(graph.components[id], current.components[id]);

  const old = boundsOf(current)!;
  const fresh = boundsOf(graph, added)!;
  assert.ok(fresh.left >= old.right + 4 || fresh.top >= old.bottom + 4, 'clear of the old circuit');

  const labels = Object.values(graph.components).map((c) => c.label);
  assert.equal(new Set(labels).size, labels.length, 'names stay unique');
  assert.ok(labels.includes('A 2') && labels.includes('AND 2'));
  assert.equal(connections(graph).length, 6);
});

test('an edit changes the circuit but keeps the layout', () => {
  const current = load('AND', 'AND 1');
  const next = applyEdit(current, load('OR', 'OR 1'));
  assert.deepEqual(part(next, 'OR 1').position, part(current, 'AND 1').position, 'the replacement takes its place');
  for (const label of ['A', 'B', 'Y']) assert.deepEqual(part(next, label).position, part(current, label).position);
  assert.equal(part(next, 'AND 1'), undefined);
  assert.deepEqual(connections(next), ['A.Q>OR 1.A', 'B.Q>OR 1.B', 'OR 1.Y>Y.D']);
});

test('a junction does not show up in what the tutor reads', () => {
  const g = load('AND', 'AND 1');
  const wire = Object.values(g.wires).find((w) => g.pins[w.fromPin!].componentId === part(g, 'A').id)!;
  const split = splitWire(g, wire.id, { x: 7, y: 3 }).graph;
  assert.deepEqual(connections(split), connections(g));
  assert.ok(!serializeNetlist(split).includes('JUNCTION'));
});

test('the tutor is told how the selected parts are wired', () => {
  const g = load('AND', 'AND 1');
  const about = describeFocus(g, [part(g, 'AND 1').id], [Object.keys(g.wires)[0] as never]);
  assert.deepEqual(about.names, ['AND 1', 'wire from A.Q']);
  assert.match(about.text, /`AND 1` \(AND\): A ← A\.Q; B ← B\.Q; Y → Y\.D/);
  const prompt = buildTutorPrompt([], 'replace this with an OR gate', { graph: g, netValues: {}, selectedLabels: [] }, about);
  assert.match(prompt, /asking about these/);
  assert.ok(prompt.includes(about.text));
});
