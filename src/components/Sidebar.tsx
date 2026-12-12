import React, { useState, useCallback } from 'react';
import { ChevronRight, Plus, Search, Trash2, X } from 'lucide-react';
import type { GateKind } from '../model/types';
import { getCustomComponentDefs, unregisterCustomComponent, registerCustomComponent, onCustomComponentsChanged } from '../model/types';
import { useStore } from '../store';
import { GRID } from '../renderer/Renderer';
import { AddComponentModal } from './AddComponentModal';
import { freeSpot } from '../interaction/placement';

interface PaletteItem {
  kind: GateKind;
  label: string;
  icon: React.ReactNode;
  custom?: boolean;
  group?: string;
  description?: string;
}

const GROUP_ORDER = [
  'I/O', 'Gates', 'Mux/Demux', 'Decoders', 'Arithmetic',
  'Comparators', 'Parity', 'Sequential',
];
/** The groups a first circuit is built from start open. */
const OPEN_AT_FIRST = ['I/O', 'Gates'];

const BUILTIN_PALETTE: PaletteItem[] = [
  { kind: 'INPUT',  label: 'Input',  icon: <InputIcon />, group: 'I/O' },
  { kind: 'OUTPUT', label: 'Output', icon: <OutputIcon />, group: 'I/O' },
  { kind: 'CLOCK',  label: 'Clock',  icon: <ClockIcon />, group: 'I/O' },
  { kind: 'AND',    label: 'AND',    icon: <AndIcon />, group: 'Gates' },
  { kind: 'OR',     label: 'OR',     icon: <OrIcon />, group: 'Gates' },
  { kind: 'NOT',    label: 'NOT',    icon: <NotIcon />, group: 'Gates' },
];

interface SidebarProps {
  /** Called after a part is placed, so a drawer can get out of the way. */
  onPlaced?: () => void;
  side: 'left' | 'right';
}

