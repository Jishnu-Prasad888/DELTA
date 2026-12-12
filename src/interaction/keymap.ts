// Which canvas command a key press stands for.

export type Command =
  | { type: 'undo' | 'redo' | 'duplicate' | 'selectAll' | 'delete' | 'escape' | 'save' | 'find' }
  | { type: 'zoomIn' | 'zoomOut' | 'zoomReset' | 'fit' | 'pan' }
  | { type: 'tool'; tool: 'select' | 'wire' | 'pan' }
  | { type: 'nudge'; dx: number; dy: number };

export interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

export function commandFor(e: KeyPress): Command | null {
  if (e.altKey) return null;
  // Caps Lock and Shift change the case of `key`.
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

  // With Ctrl or Cmd, only these. The rest belong to the browser.
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') return { type: e.shiftKey ? 'redo' : 'undo' };
    if (e.shiftKey) return null;
    if (key === 'y') return { type: 'redo' };
    if (key === 'd') return { type: 'duplicate' };
    if (key === 'a') return { type: 'selectAll' };
    if (key === 's') return { type: 'save' };
    if (key === 'f') return { type: 'find' };
    return null;
  }

  const arrow = ARROWS[key];
  if (arrow) {
    const step = e.shiftKey ? 5 : 1;
    return { type: 'nudge', dx: arrow[0] * step, dy: arrow[1] * step };
  }
  switch (key) {
    case 'v': return { type: 'tool', tool: 'select' };
    case 'w': return { type: 'tool', tool: 'wire' };
    case 'h': return { type: 'tool', tool: 'pan' };
    case 'f': return { type: 'fit' };
    case '+': case '=': return { type: 'zoomIn' };
    case '-': return { type: 'zoomOut' };
    case '0': return { type: 'zoomReset' };
    case ' ': return { type: 'pan' };
    case 'Delete': case 'Backspace': return { type: 'delete' };
    case 'Escape': return { type: 'escape' };
    default: return null;
  }
}
