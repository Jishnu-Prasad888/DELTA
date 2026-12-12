import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeSpot } from '../src/interaction/placement.ts';
import { deserializeNetlist } from '../src/model/netlist.ts';
import { emptyGraph } from '../src/model/types.ts';
import { EXAMPLES } from '../src/model/examples.ts';
import { preloadCompositeComponents } from '../src/model/library.ts';

preloadCompositeComponents();

test('an empty canvas takes the part where it was asked for', () => {
  assert.deepEqual(freeSpot(emptyGraph(), 'AND', { x: 3, y: 4 }), { x: 3, y: 4 });
});

test('a part asked for on top of another moves clear of it', () => {
  const graph = deserializeNetlist(JSON.stringify(EXAMPLES[0].circuit));
  const taken = Object.values(graph.components)[0].position;
  const spot = freeSpot(graph, 'AND', { x: taken.x, y: taken.y });
  for (const c of Object.values(graph.components)) {
    const clear = Math.abs(c.position.x - spot.x) >= 2 || Math.abs(c.position.y - spot.y) >= 2;
    assert.ok(clear, `${spot.x},${spot.y} overlaps ${c.label}`);
  }
});
