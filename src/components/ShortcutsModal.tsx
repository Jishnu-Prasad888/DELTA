import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const shortcuts: [string, string][] = [
    ['Select', 'V'], ['Wire', 'W'], ['Pan', 'H'],
    ['Delete', 'Del'], ['Cancel', 'Esc'],
    ['Duplicate', 'Ctrl/Cmd+D'],
    ['Undo', 'Ctrl/Cmd+Z'], ['Redo', 'Ctrl+Shift+Z / Ctrl+Y'],
    ['Backspace (wire)', '←'],
  ];

  const overlay = (
    <div
      className="fixed inset-0 z-[11000] flex items-center justify-center px-4 py-10 sm:py-12 bg-black/45 backdrop-blur-sm overflow-y-auto"
      onMouseDown={(e) => { if (e.button === 0 && e.target === e.currentTarget) onClose(); }}
      role="presentation"
    >
      <div
        className="clay-panel p-4 w-full max-w-md relative max-h-[calc(100vh-4rem)] overflow-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
      >
        <button
          onClick={onClose}
          className="absolute top-3 right-3 clay-button px-2 py-1 text-[11px]"
          title="Close"
        >
          <X size={14} />
        </button>
        <h3 className="text-sm font-semibold mb-3">Keyboard Shortcuts</h3>
        <div className="grid grid-cols-1 gap-1.5">
          {shortcuts.map(([label, key]) => (
            <div key={label} className="flex items-center justify-between text-[11px] font-mono text-[var(--muted)]">
              <span>{label}</span>
              <span className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--panel-soft)] text-[var(--text)]">{key}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const target = typeof document !== 'undefined' ? document.body : null;
  return target ? createPortal(overlay, target) : null;
}
