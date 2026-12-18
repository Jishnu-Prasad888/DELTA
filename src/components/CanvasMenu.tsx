// The canvas's right-click menu: the usual actions, and asking the tutor about
// what is selected.

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Copy, Maximize, MessageCircleQuestion, PenLine, SquareDashedMousePointer, Trash2 } from 'lucide-react';
import { useStore } from '../store';
import { useUiStore } from '../store/uiStore';
import { frameViewport } from '../interaction/viewport';
import { demo } from '../demo/mode';

export function CanvasMenu({ size }: { size: () => { width: number; height: number } }) {
  const at = useUiStore((s) => s.contextMenu);
  return at ? <Items at={at} size={size} /> : null;
}

const close = () => useUiStore.getState().set({ contextMenu: null });

function askTutor(draft: string) {
  const { selectedComponentIds, selectedWireIds } = useStore.getState().selection;
  useUiStore.getState().set({
    dockOpen: true,
    dockTab: 'tutor',
    draft,
    focus: { parts: [...selectedComponentIds], wires: [...selectedWireIds] },
  });
}

function Items({ at, size }: { at: { x: number; y: number }; size: () => { width: number; height: number } }) {
  const parts = useStore((s) => s.selection.selectedComponentIds.size);
  const wires = useStore((s) => s.selection.selectedWireIds.size);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(at);

  // Kept inside the window wherever it was opened.
  useLayoutEffect(() => {
    const menu = ref.current!;
    setPos({
      x: Math.max(8, Math.min(at.x, window.innerWidth - menu.offsetWidth - 8)),
      y: Math.max(8, Math.min(at.y, window.innerHeight - menu.offsetHeight - 8)),
    });
    // Later, because the right press that opened the menu still moves focus.
    const frame = requestAnimationFrame(() => menu.querySelector('button')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [at]);

  useEffect(() => {
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    // Escape must work wherever focus is.
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', escape);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('wheel', outside, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', escape);
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('wheel', outside, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      close();
    };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') close();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...ref.current!.querySelectorAll('button')];
      const next = items.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : -1);
      items[(next + items.length) % items.length]?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const item = (label: string, icon: React.ReactNode, run: () => void, hint?: string) => (
    <button role="menuitem" className="menu-item" onClick={() => { close(); run(); }}>
      {icon}
      <span className="flex-1">{label}</span>
      {hint && <span className="text-[10px] font-mono text-[var(--muted)]">{hint}</span>}
    </button>
  );

  const selected = parts + wires > 0;

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Canvas actions"
      className="popover fixed z-[60] p-1 w-60"
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {selected && (
        <>
          <p className="px-2 py-1 text-[11px] font-mono text-[var(--muted)] select-none">
            {[parts && `${parts} ${parts === 1 ? 'part' : 'parts'}`, wires && `${wires} ${wires === 1 ? 'wire' : 'wires'}`].filter(Boolean).join(', ')} selected
          </p>
          {!demo() && (
            <>
              {item('Ask the tutor about this', <MessageCircleQuestion size={14} />, () => askTutor(''))}
              {item('Change this with the tutor', <PenLine size={14} />, () => askTutor('Change this so that '))}
              <hr className="menu-sep" />
            </>
          )}
          {item('Duplicate', <Copy size={14} />, () => useStore.getState().duplicateSelected(), 'Ctrl+D')}
          {item('Delete', <Trash2 size={14} />, () => useStore.getState().removeSelected(), 'Del')}
          <hr className="menu-sep" />
        </>
      )}
      {item('Select all', <SquareDashedMousePointer size={14} />, () => { useStore.getState().setTool('select'); useStore.getState().selectAll(); }, 'Ctrl+A')}
      {item('Fit to view', <Maximize size={14} />, () => {
        const { width, height } = size();
        const view = frameViewport(useStore.getState().graph, width, height);
        if (view) useStore.getState().setViewport(view);
      }, 'F')}
    </div>
  );
}
