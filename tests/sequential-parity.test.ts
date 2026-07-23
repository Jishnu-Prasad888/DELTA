import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { tick } from '../src/simulation/simulation.ts';
import {
  bitToSignal,
  mkBit,
  registerCustomComponent,
  signalToBit,
} from '../src/model/types.ts';
import { DeltaSim, initSync } from '../src/wasm/delta_sim.js';

initSync(readFileSync(new URL('../src/wasm/delta_sim_bg.wasm', import.meta.url)));

const KINDS = {
  DFF: 11,
  JKFF: 13,
  SHIFT4: 16,
  CTR4: 17,
};

function makeHarness(kind, dataNames, outputNames) {
  registerCustomComponent({
    kind,
    width: 4,
    height: Math.max(dataNames.length + 1, outputNames.length, 2),
    inputs: ['CLK', ...dataNames].map((name, index) => ({ name, offsetX: 0, offsetY: index + 1, width: 1 })),
    outputs: outputNames.map((name, index) => ({ name, offsetX: 4, offsetY: index + 1, width: 1 })),
    custom: true,
    sequential: true,
    edge: 'rising',
    clockIndex: 0,
  });

  const dataCount = dataNames.length;
  const outputStart = dataCount + 1;
  const pinIds = Array.from({ length: 1 + dataCount + outputNames.length }, (_, index) => `p${index}`);
  const pins = {};
  pinIds.forEach((id, index) => {
    const isInput = index <= dataCount;
    const netIndex = isInput ? index : outputStart + index - dataCount - 1;
    pins[id] = {
      id,
      componentId: 'seq',
      name: isInput ? ['CLK', ...dataNames][index] : outputNames[index - dataCount - 1],
      direction: isInput ? 'input' : 'output',
      localOffset: { x: isInput ? 0 : 4, y: index + 1 },
      netId: `n${netIndex}`,
    };
  });

  pins.clockOut = {
    id: 'clockOut', componentId: 'clock', name: 'Q', direction: 'output',
    localOffset: { x: 2, y: 1 }, netId: 'n0',
  };

  const netCount = outputStart + outputNames.length;
  const nets = {};
  for (let index = 0; index < netCount; index++) {
    nets[`n${index}`] = {
      id: `n${index}`,
      pinIds: [], wireIds: [], junctionIds: [], value: mkBit(0),
    };
  }

  const graph = {
    components: {
      clock: { id: 'clock', kind: 'CLOCK', position: { x: 0, y: 0 }, rotation: 0, pinIds: ['clockOut'] },
      seq: { id: 'seq', kind, position: { x: 4, y: 0 }, rotation: 0, pinIds },
    },
    pins,
    nets,
    wires: {},
    junctions: {},
    componentOrder: ['clock', 'seq'],
  };

  const flat = {
    components: [
      { idx: 0, kind: 5, inputs: [], output: [0], truth_table: [] },
      {
        idx: 1,
        kind: KINDS[kind],
        inputs: Array.from({ length: dataCount + 1 }, (_, index) => index),
        output: Array.from({ length: outputNames.length }, (_, index) => outputStart + index),
        truth_table: [],
      },
    ],
    nets: Array.from({ length: netCount }, (_, idx) => ({ idx, value: 0 })),
  };

  const wasm = new DeltaSim(JSON.stringify(flat));
  let values = Object.fromEntries(Array.from({ length: netCount }, (_, index) => [`n${index}`, mkBit(0)]));
  let state = {};

  function setData(bits) {
    bits.forEach((bit, index) => {
      values[`n${index + 1}`] = bitToSignal(bit);
      wasm.set_net_value(index + 1, bit);
    });
  }

  function pulse(bits = []) {
    setData(bits);
    let result = tick(graph, values, state, 1);
    values = result.netValues;
    state = result.componentState;
    wasm.clock_tick();

    const jsOutputs = outputNames.map((_, index) => {
      const bit = signalToBit(values[`n${outputStart + index}`]);
      return bit === 'X' ? 2 : bit;
    });
    const wasmOutputs = Array.from(wasm.get_net_values().slice(outputStart, outputStart + outputNames.length));
    assert.deepEqual(jsOutputs, wasmOutputs);

    result = tick(graph, values, state, 0);
    values = result.netValues;
    state = result.componentState;
    wasm.clock_tick();
    return jsOutputs;
  }

  return { pulse, free: () => wasm.free() };
}

test('DFF JS and WASM traces match', () => {
  const harness = makeHarness('DFF', ['D'], ['Q']);
  assert.deepEqual(harness.pulse([1]), [1]);
  assert.deepEqual(harness.pulse([0]), [0]);
  harness.free();
});

test('JKFF JS and WASM traces match', () => {
  const harness = makeHarness('JKFF', ['J', 'K'], ['Q']);
  assert.deepEqual(harness.pulse([1, 0]), [1]);
  assert.deepEqual(harness.pulse([1, 1]), [0]);
  assert.deepEqual(harness.pulse([0, 0]), [0]);
  harness.free();
});

test('counter and shift register JS and WASM traces match', () => {
  const counter = makeHarness('CTR4', [], ['Q3', 'Q2', 'Q1', 'Q0']);
  assert.deepEqual(counter.pulse(), [0, 0, 0, 1]);
  assert.deepEqual(counter.pulse(), [0, 0, 1, 0]);
  counter.free();

  const shift = makeHarness('SHIFT4', ['SIN'], ['Q3', 'Q2', 'Q1', 'Q0']);
  assert.deepEqual(shift.pulse([1]), [1, 0, 0, 0]);
  assert.deepEqual(shift.pulse([0]), [0, 1, 0, 0]);
  assert.deepEqual(shift.pulse([1]), [1, 0, 1, 0]);
  shift.free();
});
