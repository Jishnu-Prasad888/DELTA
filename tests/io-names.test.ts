import assert from 'node:assert/strict';
import test from 'node:test';

import { addComponent, getIoNameIssues, renameIoComponent } from '../src/model/graph.ts';
import { emptyGraph } from '../src/model/types.ts';

test('input and output names must be unique regardless of case or whitespace', () => {
  const inputResult = addComponent(emptyGraph(), 'INPUT', { x: 0, y: 0 });
  const outputResult = addComponent(inputResult.graph, 'OUTPUT', { x: 4, y: 0 });
  const renamedInput = renameIoComponent(outputResult.graph, inputResult.componentId, ' Data ');

  assert.equal(renamedInput.error, null);
  assert.equal(renamedInput.graph.components[inputResult.componentId].label, 'Data');

  const duplicate = renameIoComponent(renamedInput.graph, outputResult.componentId, ' data ');
  assert.equal(duplicate.error, 'An input or output named "data" already exists.');
  assert.equal(duplicate.graph, renamedInput.graph);

  const renamedOutput = renameIoComponent(renamedInput.graph, outputResult.componentId, 'Result');
  assert.equal(renamedOutput.error, null);
  assert.equal(renamedOutput.graph.components[outputResult.componentId].label, 'Result');
});

test('input and output names cannot be empty', () => {
  const result = addComponent(emptyGraph(), 'INPUT', { x: 0, y: 0 });
  const renamed = renameIoComponent(result.graph, result.componentId, '   ');
  assert.equal(renamed.error, 'Name is required.');
  assert.equal(renamed.graph, result.graph);
});

test('generated input names do not collide with existing input/output labels', () => {
  const outputResult = addComponent(emptyGraph(), 'OUTPUT', { x: 0, y: 0 });
  const renamedOutput = renameIoComponent(outputResult.graph, outputResult.componentId, ' in 1 ');

  const inputResult = addComponent(renamedOutput.graph, 'INPUT', { x: 4, y: 0 });
  assert.equal(inputResult.graph.components[inputResult.componentId].label, 'IN 2');
});

test('I/O naming issues report invalid imported graphs', () => {
  const inputResult = addComponent(emptyGraph(), 'INPUT', { x: 0, y: 0 });
  const outputResult = addComponent(inputResult.graph, 'OUTPUT', { x: 4, y: 0 });
  const unnamedResult = addComponent(outputResult.graph, 'INPUT', { x: 8, y: 0 });
  const input = unnamedResult.graph.components[inputResult.componentId];
  const output = unnamedResult.graph.components[outputResult.componentId];
  const unnamed = unnamedResult.graph.components[unnamedResult.componentId];
  const graph = {
    ...unnamedResult.graph,
    components: {
      ...unnamedResult.graph.components,
      [input.id]: { ...input, label: 'Data' },
      [output.id]: { ...output, label: ' data ' },
      [unnamed.id]: { ...unnamed, label: undefined },
    },
  };

  assert.deepEqual(getIoNameIssues(graph), {
    missingCount: 1,
    duplicateNames: ['Data'],
  });
});
