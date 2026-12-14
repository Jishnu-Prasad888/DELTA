// Every generated sketch is compiled and run on a mock board, then held to the
// simulator engine's outputs.

import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import test from 'node:test';

import { CASES } from './support/cases.ts';
import { hasCompiler, pcDevice } from './support/pc.ts';
import { compare } from './support/rig.ts';

test('generated sketches behave like the simulator', { skip: hasCompiler ? false : 'g++ is not installed' }, async (t) => {
  let checks = 0;
  const waiting = [...CASES];
  // One compiler per processor, not one per case all at once.
  await Promise.all(Array.from({ length: availableParallelism() }, async () => {
    for (let c = waiting.shift(); c; c = waiting.shift()) {
      const { name, graph, options, steps } = c;
      await t.test(name, async () => {
        const result = await compare(graph(), options, pcDevice, name, steps ?? 60);
        checks += result.checks;
      });
    }
  }));
  assert.ok(checks > 3000, `only ${checks} comparisons were made`);
});
