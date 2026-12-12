import test from 'node:test';
import assert from 'node:assert/strict';
import { deserializeNetlist } from '../src/model/netlist.ts';
import { getComponentDef, type CircuitGraph, type Vec2 } from '../src/model/types.ts';
import { EXAMPLES } from '../src/model/examples.ts';
import { branchPoints, layoutWires, netStrokes } from '../src/wire/layout.ts';
import { preloadCompositeComponents } from '../src/model/library.ts';

preloadCompositeComponents();

const load = (i: number) => deserializeNetlist(JSON.stringify(EXAMPLES[i].circuit));

function segments(graph: CircuitGraph) {
  return [...layoutWires(graph)].flatMap(([id, path]) =>
    path.slice(1).map((b, i) => ({ net: graph.wires[id].netId, a: path[i], b })));
}

/** Length that two segments run along the same line. */
function shared(p: { a: Vec2; b: Vec2 }, q: { a: Vec2; b: Vec2 }): number {
  for (const [at, along] of [['y', 'x'], ['x', 'y']] as const) {
    if (p.a[at] !== p.b[at] || q.a[at] !== q.b[at] || p.a[at] !== q.a[at]) continue;
    return Math.min(Math.max(p.a[along], p.b[along]), Math.max(q.a[along], q.b[along]))
      - Math.max(Math.min(p.a[along], p.b[along]), Math.min(q.a[along], q.b[along]));
  }
  return 0;
}

for (const [i, example] of EXAMPLES.entries()) {
  test(`${example.title}: unrelated wires never share a line or cross a part`, () => {
    const graph = load(i);
    const all = segments(graph);
    for (const p of all) {
      assert.ok(p.a.x === p.b.x || p.a.y === p.b.y, 'segments are orthogonal');
      for (const q of all) if (p.net !== q.net) assert.ok(shared(p, q) <= 0, `overlap at ${JSON.stringify([p, q])}`);
      for (const comp of Object.values(graph.components)) {
        const def = getComponentDef(comp.kind)!;
        const { x, y } = comp.position;
        const inside = Math.max(p.a.x, p.b.x) > x + 0.2 && Math.min(p.a.x, p.b.x) < x + def.width - 0.2
          && Math.max(p.a.y, p.b.y) > y + 0.2 && Math.min(p.a.y, p.b.y) < y + def.height - 0.2;
        assert.ok(!inside, `wire runs through ${comp.label}`);
      }
    }
  });
}

test('a half adder dots only where wires branch', () => {
  assert.equal(new Set(branchPoints(load(0)).map((b) => b.net)).size, 2, 'A and B each branch to two gates');
});

for (const [i, example] of EXAMPLES.entries()) {
  test(`${example.title}: nothing shows through underneath a hop`, () => {
    for (const [, stroke] of netStrokes(load(i))) {
      for (const hop of stroke.hops) {
        const middle = (hop.from.x + hop.to.x) / 2;
        for (const line of stroke.lines) {
          const under = line.from.y === hop.from.y && line.to.y === hop.from.y
            && Math.min(line.from.x, line.to.x) < middle && Math.max(line.from.x, line.to.x) > middle;
          assert.ok(!under, `straight line under the hop at ${middle},${hop.from.y}`);
        }
      }
    }
  });
}

test('routing a hundred wires is quick enough to redo while dragging', () => {
  const components = [{ kind: 'INPUT', label: 'A' }, { kind: 'INPUT', label: 'B' }];
  const connections: [string, string][] = [];
  for (let i = 1; i <= 50; i++) {
    components.push({ kind: 'AND', label: `G${i}` });
    connections.push([i % 2 ? 'A.Q' : 'B.Q', `G${i}.A`], [i > 1 ? `G${i - 1}.Y` : 'B.Q', `G${i}.B`]);
  }
  const graph = deserializeNetlist(JSON.stringify({ version: 2, name: 'big', components, connections }));
  const started = performance.now();
  layoutWires(graph);
  const ms = performance.now() - started;
  console.log(`routed ${Object.keys(graph.wires).length} wires in ${ms.toFixed(0)}ms`);
  assert.ok(ms < 1500);
});
