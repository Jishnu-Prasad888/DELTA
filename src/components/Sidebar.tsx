import React, { useState, useCallback } from 'react';
import { Cable, Hand, MousePointer2 } from 'lucide-react';
import type { GateKind } from '../model/types';
import { getCustomComponentDefs, BUILTIN_COMPONENT_DEFS, unregisterCustomComponent, registerCustomComponent } from '../model/types';
import { useStore } from '../store';
import { AddComponentModal } from './AddComponentModal';

interface PaletteItem {
  kind: GateKind;
  label: string;
  icon: React.ReactNode;
  custom?: boolean;
  group?: string;
}

const GROUP_ORDER = ['Gates', 'I/O', 'Clock'];

type SidebarSectionId = 'tools' | 'search' | 'components' | 'add' | 'shortcuts';

const DEFAULT_SECTION_ORDER: SidebarSectionId[] = ['tools', 'search', 'components', 'add', 'shortcuts'];

function normalizeOrder(order: SidebarSectionId[]): SidebarSectionId[] {
  const seen = new Set<SidebarSectionId>();
  const next: SidebarSectionId[] = [];
  for (const id of order) {
    if (DEFAULT_SECTION_ORDER.includes(id) && !seen.has(id)) {
      seen.add(id);
      next.push(id);
    }
  }
  for (const id of DEFAULT_SECTION_ORDER) {
    if (!seen.has(id)) next.push(id);
  }
  return next;
}

function readStoredSectionOrder(): SidebarSectionId[] {
  if (typeof window === 'undefined') return DEFAULT_SECTION_ORDER;
  try {
    const raw = localStorage.getItem('delta-sidebar-sections');
    if (!raw) return DEFAULT_SECTION_ORDER;
    const parsed = JSON.parse(raw) as SidebarSectionId[];
    return normalizeOrder(parsed);
  } catch {
    return DEFAULT_SECTION_ORDER;
  }
}

const BUILTIN_PALETTE: PaletteItem[] = [
  { kind: 'INPUT',  label: 'Input',  icon: <InputIcon />, group: 'I/O' },
  { kind: 'OUTPUT', label: 'Output', icon: <OutputIcon />, group: 'I/O' },
  { kind: 'CLOCK',  label: 'Clock',  icon: <ClockIcon />, group: 'Clock' },
  { kind: 'AND',    label: 'AND',    icon: <AndIcon />, group: 'Gates' },
  { kind: 'OR',     label: 'OR',     icon: <OrIcon />, group: 'Gates' },
  { kind: 'NOT',    label: 'NOT',    icon: <NotIcon />, group: 'Gates' },
];

interface SidebarProps {
  onClose?: () => void;
  onRequestDock?: (side: 'left' | 'right') => void;
  onDockHover?: (side: 'left' | 'right' | null) => void;
}

