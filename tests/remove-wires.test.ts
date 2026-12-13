import assert from 'node:assert/strict';
import test from 'node:test';
import { addComponent, connectPinsWithWire, emptyGraph, removeWires, splitWire } from '../src/model/graph.ts';
import type { CircuitGraph, ComponentId, WireId } from '../src/model/types.ts';

function build() {
  let graph: CircuitGraph = emptyGraph();
  const ids: ComponentId[] = [];
  for (const [kind, x, y] of [['INPUT', 0, 0], ['NOT', 8, 0], ['OUTPUT', 8, 6]] as const) {
    const added = addComponent(graph, kind, { x, y });
    graph = added.graph;
    ids.push(added.componentId);
  }
  const [input, not, output] = ids.map((id) => graph.components[id].pinIds);
  return { graph, from: input[0], a: not[0], b: output[0] };
}

const wireTo = (graph: CircuitGraph, pin: string) =>
  Object.values(graph.wires).find((w) => w.toPin === pin || w.fromPin === pin)!.id;

test('deleting the only wire disconnects both pins', () => {
  const { graph, from, a } = build();
  const wired = connectPinsWithWire(graph, from, a);
  const result = removeWires(wired, [wireTo(wired, a)]);
  assert.equal(result.pins[from].netId, null);
  assert.equal(result.pins[a].netId, null);
  assert.deepEqual(Object.keys(result.nets), []);
});

test('deleting one branch keeps the other connected', () => {
  const { graph, from, a, b } = build();
  const wired = connectPinsWithWire(connectPinsWithWire(graph, from, a), from, b);
  const result = removeWires(wired, [wireTo(wired, b)]);
  assert.equal(result.pins[b].netId, null);
  assert.ok(result.pins[a].netId);
  assert.equal(result.pins[a].netId, result.pins[from].netId);
});

test('cutting a trunk splits the connection and keeps what is still wired together', () => {
  const { graph, from, a, b } = build();
  const wired = connectPinsWithWire(graph, from, a);
  const split = splitWire(wired, wireTo(wired, a), { x: 5, y: 1 });
  // Hang the second target off the junction, then cut the piece from the driver.
  const tee = connectPinsWithWire(split.graph, split.junctionPinId, b);
  const trunk = Object.values(tee.wires).find((w) => w.fromPin === from)!.id;
  const result = removeWires(tee, [trunk as WireId]);
  assert.equal(result.pins[from].netId, null);
  assert.ok(result.pins[a].netId);
  assert.equal(result.pins[a].netId, result.pins[b].netId);
  for (const wire of Object.values(result.wires)) assert.ok(result.nets[wire.netId].wireIds.includes(wire.id));
});

test('a junction left without wires is removed', () => {
  const { graph, from, a } = build();
  const wired = connectPinsWithWire(graph, from, a);
  const split = splitWire(wired, wireTo(wired, a), { x: 5, y: 1 });
  const result = removeWires(split.graph, Object.keys(split.graph.wires) as WireId[]);
  assert.equal(Object.values(result.components).filter((c) => c.kind === 'JUNCTION').length, 0);
  assert.deepEqual(Object.keys(result.nets), []);
});
