// Compiles sketches with the real Arduino toolchain, then runs the Uno and Nano
// firmware on an emulated chip and holds it to the simulator engine's outputs.
// Skipped unless the toolchain is installed: see tests/support/toolchain.ts.

import assert from 'node:assert/strict';
import test from 'node:test';

import { BOARDS } from '../src/hardware/boards.ts';
import { buildForBoard } from '../src/hardware/index.ts';
import { awkwardLabels, CASES, everyPart } from './support/cases.ts';
import { compare, rigOptions } from './support/rig.ts';
import { avrDevice, compile, hasCore, hasEmulator } from './support/toolchain.ts';

const missing = 'set DELTA_TOOLCHAINS to run (see README)';

test('the Uno and Nano firmware behaves like the simulator', { skip: hasCore('avr') && hasEmulator ? false : missing }, async (t) => {
  for (const c of CASES) {
    // ESP32 cases run here on the Nano: the logic is the same, and the emulator only does AVR.
    const options = { ...c.options, board: c.options.board === 'esp32' ? 'nano' as const : c.options.board };
    await t.test(c.name, async () => {
      await compare(c.graph(), options, (build) => avrDevice(build, BOARDS[options.board]), c.name, Math.min(c.steps ?? 60, 40));
    });
  }
});

const builds = [
  { name: 'every part', graph: everyPart, expanders: true },
  { name: 'awkward labels', graph: awkwardLabels, expanders: false },
  { name: 'gate, latch and counter cases', graph: CASES.find((c) => c.name === 'ripple counter')!.graph, expanders: false },
  { name: 'shift register chains', graph: CASES.find((c) => c.name.startsWith('20-bit'))!.graph, expanders: true },
];

for (const board of Object.values(BOARDS)) {
  const core = board.id === 'esp32' ? 'esp32' : 'avr';
  test(`sketches compile cleanly for the ${board.name}`, { skip: hasCore(core) ? false : missing }, async (t) => {
    for (const b of builds) {
      for (const inputMode of ['button', 'signal'] as const) {
        await t.test(`${b.name}, ${inputMode} inputs`, async () => {
          const build = buildForBoard(b.graph(), rigOptions({ board: board.id, expanders: b.expanders, inputMode }));
          assert.deepEqual(build.errors, []);
          const { report } = await compile(build.code, board);
          const ours = report.split('\n').filter((line) => /\.ino[:.].*(warning|error)/i.test(line));
          assert.deepEqual(ours, [], 'the compiler complained about the sketch');
        });
      }
    }
  });
}