export function Sidebar({ onClose, onRequestDock, onDockHover }: SidebarProps) {
  const { setTool, interaction } = useStore(s => ({
    setTool: s.setTool,
    interaction: s.interaction,
  }));
  const addComponent = useStore(s => s.addComponent);

  const [showAddModal, setShowAddModal]   = useState(false);
  const [customItems, setCustomItems]     = useState<PaletteItem[]>([]);
  const [expandTools, setExpandTools]     = useState(true);
  const [expandShortcuts, setExpandShortcuts] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery]       = useState('');

  const [sectionOrder, setSectionOrder] = useState<SidebarSectionId[]>(() => readStoredSectionOrder());
  const [draggingSection, setDraggingSection] = useState<SidebarSectionId | null>(null);
  const [dropTarget, setDropTarget] = useState<SidebarSectionId | 'end' | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  const [sidebarWidth, setSidebarWidth] = useState(208);
  const draggingRef = React.useRef(false);
  const startXRef   = React.useRef(0);
  const startWRef   = React.useRef(208);

  const dockDraggingRef = React.useRef(false);
  const dockLastXRef    = React.useRef(0);

  const onDragStart = useCallback((e: React.MouseEvent) => {
    draggingRef.current = true;
    startXRef.current   = e.clientX;
    startWRef.current   = sidebarWidth;
    e.preventDefault();
  }, [sidebarWidth]);

  const onDockDragStart = useCallback((e: React.MouseEvent) => {
    dockDraggingRef.current = true;
    dockLastXRef.current    = e.clientX;
    onDockHover?.(e.clientX < window.innerWidth / 2 ? 'left' : 'right');
    e.preventDefault();
  }, [onDockHover]);

  React.useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (draggingRef.current) {
        const delta = e.clientX - startXRef.current;
        setSidebarWidth(Math.max(140, Math.min(400, startWRef.current + delta)));
      }
      if (dockDraggingRef.current) {
        dockLastXRef.current = e.clientX;
        onDockHover?.(e.clientX < window.innerWidth / 2 ? 'left' : 'right');
      }
    };
    const onUp = () => {
      if (dockDraggingRef.current && onRequestDock) {
        const side = dockLastXRef.current < window.innerWidth / 2 ? 'left' : 'right';
        onRequestDock(side);
      }
      onDockHover?.(null);
      draggingRef.current = false;
      dockDraggingRef.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup',   onUp);
    };
  }, [onRequestDock]);

  const handleDragStart = useCallback((e: React.DragEvent, kind: GateKind) => {
    e.dataTransfer.setData('application/x-logisim-component', kind);
    e.dataTransfer.setData('text/plain', kind);
    e.dataTransfer.effectAllowed = 'copy';
  }, []);

  const refreshCustomItems = useCallback(() => {
    const defs = getCustomComponentDefs();
    setCustomItems(
      Object.values(defs).map(def => ({
        kind: def.kind,
        label: def.kind,
        icon: <CustomIcon label={def.kind} inputs={def.inputs.length} outputs={def.outputs.length} />,
        custom: true,
        group: def.group || 'Custom',
      }))
    );
  }, []);

  React.useEffect(() => {
    refreshCustomItems();
  }, [refreshCustomItems]);

  const handleModalClose = useCallback(() => {
    setShowAddModal(false);
    refreshCustomItems();
  }, [refreshCustomItems]);

  const handleDeleteComponent = useCallback((kind: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm(`Delete component "${kind}"? This cannot be undone.`)) {
      unregisterCustomComponent(kind);
      refreshCustomItems();
    }
  }, [refreshCustomItems]);

  const handleDeleteGroup = useCallback((groupName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm(`Delete group "${groupName}"? Components will be moved to "Ungrouped".`)) {
      const defs = getCustomComponentDefs();
      Object.values(defs).forEach(def => {
        if ((def.group || 'Custom') === groupName) {
          registerCustomComponent({ ...def, group: 'Ungrouped' });
        }
      });
      refreshCustomItems();
    }
  }, [refreshCustomItems]);

  const allItems = React.useMemo(() => [...BUILTIN_PALETTE, ...customItems], [customItems]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(i => i.label.toLowerCase().includes(q) || i.kind.toLowerCase().includes(q));
  }, [allItems, searchQuery]);

  const groupedItems = React.useMemo(() => {
    const groups: Record<string, PaletteItem[]> = {};
    filteredItems.forEach(item => {
      const g = item.group || 'Misc';
      if (!groups[g]) groups[g] = [];
      groups[g].push(item);
    });
    return groups;
  }, [filteredItems]);

  const sortedGroupNames = React.useMemo(() => {
    return Object.keys(groupedItems).sort((a, b) => {
      const ia = GROUP_ORDER.indexOf(a);
      const ib = GROUP_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [groupedItems]);

  const toggleGroup = useCallback((g: string) => {
    setExpandedGroups(prev => ({ ...prev, [g]: prev[g] === false ? true : false }));
  }, []);

  const handleToolClick = useCallback((toolId: 'select' | 'wire' | 'pan') => {
    setTool(toolId);
    onClose?.();
  }, [setTool, onClose]);

  const activeTool = interaction.tool;

  const sections: Record<SidebarSectionId, { content: React.ReactNode; grow?: boolean }> = {
    tools: {
      content: (
        <div className="clay-panel p-3 overflow-hidden">
          <button
            onClick={() => setExpandTools(v => !v)}
            className="flex w-full items-center justify-between text-[10px] font-mono text-[var(--muted)] hover:text-[var(--text)] uppercase tracking-widest mb-2 transition-colors"
          >
            <span>Tools</span>
            <span className="text-[var(--text)]">{expandTools ? '▾' : '▸'}</span>
          </button>
          {expandTools && (
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'select', label: 'Select', key: 'V', icon: <MousePointer2 size={18} /> },
                { id: 'wire',   label: 'Wire',   key: 'W', icon: <Cable size={18} /> },
                { id: 'pan',    label: 'Pan',    key: 'H', icon: <Hand size={18} /> },
              ] as const).map(tool => (
                <button
                  key={tool.id}
                  title={`${tool.label} (${tool.key})`}
                  onClick={() => handleToolClick(tool.id)}
                  className={`group w-full py-2 rounded-xl text-[10px] leading-tight font-mono capitalize transition-all border whitespace-nowrap flex flex-col items-center gap-1 ${
                    activeTool === tool.id
                      ? 'bg-[var(--panel)] text-[var(--text)] border-[var(--border)] shadow-[var(--shadow)]'
                      : 'bg-[var(--panel-soft)] text-[var(--muted)] border-transparent hover:text-[var(--text)] hover:shadow-[var(--shadow)]'
                  }`}
                >
                  <span className="flex items-center justify-center w-7 h-7 rounded-lg">
                    {tool.icon}
                  </span>
                  <span className="text-[10px] text-[var(--muted)] group-hover:text-[var(--text)] opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                    {tool.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ),
    },
    search: {
      content: (
        <div className="clay-panel p-3">
          <input
            type="text"
            placeholder="Search components..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-[var(--panel-soft)] border border-[var(--border)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-[12px] font-mono text-[var(--text)] outline-none transition-colors placeholder:text-[var(--muted)] shadow-inner"
          />
        </div>
      ),
    },
    components: {
      content: (
        <div className="flex flex-col gap-2">
          {sortedGroupNames.map(g => {
            const isExpanded = expandedGroups[g] !== false;
            const items = groupedItems[g];
            const hasCustom = items.some(i => i.custom);
            const isBuiltinGroup = GROUP_ORDER.includes(g);

            return (
              <div key={g} className="clay-panel p-3">
                <div className="flex items-center justify-between mb-2">
                  <button
                    onClick={() => toggleGroup(g)}
                    className="flex flex-1 items-center justify-between text-[10px] font-mono text-[var(--muted)] hover:text-[var(--text)] uppercase tracking-widest transition-colors"
                  >
                    <span>{g} ({items.length})</span>
                    <span>{isExpanded ? '▾' : '▸'}</span>
                  </button>
                  {hasCustom && !isBuiltinGroup && (
                    <button
                      onClick={e => handleDeleteGroup(g, e)}
                      title="Delete this entire group"
                      className="ml-2 text-[var(--muted)] hover:text-[var(--danger)] font-mono text-[10px]"
                    >
                      DEL
                    </button>
                  )}
                </div>

                {isExpanded && (
                   <div className="grid grid-cols-2 gap-2">
                    {items.map(item => (
                      <PaletteCard
                        key={item.kind}
                        item={item}
                        onDragStart={handleDragStart}
                        onClick={() => {
                          const GRID = 24;
                          const canvasW = window.innerWidth - sidebarWidth;
                          const canvasH = window.innerHeight;
                          const worldX = (canvasW / 2 - interaction.viewport.x) / interaction.viewport.scale;
                          const worldY = (canvasH / 2 - interaction.viewport.y) / interaction.viewport.scale;
                          addComponent(item.kind, {
                            x: Math.round(worldX / GRID),
                            y: Math.round(worldY / GRID),
                          });
                          onClose?.();
                        }}
                        onDelete={item.custom ? e => handleDeleteComponent(item.kind, e) : undefined}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ),
    },
    add: {
      content: (
        <div>
          <button
            onClick={() => setShowAddModal(true)}
            className="w-full py-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--panel)] hover:border-[var(--accent)] hover:bg-[var(--panel-soft)] text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--text)] transition-all flex items-center justify-center gap-2 shadow-[var(--shadow)]"
          >
            <span className="text-base leading-none">+</span>
            <span>New Component</span>
          </button>
        </div>
      ),
    },
    shortcuts: {
      content: (
        <div className="clay-panel p-3 hidden sm:block">
          <button
            onClick={() => setExpandShortcuts(v => !v)}
            className="flex w-full items-center justify-between text-[10px] font-mono text-[var(--muted)] hover:text-[var(--text)] uppercase tracking-widest mb-2 transition-colors"
          >
            <span>Shortcuts</span>
            <span>{expandShortcuts ? '▾' : '▸'}</span>
          </button>
          {expandShortcuts && (
            <div className="space-y-1 text-[10px] font-mono text-[var(--muted)]">
              {[
                ['Select', 'V'], ['Wire', 'W'], ['Pan', 'H'],
                ['Delete', 'Del'], ['Cancel / Esc', 'Esc'],
                ['Duplicate', '⌘/Ctrl+D'],
                ['Undo', '⌘Z'], ['Redo', '⌘Y'],
                ['Backspace (wire)', '←'],
              ].map(([action, key]) => (
                <div key={action} className="flex justify-between items-center">
                  <span>{action}</span>
                  <kbd className="bg-[var(--panel-soft)] px-1.5 py-0.5 rounded border border-[var(--border)] text-[var(--text)] shadow-inner">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
  };

  const handleSectionDragStart = useCallback((id: SidebarSectionId) => (e: React.DragEvent) => {
    setDraggingSection(id);
    setDropTarget(null);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  }, []);

  const handleSectionDragOver = useCallback((targetId: SidebarSectionId | 'end') => (e: React.DragEvent) => {
    if (!draggingSection) return;
    e.preventDefault();
    setDropTarget(targetId);

    // Auto-scroll when near edges during drag
    const scrollEl = scrollRef.current;
    if (scrollEl) {
      const rect = scrollEl.getBoundingClientRect();
      const edge = 48;
      const speed = 24;
      if (e.clientY - rect.top < edge) {
        scrollEl.scrollTop -= speed;
      } else if (rect.bottom - e.clientY < edge) {
        scrollEl.scrollTop += speed;
      }
    }
  }, [draggingSection]);

  const handleSectionDrop = useCallback((targetId: SidebarSectionId | 'end') => (e: React.DragEvent) => {
    e.preventDefault();
    if (!draggingSection) return;
    setSectionOrder(prev => {
      const next = prev.filter(id => id !== draggingSection);
      if (targetId === 'end') {
        next.push(draggingSection);
      } else {
        const idx = next.indexOf(targetId);
        if (idx === -1) next.push(draggingSection);
        else next.splice(idx, 0, draggingSection);
      }
      const normalized = normalizeOrder(next);
      if (typeof window !== 'undefined') {
        localStorage.setItem('delta-sidebar-sections', JSON.stringify(normalized));
      }
      return normalized;
    });
    setDraggingSection(null);
    setDropTarget(null);
  }, [draggingSection]);

  const handleSectionDragEnd = useCallback(() => {
    setDraggingSection(null);
    setDropTarget(null);
  }, []);

  React.useEffect(() => {
    const reset = () => { setDraggingSection(null); setDropTarget(null); };
    window.addEventListener('dragend', reset);
    window.addEventListener('drop', reset);
    return () => {
      window.removeEventListener('dragend', reset);
      window.removeEventListener('drop', reset);
    };
  }, []);

  return (
    <>
        <aside
          ref={scrollRef}
          style={{ width: sidebarWidth }}
          className="flex flex-col h-full min-h-0 bg-transparent flex-shrink-0 select-none overflow-y-auto overflow-x-hidden relative p-2 md:p-3 gap-2"
        >
        {/* Drag handle for docking */}
        <div
          onMouseDown={onDockDragStart}
          className="absolute -left-2 top-3 z-20 w-6 h-6 rounded-full bg-[var(--panel)] border border-[var(--border)] shadow-[var(--shadow)] flex items-center justify-center cursor-grab hover:scale-105 transition-transform"
          title="Drag to dock left/right"
        >
          ::
        </div>
        <div
          onMouseDown={onDragStart}
          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#cfc2ff] z-10 transition-colors hidden md:block"
        />

        {/* ── Mobile close button ───────────────────────────────────────────── */}
        <div className="md:hidden flex items-center justify-between px-3 py-2 clay-panel">
          <span className="text-[10px] font-mono text-[var(--muted)] uppercase tracking-widest">Panel</span>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--panel-soft)] transition-colors"
          >
            ×
          </button>
        </div>

      {sectionOrder.map(id => {
        const section = sections[id];
        if (!section) return null;
        return (
          <div
            key={id}
            onDragOver={handleSectionDragOver(id)}
            onDrop={handleSectionDrop(id)}
              className="group/section relative flex-none"
            style={{
              opacity: draggingSection === id ? 0.85 : 1,
              outline: dropTarget === id ? '1px dashed var(--border-strong)' : 'none',
              outlineOffset: dropTarget === id ? 4 : 0,
            }}
            >
              <button
                draggable
                onDragStart={handleSectionDragStart(id)}
                onDragEnd={handleSectionDragEnd}
                className="absolute -left-2 top-2 text-[var(--muted)] hover:text-[var(--text)] cursor-grab px-1 py-0.5 rounded transition-opacity opacity-0 group-hover/section:opacity-100"
                title="Drag to reorder section"
                aria-label="Drag to reorder section"
              >
                ⋮⋮
              </button>
              {section.content}
            </div>
          );
        })}

        {/* Drop zone at end */}
        <div
          onDragOver={handleSectionDragOver('end')}
          onDrop={handleSectionDrop('end')}
          className="h-4 flex-none"
          style={{ outline: dropTarget === 'end' ? '1px dashed var(--border-strong)' : 'none', outlineOffset: dropTarget === 'end' ? 4 : 0 }}
        />
      </aside>

      {showAddModal && <AddComponentModal onClose={handleModalClose} />}
    </>
  );
}

// ─── Palette card ─────────────────────────────────────────────────────────────
interface PaletteCardProps {
  item: PaletteItem;
  onDragStart: (e: React.DragEvent, kind: GateKind) => void;
  onClick: () => void;
  onDelete?: (e: React.MouseEvent) => void;
}

function PaletteCard({ item, onDragStart, onClick, onDelete }: PaletteCardProps) {
  return (
    <div className="relative group/card">
      <button
        draggable
        onDragStart={e => onDragStart(e, item.kind)}
        onClick={onClick}
        title={`${item.label} — drag to canvas or click to place`}
        className="w-full flex flex-col items-center gap-2 p-3 rounded-2xl bg-[var(--panel)] hover:bg-[var(--panel-soft)] border border-[var(--border)] hover:border-[var(--accent)] transition-all group cursor-grab active:cursor-grabbing shadow-[var(--shadow)]"
      >
        <div className="w-10 h-10 flex items-center justify-center text-[var(--accent)] group-hover:scale-110 transition-transform">
          {item.icon}
        </div>
        <span className="text-[11px] font-mono text-[var(--muted)] group-hover:text-[var(--text)] truncate w-full text-center">
          {item.label}
        </span>
      </button>
      {onDelete && (
        <button
          onClick={onDelete}
          title="Delete component"
          className="absolute -top-1 -right-1 w-5 h-5 bg-[var(--danger)] hover:opacity-80 text-white rounded-full text-[10px] flex items-center justify-center opacity-0 group-hover/card:opacity-100 transition-opacity shadow-lg"
        >
          ×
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
