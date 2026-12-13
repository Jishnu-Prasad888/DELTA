import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundsOf, partsInBox, translateParts } from '../src/model/group.ts';
import { splitWire } from '../src/model/graph.ts';
import { deserializeNetlist } from '../src/model/netlist.ts';
import { preloadCompositeComponents } from '../src/model/library.ts';
import type { CircuitGraph, Component } from '../src/model/types.ts';

preloadCompositeComponents();

const graph = () => deserializeNetlist(JSON.stringify({
  version: 2,
  components: [{ kind: 'INPUT', label: 'A' }, { kind: 'NOT', label: 'N' }, { kind: 'OUTPUT', label: 'Y' }],
  connections: [['A.Q', 'N.A'], ['N.Y', 'Y.D']],
}));
const part = (g: CircuitGraph, label: string) => Object.values(g.components).find((c) => c.label === label) as Component;

test('a box selects whatever it touches, not only parts it starts before', () => {
  const g = graph();
  const n = part(g, 'N');
  const corner = { x: n.position.x + 2, y: n.position.y + 1 };
  assert.deepEqual(partsInBox(g, corner, { x: corner.x + 0.5, y: corner.y + 0.5 }), [n.id]);
  assert.deepEqual(partsInBox(g, corner, corner), [], 'a plain click selects nothing');
  const all = boundsOf(g)!;
  assert.equal(partsInBox(g, { x: all.left - 1, y: all.top - 1 }, { x: all.right + 1, y: all.bottom + 1 }).length, 3);
});

test('selected parts move together and the rest stay', () => {
  const g = graph();
  const [a, n, y] = ['A', 'N', 'Y'].map((l) => part(g, l));
  const moved = translateParts(g, [a.id, n.id], { x: 3, y: 2 });
  assert.deepEqual(moved.components[a.id].position, { x: a.position.x + 3, y: a.position.y + 2 });
  assert.deepEqual(moved.components[n.id].position, { x: n.position.x + 3, y: n.position.y + 2 });
  assert.equal(moved.components[y.id].position, y.position);
});

test('a connection inside the group takes its junction and corners along', () => {
  let g = graph();
  const [a, n] = ['A', 'N'].map((l) => part(g, l));
  const wire = Object.values(g.wires).find((w) => g.pins[w.fromPin!].componentId === a.id)!;
  g = splitWire(g, wire.id, { x: 7, y: 3 }).graph;
  const junction = Object.values(g.components).find((c) => c.kind === 'JUNCTION')!;

  const moved = translateParts(g, [a.id, n.id], { x: 0, y: 5 });
  assert.deepEqual(moved.components[junction.id].position, { x: 7, y: 8 });
  assert.ok(Object.values(moved.wires).some((w) => w.to.x === 7 && w.to.y === 8));

  const partly = translateParts(g, [a.id], { x: 0, y: 5 });
  assert.equal(partly.components[junction.id].position, junction.position, 'shared with a part that stayed');
});
