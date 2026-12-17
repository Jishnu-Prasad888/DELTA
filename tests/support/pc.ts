// Compiles a sketch against the mock Arduino core and runs it as a process.

import { execFile, execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import type { Device } from './rig.ts';
import type { BoardBuild } from '../../src/hardware/index.ts';

const here = (file: string) => fileURLToPath(new URL(file, import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'delta-board-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
let count = 0;

export const hasCompiler = (() => {
  try { execFileSync('g++', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
})();

export async function pcDevice(build: BoardBuild): Promise<Device> {
  const dir = join(root, String(count++));
  mkdirSync(dir);
  writeFileSync(join(dir, 'sketch.ino'), build.code);
  copyFileSync(here('./Arduino.h'), join(dir, 'Arduino.h'));
  writeFileSync(join(dir, 'prelude.cpp'), `#include "Arduino.h"\n#line 1 "main.cpp"\n#include "main.cpp"\n`);
  copyFileSync(here('./main.cpp'), join(dir, 'main.cpp'));
  const binary = join(dir, 'run');
  await promisify(execFile)('g++', ['-std=c++11', '-Wall', '-Werror', '-Wno-unused-function', '-x', 'c++', join(dir, 'prelude.cpp'), '-I', dir, '-o', binary]);
  return {
    run: (commands) => new Promise((resolve, reject) => {
      const child = spawn(binary, { stdio: ['pipe', 'pipe', 'inherit'] });
      let out = '';
      child.stdout.on('data', (chunk) => { out += chunk; });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code !== 0) return reject(new Error(`the sketch exited with ${code}`));
        resolve(out.trim().split('\n').map((line) => {
          const [pins, bits] = line.split(' ');
          return { pin: (n) => Number(pins[n]), bit: (i) => Number(bits[i]) };
        }));
      });
      child.stdin.end(commands.join('\n'));
    }),
  };
}
