import assert from 'node:assert/strict';
import test from 'node:test';

import { preserveComponentLayout } from '../src/model/graph.ts';
import { deserializeNetlist } from '../src/model/netlist.ts';

const CIRCUIT = JSON.stringify({
  version: 2,
  components: [
    { kind: 'INPUT', label: 'A' },
    { kind: 'NOT', label: 'N1' },
    { kind: 'OUTPUT', label: 'Q' },
  ],
  connections: [
    ['A.Q', 'N1.A'],
    ['N1.Y', 'Q.D'],
  ],
});

test('code saves preserve the layout of components with matching labels', () => {
  const previous = deserializeNetlist(CIRCUIT);
  const movedComponents = { ...previous.components };
  previous.componentOrder.forEach((id, index) => {
    movedComponents[id] = {
      ...movedComponents[id],
      position: { x: 20 + index * 7, y: 30 + index * 5 },
      rotation: index === 1 ? 90 : 0,
    };
  });
  const moved = { ...previous, components: movedComponents };

  const applied = preserveComponentLayout(deserializeNetlist(CIRCUIT), moved);

  for (const component of Object.values(applied.components)) {
    const prior = Object.values(moved.components).find(candidate => candidate.label === component.label);
    assert.deepEqual(component.position, prior?.position);
    assert.equal(component.rotation, prior?.rotation);
  }
});

test('new code components keep their auto-layout position', () => {
  const previous = deserializeNetlist(CIRCUIT);
  const next = deserializeNetlist(JSON.stringify({
    version: 2,
    components: [
      { kind: 'INPUT', label: 'A' },
      { kind: 'NOT', label: 'N1' },
      { kind: 'OUTPUT', label: 'Q' },
      { kind: 'OUTPUT', label: 'EXTRA' },
    ],
    connections: [
      ['A.Q', 'N1.A'],
      ['N1.Y', 'Q.D'],
    ],
  }));
  const extraBefore = Object.values(next.components).find(component => component.label === 'EXTRA');

  const applied = preserveComponentLayout(next, previous);
  const extraAfter = Object.values(applied.components).find(component => component.label === 'EXTRA');

  assert.deepEqual(extraAfter?.position, extraBefore?.position);
});