export function Sidebar({ onPlaced, side }: SidebarProps) {
  const addComponent = useStore(s => s.addComponent);
  const [customItems, setCustomItems] = useState<PaletteItem[]>([]);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [width, setWidth] = useState(220);
  const drag = React.useRef<{ x: number; width: number } | null>(null);

  React.useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!drag.current) return;
      const delta = (e.clientX - drag.current.x) * (side === 'left' ? 1 : -1);
      setWidth(Math.max(180, Math.min(360, drag.current.width + delta)));
    };
    const onUp = () => { drag.current = null; };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [side]);

  const refreshCustomItems = useCallback(() => {
    setCustomItems(
      Object.values(getCustomComponentDefs()).map(def => ({
        kind: def.kind,
        label: def.kind,
        icon: <CustomIcon label={def.kind} inputs={def.inputs.length} outputs={def.outputs.length} />,
        custom: !def.library,
        group: def.group || 'Custom',
        description: def.description,
      }))
    );
  }, []);

  React.useEffect(() => {
    refreshCustomItems();
    return onCustomComponentsChanged(refreshCustomItems);
  }, [refreshCustomItems]);

  const groups = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const byName = new Map<string, PaletteItem[]>();
    for (const item of [...BUILTIN_PALETTE, ...customItems]) {
      if (q && !item.label.toLowerCase().includes(q) && !item.kind.toLowerCase().includes(q)) continue;
      const name = item.group || 'Misc';
      byName.set(name, [...(byName.get(name) ?? []), item]);
    }
    const rank = (name: string) => { const i = GROUP_ORDER.indexOf(name); return i === -1 ? GROUP_ORDER.length : i; };
    return [...byName].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
  }, [customItems, query]);

  const isOpen = (name: string) => query !== '' || (opened[name] ?? OPEN_AT_FIRST.includes(name));

  const place = (kind: GateKind) => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return;
    const { x, y, scale } = useStore.getState().interaction.viewport;
    addComponent(kind, freeSpot(useStore.getState().graph, kind, {
      x: Math.round((canvas.clientWidth / 2 - x) / scale / GRID),
      y: Math.round((canvas.clientHeight / 2 - y) / scale / GRID),
    }));
    onPlaced?.();
  };

  const deleteComponent = (kind: string) => {
    if (confirm(`Delete component "${kind}"? This cannot be undone.`)) unregisterCustomComponent(kind);
  };

  const deleteGroup = (group: string) => {
    if (!confirm(`Delete group "${group}"? Components will be moved to "Ungrouped".`)) return;
    for (const def of Object.values(getCustomComponentDefs())) {
      if ((def.group || 'Custom') === group) registerCustomComponent({ ...def, group: 'Ungrouped' });
    }
  };

  return (
    <aside aria-label="Parts library" style={{ width }} className={`relative flex h-full min-h-0 shrink-0 select-none pb-3 ${side === 'left' ? 'pl-3' : 'pr-3'}`}>
      <div className="clay-panel flex flex-col flex-1 min-w-0 overflow-hidden">
        <div className="relative p-2 border-b border-[var(--border)]">
          <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
          <input className="field !pl-8 !pr-8 text-[12px]" aria-label="Search parts" placeholder="Search parts" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === 'Escape' && setQuery('')} />
          {query && (
            <button className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)]" title="Clear search" aria-label="Clear search" onClick={() => setQuery('')}>
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-2 py-1">
          {groups.length === 0 && <p className="p-2 text-[12px] text-[var(--muted)]">No part matches “{query}”.</p>}
          {groups.map(([name, items]) => (
            <section key={name}>
              <div className="flex items-center gap-1">
                <button className="flex flex-1 items-center gap-1 py-2 text-[12px] font-bold text-[var(--text)]" aria-expanded={isOpen(name)} onClick={() => setOpened(o => ({ ...o, [name]: !isOpen(name) }))}>
                  <ChevronRight size={13} className={`text-[var(--muted)] transition-transform ${isOpen(name) ? 'rotate-90' : ''}`} />
                  {name}
                  <span className="ml-auto text-[10px] font-mono font-normal text-[var(--muted)]">{items.length}</span>
                </button>
                {items.some(i => i.custom) && !GROUP_ORDER.includes(name) && (
                  <button className="p-1 text-[var(--muted)] hover:text-[var(--danger)]" title={`Delete group ${name}`} aria-label={`Delete group ${name}`} onClick={() => deleteGroup(name)}>
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
              {isOpen(name) && (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(56px,1fr))] gap-1 pb-2">
                  {items.map(item => (
                    <PaletteTile key={item.kind} item={item} onClick={() => place(item.kind)} onDelete={item.custom ? () => deleteComponent(item.kind) : undefined} />
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>

        <button className="btn m-2 !border-[var(--border)]" onClick={() => setCreating(true)}><Plus size={14} /> New component</button>
      </div>
      <div
        onPointerDown={e => { drag.current = { x: e.clientX, width }; e.preventDefault(); }}
        className={`absolute top-0 bottom-3 w-2 cursor-col-resize ${side === 'left' ? '-right-1' : '-left-1'}`}
        title="Drag to resize"
      />
      {creating && <AddComponentModal onClose={() => setCreating(false)} />}
    </aside>
  );
}

// ─── Palette tile ────────────────────────────────────────────────────────────
function PaletteTile({ item, onClick, onDelete }: { item: PaletteItem; onClick: () => void; onDelete?: () => void }) {
  const onDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/x-logisim-component', item.kind);
    e.dataTransfer.setData('text/plain', item.kind);
    e.dataTransfer.effectAllowed = 'copy';
  };
  return (
    <div className="relative group/card">
      <button
        draggable
        onDragStart={onDragStart}
        onClick={onClick}
        title={`${item.label}${item.description ? `: ${item.description}` : ''} (click to place or drag to the canvas)`}
        className="part-tile"
      >
        <span className="h-7 flex items-center justify-center text-[var(--accent)]">{item.icon}</span>
        <span className="w-full truncate text-center text-[10px] font-mono">{item.label}</span>
      </button>
      {onDelete && (
        <button onClick={onDelete} title={`Delete ${item.label}`} aria-label={`Delete ${item.label}`} className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--danger)] text-white flex items-center justify-center opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100">
          <X size={10} />
        </button>
      )}
    </div>
  );
}

// ─── SVG icons ───────────────────────────────────────────────────────────────
function AndIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <path d="M4 2 H12 A8 8 0 0 1 12 14 H4 Z" />
      <line x1="0" y1="5"  x2="4" y2="5" />
      <line x1="0" y1="11" x2="4" y2="11" />
      <line x1="20" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function OrIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <path d="M4 2 Q8 2 16 8 Q8 14 4 14 Q7 8 4 2 Z" />
      <line x1="0" y1="5"  x2="6" y2="5" />
      <line x1="0" y1="11" x2="6" y2="11" />
      <line x1="16" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function NotIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <path d="M4 2 L16 8 L4 14 Z" />
      <circle cx="18" cy="8" r="2" />
      <line x1="0" y1="8"  x2="4" y2="8" />
      <line x1="20" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function InputIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <rect x="2" y="3" width="16" height="10" rx="2" />
      <line x1="18" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function OutputIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <circle cx="12" cy="8" r="6" />
      <circle cx="12" cy="8" r="3" className="fill-current opacity-30" />
      <line x1="0" y1="8" x2="6" y2="8" />
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <rect x="2" y="3" width="16" height="10" rx="2" />
      <polyline points="5,10 5,6 8,6 8,10 11,10 11,6 14,6 14,10" strokeLinejoin="round" />
      <line x1="18" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function CustomIcon({ label, inputs, outputs }: { label: string; inputs: number; outputs: number }) {
  return (
    <svg viewBox="0 0 28 20" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <rect x="6" y="2" width="16" height="16" rx="3" />
      {Array.from({ length: inputs }).map((_, i) => (
        <line key={i} x1="0" y1={4 + (12 / (inputs + 1)) * (i + 1)}
          x2="6" y2={4 + (12 / (inputs + 1)) * (i + 1)} />
      ))}
      {Array.from({ length: outputs }).map((_, i) => (
        <line key={i} x1="22" y1={4 + (12 / (outputs + 1)) * (i + 1)}
          x2="28" y2={4 + (12 / (outputs + 1)) * (i + 1)} />
      ))}
    </svg>
  );
}
