import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Gesture } from '../src/interaction/gesture.ts';
import { wheelView } from '../src/interaction/wheel.ts';

const left = { pointerId: 1, button: 0, buttons: 1 };
const middle = { pointerId: 1, button: 1, buttons: 4 };

test('a second button cannot start a gesture over the first', () => {
  const g = new Gesture();
  assert.equal(g.begin('tool', left), true);
  assert.equal(g.begin('pan', middle), false);
  assert.equal(g.kind, 'tool');
});

test('releasing the starting button ends the gesture even with another held', () => {
  const g = new Gesture();
  g.begin('pan', middle);
  assert.equal(g.status({ pointerId: 1, button: 0, buttons: 5 }), 'held');
  // Middle let go while left is still down: the browser only sends a move.
  assert.equal(g.status({ pointerId: 1, button: 1, buttons: 1 }), 'released');
});

test('another pointer is ignored while a gesture runs', () => {
  const g = new Gesture();
  g.begin('tool', left);
  assert.equal(g.status({ pointerId: 2, button: 0, buttons: 1 }), 'foreign');
  g.end();
  assert.equal(g.status(left), 'idle');
});

const view = { x: 0, y: 0, scale: 1 };
const wheel = { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, shiftKey: false, offsetX: 100, offsetY: 100 };

test('a small trackpad movement zooms less than a wheel notch', () => {
  const small = wheelView(view, { ...wheel, deltaY: 4 }).scale;
  const notch = wheelView(view, { ...wheel, deltaY: 100 }).scale;
  assert.ok(notch < small && small < 1);
});

test('the point under the pointer stays put while zooming', () => {
  const next = wheelView(view, { ...wheel, deltaY: -100 });
  assert.ok(Math.abs((100 - next.x) / next.scale - 100) < 1e-9);
});

test('a sideways swipe or Shift+wheel pans instead of zooming', () => {
  assert.deepEqual(wheelView(view, { ...wheel, deltaX: 30, deltaY: 2 }), { x: -30, y: 0, scale: 1 });
  assert.deepEqual(wheelView(view, { ...wheel, deltaY: 50, shiftKey: true }), { x: -50, y: 0, scale: 1 });
});
