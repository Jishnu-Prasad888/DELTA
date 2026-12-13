import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commandFor, type KeyPress } from '../src/interaction/keymap.ts';

const press = (key: string, mods: Partial<KeyPress> = {}): KeyPress =>
  ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

test('browser shortcuts do not switch tools', () => {
  for (const key of ['v', 'w', 'h']) assert.notEqual(commandFor(press(key, { ctrlKey: true }))?.type, 'tool');
  assert.equal(commandFor(press('w', { altKey: true })), null);
  assert.equal(commandFor(press('-', { ctrlKey: true })), null);
});

test('undo and redo work with Caps Lock on', () => {
  assert.equal(commandFor(press('Z', { ctrlKey: true }))?.type, 'undo');
  assert.equal(commandFor(press('z', { metaKey: true, shiftKey: true }))?.type, 'redo');
  assert.equal(commandFor(press('Y', { ctrlKey: true }))?.type, 'redo');
});

test('arrows nudge, further with Shift', () => {
  assert.deepEqual(commandFor(press('ArrowLeft')), { type: 'nudge', dx: -1, dy: 0 });
  assert.deepEqual(commandFor(press('ArrowDown', { shiftKey: true })), { type: 'nudge', dx: 0, dy: 5 });
});
