// Canvas shortcuts, and when they must stay out of the way.

import { useStore } from '../store';
import { openCode } from '../components/app/Dock';
import { commandFor, type Command } from './keymap.ts';
import { frameViewport } from './viewport';
import { zoomAt } from './wheel';
import type { ToolManager } from './tools';

const closest = (target: EventTarget | null, selector: string) =>
  (target as HTMLElement | null)?.closest?.(selector) ?? null;

const isTyping = (target: EventTarget | null) =>
  !!closest(target, 'input, textarea, select, [contenteditable="true"], .monaco-editor');

const CONTROL = 'button, a, summary, [role="tab"]';

/** A dialog or menu has the keyboard. */
const overlayOpen = () => !!document.querySelector('[role="dialog"], dialog[open], .popover');

/** Runs a command; false leaves the key press to the browser. */
function run(command: Command, e: KeyboardEvent, tools: ToolManager, canvas: HTMLCanvasElement, clicked: Element | null): boolean {
  const store = useStore.getState();
  const { viewport, wireDraw } = store.interaction;
  const selected = store.selection.selectedComponentIds.size + store.selection.selectedWireIds.size;
  const zoom = (factor: number) =>
    store.setViewport(zoomAt(viewport, factor, canvas.clientWidth / 2, canvas.clientHeight / 2));
  /** Delete and the arrows act on the canvas, not from inside the side panel. */
  const inPanel = !!closest(e.target, 'aside[aria-label^="Code"]');

  switch (command.type) {
    case 'undo':
      // Mid-wire, undo takes back the last bend rather than an earlier edit.
      if (wireDraw.active) store.removeLastWireAnchor(); else store.undo();
      return true;
    case 'redo':
      if (!wireDraw.active) store.redo();
      return true;
    case 'duplicate':
      if (!e.repeat) store.duplicateSelected();
      return true;
    case 'selectAll':
      store.setTool('select');
      store.selectAll();
      return true;
    case 'delete':
      if (inPanel) return false;
      if (wireDraw.active) store.removeLastWireAnchor();
      else if (!e.repeat) store.removeSelected();
      return true;
    case 'escape':
      if (wireDraw.active) store.cancelWire(); else store.clearSelection();
      return true;
    case 'nudge':
      if (inPanel || store.selection.selectedComponentIds.size === 0) return false;
      // Holding the key is one undo step.
      store.nudgeSelected(command.dx, command.dy, !e.repeat);
      return true;
    case 'tool':
      if (!e.repeat) store.setTool(command.tool);
      return true;
    case 'zoomIn': zoom(1.2); return true;
    case 'zoomOut': zoom(1 / 1.2); return true;
    case 'zoomReset': zoom(1 / viewport.scale); return true;
    case 'fit': {
      const view = frameViewport(store.graph, canvas.clientWidth, canvas.clientHeight);
      if (view) store.setViewport(view);
      return !!view || selected > 0;
    }
    case 'find':
      openCode();
      return true;
    case 'pan': {
      const focused = closest(e.target, CONTROL) as HTMLElement | null;
      // Space still presses a control reached with the keyboard. One that only
      // kept focus after a click must not fire again when panning.
      // (:focus-visible can't tell them apart: any key press turns it on.)
      if (focused && focused !== clicked) return false;
      focused?.blur();
      tools.setSpaceHeld(true);
      return true;
    }
    case 'save':
      return true; // circuits save themselves; keep the browser's dialog away
  }
}

export function installCanvasKeyboard(tools: ToolManager, canvas: HTMLCanvasElement): () => void {
  let clicked: Element | null = null;
  const onPointerDown = (e: PointerEvent) => { clicked = closest(e.target, CONTROL); };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Tab') clicked = null;
    const command = commandFor(e);
    if (!command || e.defaultPrevented) return;
    if (command.type === 'save') { e.preventDefault(); return; }
    if (isTyping(e.target) || overlayOpen()) return;
    // While a button is held, only Escape: editing under a drag corrupts it.
    if (tools.busy) {
      if (command.type === 'escape') tools.cancel();
      e.preventDefault();
      return;
    }
    if (run(command, e, tools, canvas, clicked)) e.preventDefault();
  };
  const release = () => tools.setSpaceHeld(false);
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === ' ') release();
  };

  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', release);
  return () => {
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', release);
  };
}
