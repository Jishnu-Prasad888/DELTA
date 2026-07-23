import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { evaluate, tick } from '../src/simulation/simulation.ts';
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
  SHIFT_LEFT4: 23,
  ASYNC_DOWN4: 27,
  MOD6: 30,
  DELAY4: 31,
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

test('down counter, modulo counter, left shift, and delay traces match', () => {
  const down = makeHarness('ASYNC_DOWN4', [], ['Q3', 'Q2', 'Q1', 'Q0']);
  assert.deepEqual(down.pulse(), [1, 1, 1, 1]);
  down.free();

  const mod6 = makeHarness('MOD6', [], ['Q2', 'Q1', 'Q0']);
  for (let i = 0; i < 5; i++) mod6.pulse();
  assert.deepEqual(mod6.pulse(), [0, 0, 0]);
  mod6.free();

  const left = makeHarness('SHIFT_LEFT4', ['SIN'], ['Q3', 'Q2', 'Q1', 'Q0']);
  assert.deepEqual(left.pulse([1]), [0, 0, 0, 1]);
  assert.deepEqual(left.pulse([0]), [0, 0, 1, 0]);
  left.free();

  const delay = makeHarness('DELAY4', ['D'], ['Q']);
  assert.deepEqual(delay.pulse([1]), [0]);
  assert.deepEqual(delay.pulse([0]), [0]);
  assert.deepEqual(delay.pulse([0]), [0]);
  assert.deepEqual(delay.pulse([0]), [0]);
  assert.deepEqual(delay.pulse([0]), [1]);
  delay.free();
});

test('16:1 mux selects the same input in JS and WASM', () => {
  const inputNames = ['S3', 'S2', 'S1', 'S0', ...Array.from({ length: 16 }, (_, i) => `I${i}`)];
  registerCustomComponent({
    kind: 'MUX16', width: 4, height: 20,
    inputs: inputNames.map((name, index) => ({ name, offsetX: 0, offsetY: index + 1, width: 1 })),
    outputs: [{ name: 'Y', offsetX: 4, offsetY: 1, width: 1 }],
    custom: true,
  });

  const pins = {};
  inputNames.forEach((name, index) => {
    pins[`p${index}`] = {
      id: `p${index}`, componentId: 'mux', name, direction: 'input',
      localOffset: { x: 0, y: index + 1 }, netId: `n${index}`,
    };
  });
  pins.out = {
    id: 'out', componentId: 'mux', name: 'Y', direction: 'output',
    localOffset: { x: 4, y: 1 }, netId: 'n20',
  };

  const bits = [1, 0, 1, 0, ...Array(16).fill(0)];
  bits[4 + 10] = 1;
  const values = Object.fromEntries(bits.map((bit, index) => [`n${index}`, mkBit(bit)]));
  values.n20 = mkBit(0);
  const graph = {
    components: { mux: { id: 'mux', kind: 'MUX16', position: { x: 0, y: 0 }, rotation: 0, pinIds: [...inputNames.map((_, i) => `p${i}`), 'out'] } },
    pins,
    nets: Object.fromEntries(Array.from({ length: 21 }, (_, index) => [`n${index}`, { id: `n${index}`, pinIds: [], wireIds: [], junctionIds: [], value: values[`n${index}`] }])),
    wires: {}, junctions: {}, componentOrder: ['mux'],
  };

  const js = evaluate(graph, values, 0);
  const flat = {
    components: [{ idx: 0, kind: 19, inputs: Array.from({ length: 20 }, (_, index) => index), output: [20], truth_table: [] }],
    nets: Array.from({ length: 21 }, (_, idx) => ({ idx, value: idx < 20 ? bits[idx] : 0 })),
  };
  const wasm = new DeltaSim(JSON.stringify(flat));
  assert.equal(signalToBit(js.n20), 1);
  assert.equal(wasm.get_net_values()[20], 1);
  wasm.free();
});
