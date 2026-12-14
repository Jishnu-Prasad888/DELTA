// The real compiler and an ATmega328P emulator, for the firmware tests.
//
// Set DELTA_TOOLCHAINS to a folder holding bin/arduino-cli, its data/ and user/
// folders, and emu/node_modules/avr8js. See the README.

import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

import type { Device } from './rig.ts';
import type { BoardBuild } from '../../src/hardware/index.ts';
import type { Board } from '../../src/hardware/boards.ts';

export const root = process.env.DELTA_TOOLCHAINS ?? '';
const cli = join(root, 'bin', 'arduino-cli');

export const hasCore = (core: 'avr' | 'esp32') =>
  root !== '' && existsSync(cli) && existsSync(join(root, 'data', 'packages', core === 'avr' ? 'arduino' : 'esp32', 'hardware', core));
export const hasEmulator = root !== '' && existsSync(join(root, 'emu', 'node_modules', 'avr8js'));

let work = '';

/** Builds a sketch for a real board and returns the output folder and compiler report. */
export async function compile(code: string, board: Board) {
  if (!work) {
    mkdirSync(join(root, 'tmp'), { recursive: true });
    work = mkdtempSync(join(root, 'tmp', 'test-'));
    process.on('exit', () => rmSync(work, { recursive: true, force: true }));
  }
  const dir = mkdtempSync(join(work, `${board.id}-`));
  const name = dir.split('/').pop()!;
  writeFileSync(join(dir, `${name}.ino`), code);
  const env = {
    ...process.env,
    ARDUINO_DIRECTORIES_DATA: join(root, 'data'),
    ARDUINO_DIRECTORIES_DOWNLOADS: join(root, 'downloads'),
    ARDUINO_DIRECTORIES_USER: join(root, 'user'),
    ARDUINO_BUILD_CACHE_PATH: join(root, 'tmp', 'cache'),
    TMPDIR: join(root, 'tmp'),
  };
  const out = join(dir, 'out');
  const { stdout, stderr } = await promisify(execFile)(cli, ['compile', '--fqbn', board.fqbn, '--warnings', 'all', '--output-dir', out, dir], { env, maxBuffer: 1 << 26 });
  return { hex: join(out, `${name}.ino.hex`), report: stdout + stderr };
}

function readHex(file: string) {
  const bytes = new Uint8Array(0x8000);
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (line.slice(7, 9) !== '00') continue;
    const count = parseInt(line.slice(1, 3), 16);
    const address = parseInt(line.slice(3, 7), 16);
    for (let i = 0; i < count; i++) bytes[address + i] = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
  }
  return new Uint16Array(bytes.buffer);
}

/** Arduino pin number to port and bit on the ATmega328P. */
const locate = (pin: number) => (pin < 8 ? ['D', pin] : pin < 14 ? ['B', pin - 8] : ['C', pin - 14]) as ['B' | 'C' | 'D', number];

export async function avrDevice(build: BoardBuild, board: Board): Promise<Device> {
  // Its ES module build leaves file extensions out, which Node won't load.
  const avr = createRequire(join(root, 'emu', 'package.json'))('avr8js');
  const { hex } = await compile(build.code, board);

  return {
    async run(commands) {
      const cpu = new avr.CPU(readHex(hex));
      const ports = {
        B: new avr.AVRIOPort(cpu, avr.portBConfig),
        C: new avr.AVRIOPort(cpu, avr.portCConfig),
        D: new avr.AVRIOPort(cpu, avr.portDConfig),
      };
      new avr.AVRTimer(cpu, avr.timer0Config);
      const adc = new avr.AVRADC(cpu, avr.adcConfig);
      const setPin = (pin: number, level: number) => {
        if (pin >= 20) adc.channelValues[pin - 14] = level ? 5 : 0;
        else { const [port, bit] = locate(pin); ports[port].setPin(bit, level === 1); }
      };
      const isHigh = (pin: number) => {
        if (pin >= 20) return false;
        const [port, bit] = locate(pin);
        return ports[port].pinState(bit) === avr.PinState.High;
      };

      // The shift register chips, reacting to edges like the real ones.
      let chain165: { load: number; clock: number; data: number; chips: number } | null = null;
      let chain595: { data: number; clock: number; latch: number; chips: number } | null = null;
      const pins165 = new Array<number>(64).fill(0);
      let shift165: number[] = [];
      let shift595 = new Array<number>(64).fill(0);
      let latched = new Array<number>(64).fill(0);
      let previous: boolean[] = [];
      const reload = () => {
        shift165 = Array.from({ length: chain165!.chips * 8 }, (_, i) => pins165[Math.floor(i / 8) * 8 + 7 - (i % 8)]);
        setPin(chain165!.data, shift165[0]);
      };
      const changed = () => {
        const now = Array.from({ length: 20 }, (_, pin) => isHigh(pin));
        const before = previous;
        previous = now;
        const rose = (pin: number) => now[pin] && !before[pin];
        if (chain165) {
          // SH/LD low loads the inputs; they are held from when it goes high.
          if (rose(chain165.load)) reload();
          if (rose(chain165.clock) && now[chain165.load]) {
            shift165.shift();
            shift165.push(0);
            setPin(chain165.data, shift165[0]);
          }
        }
        if (chain595) {
          if (rose(chain595.clock)) {
            shift595 = [now[chain595.data] ? 1 : 0, ...shift595.slice(0, -1)];
          }
          if (rose(chain595.latch)) latched = shift595.slice();
        }
      };
      for (const port of Object.values(ports)) port.addListener(changed);

      const advance = (ms: number) => {
        const end = cpu.cycles + ms * 16000;
        while (cpu.cycles < end) {
          avr.avrInstruction(cpu);
          cpu.tick();
        }
      };

      const reads: { pin(n: number): number; bit(i: number): number }[] = [];
      for (const command of commands) {
        const [verb, ...args] = command.split(' ');
        const n = args.map(Number);
        if (verb === 'chain165') chain165 = { load: n[0], clock: n[1], data: n[2], chips: n[3] };
        else if (verb === 'chain595') chain595 = { data: n[0], clock: n[1], latch: n[2], chips: n[3] };
        else if (verb === 'pin') setPin(n[0], n[1]);
        else if (verb === 'bit') pins165[n[0]] = n[1];
        else if (verb === 'setup') advance(20);
        else if (verb === 'run') advance(n[0]);
        else if (verb === 'read') {
          const pins = Array.from({ length: 20 }, (_, pin) => (isHigh(pin) ? 1 : 0));
          const bits = latched.slice();
          reads.push({ pin: (p) => pins[p], bit: (i) => bits[i] });
        }
      }
      return reads;
    },
  };
}
